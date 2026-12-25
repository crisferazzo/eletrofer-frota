-- Funções de identidade. SECURITY DEFINER para não recursar em RLS; search_path vazio por segurança.
create schema if not exists privado;
grant usage on schema privado to authenticated;

create function privado.eh_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.acessos where user_id = auth.uid() and ativo and papel = 'admin')
$$;

create function privado.meu_motorista() returns uuid language sql stable security definer set search_path = '' as $$
  select motorista_id from public.acessos where user_id = auth.uid() and ativo and papel = 'motorista'
$$;

-- O motorista dirigia este caminhão naquela data? (lançamentos offline podem chegar dias depois)
create function privado.dirigia(p_caminhao uuid, p_data date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.atribuicoes a
    where a.caminhao_id = p_caminhao and a.motorista_id = privado.meu_motorista()
      and p_data >= a.inicio and (a.fim is null or p_data <= a.fim))
$$;

create function privado.viagem_minha(p_viagem uuid, p_caminhao uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.viagens v
    where v.id = p_viagem and v.motorista_id = privado.meu_motorista() and (p_caminhao is null or v.caminhao_id = p_caminhao))
$$;

create function privado.vejo_caminhao(p_caminhao uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.atribuicoes a where a.caminhao_id = p_caminhao and a.motorista_id = privado.meu_motorista() and a.fim is null)
      or exists (select 1 from public.viagens v where v.caminhao_id = p_caminhao and v.motorista_id = privado.meu_motorista())
$$;

revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated;

-- Chamada logo após o login: vincula a conta ao cadastro pelo e-mail VERIFICADO.
create function public.meu_acesso() returns table (papel papel_usuario, motorista_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  update public.acessos a set user_id = u.id from auth.users u
   where u.id = auth.uid() and u.email_confirmed_at is not null
     and a.email = lower(u.email) and a.user_id is null;
  return query select a.papel, a.motorista_id from public.acessos a where a.user_id = auth.uid() and a.ativo;
end $$;

create function public.iniciar_viagem(p_id uuid, p_km int, p_data date default current_date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.viagem_minha(p_id, null)) then raise exception 'Viagem não encontrada' using errcode = '42501'; end if;
  update public.viagens set status = 'em_andamento', km_inicial = p_km, data_saida = p_data where id = p_id and status = 'planejada';
end $$;

create function public.concluir_viagem(p_id uuid, p_km int, p_data date default current_date) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.viagens;
begin
  if not (privado.eh_admin() or privado.viagem_minha(p_id, null)) then raise exception 'Viagem não encontrada' using errcode = '42501'; end if;
  select * into v from public.viagens where id = p_id for update;
  if v.status = 'concluida' then return; end if; -- reenvio da fila offline
  if v.status <> 'em_andamento' then raise exception 'A viagem não está em andamento'; end if;
  if p_km <= v.km_inicial then raise exception 'O km final deve ser maior que o inicial (%)', v.km_inicial; end if;
  update public.viagens set status = 'concluida', km_final = p_km, data_chegada = greatest(p_data, data_saida) where id = p_id;
  update public.caminhoes set km_atual = greatest(km_atual, p_km) where id = v.caminhao_id and p_km - km_atual < 10000;
end $$;

-- Troca de motorista mantendo o histórico
create function public.atribuir_caminhao(p_caminhao uuid, p_motorista uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then raise exception 'Apenas administradores' using errcode = '42501'; end if;
  if exists (select 1 from public.atribuicoes where caminhao_id = p_caminhao and motorista_id = p_motorista and fim is null) then return; end if;
  update public.atribuicoes set fim = greatest(inicio, current_date) where fim is null and (caminhao_id = p_caminhao or motorista_id = p_motorista);
  if p_motorista is not null then insert into public.atribuicoes (caminhao_id, motorista_id) values (p_caminhao, p_motorista); end if;
end $$;

-- O motorista precisa do preço do diesel para comparar rotas, mas não enxerga margem nem parâmetros.
create function public.preco_diesel() returns numeric language sql stable security definer set search_path = '' as $$
  select preco_diesel from public.parametros where privado.eh_admin() or privado.meu_motorista() is not null
$$;

revoke execute on function public.meu_acesso(), public.iniciar_viagem(uuid,int,date), public.concluir_viagem(uuid,int,date),
  public.atribuir_caminhao(uuid,uuid), public.preco_diesel() from public, anon;
grant execute on function public.meu_acesso(), public.iniciar_viagem(uuid,int,date), public.concluir_viagem(uuid,int,date),
  public.atribuir_caminhao(uuid,uuid), public.preco_diesel() to authenticated;

-- Hodômetro acompanha os lançamentos; saltos absurdos (erro de digitação) são ignorados.
create function privado.atualiza_km() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.caminhoes set km_atual = new.km where id = new.caminhao_id and new.km > km_atual and new.km - km_atual < 10000;
  return new;
end $$;
revoke all on function privado.atualiza_km() from public;
create trigger lancamento_km after insert on lancamentos for each row when (new.km is not null) execute function privado.atualiza_km();

-- RLS em tudo; anônimo não acessa nada
do $$ declare t text; begin
  foreach t in array array['motoristas','motorista_custos','acessos','caminhoes','caminhao_custos','atribuicoes','viagens','viagem_fretes','lancamentos','parametros'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
  end loop;
end $$;

create policy motorista_le_a_si on motoristas for select to authenticated using (id = (select privado.meu_motorista()));
create policy motorista_le_caminhao on caminhoes for select to authenticated using (privado.vejo_caminhao(id));
create policy motorista_le_atribuicao on atribuicoes for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create policy motorista_le_viagem on viagens for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create policy motorista_le_lancamento on lancamentos for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create policy motorista_lanca on lancamentos for insert to authenticated with check (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid())
  and ((viagem_id is null and privado.dirigia(caminhao_id, data)) or privado.viagem_minha(viagem_id, caminhao_id)));
create policy motorista_corrige_24h on lancamentos for delete to authenticated using (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and criado_em > now() - interval '24 hours');

-- Comprovantes: bucket privado, pasta = id do motorista
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
create policy comprovante_ler on storage.objects for select to authenticated using (
  bucket_id = 'comprovantes' and ((select privado.eh_admin()) or (storage.foldername(name))[1] = (select privado.meu_motorista())::text));
create policy comprovante_enviar on storage.objects for insert to authenticated with check (
  bucket_id = 'comprovantes' and ((select privado.eh_admin()) or (storage.foldername(name))[1] = (select privado.meu_motorista())::text));
