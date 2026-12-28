-- Diesel próprio: os tanques dos depósitos, o que entra, o que sai e o número da bomba.
create table depositos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = btrim(nome) and length(nome) between 2 and 60),
  produto text not null check (produto in ('s10', 's500')),
  capacidade numeric(9,1) check (capacidade > 0 and capacidade < 1000000),
  minimo_litros numeric(9,1) not null default 1000 check (minimo_litros >= 0 and minimo_litros < 1000000),
  -- Ponto de partida: litros medidos no tanque e número da bomba naquele momento. Só conta o que veio depois.
  saldo_inicial numeric(9,1) check (saldo_inicial >= 0 and saldo_inicial < 1000000),
  bomba_inicial numeric(12,1) check (bomba_inicial >= 0 and bomba_inicial < 100000000),
  saldo_em timestamptz check (isfinite(saldo_em)),
  ativo boolean not null default true,
  check ((saldo_inicial is null) = (saldo_em is null))
);
create unique index deposito_nome on depositos (lower(nome));
insert into depositos (nome, produto) values ('Depósito 4', 's10'), ('Depósito 2', 's500');

create table deposito_movimentos (
  id uuid primary key,
  deposito_id uuid not null references depositos,
  tipo text not null check (tipo in ('entrada', 'saida', 'ajuste')),
  em timestamptz not null check (isfinite(em)),
  litros numeric(9,2) not null check (litros <> 0 and litros > -1000000 and litros < 1000000),
  caminhao_id uuid references caminhoes,
  maquina_id uuid references maquinas,
  obra_maquina_id uuid references obra_maquinas on delete set null,
  motorista_id uuid references motoristas,
  viagem_id uuid references viagens on delete set null,
  km int check (km >= 0),
  horimetro numeric(9,1) check (horimetro >= 0 and horimetro < 1000000),
  tanque_cheio boolean not null default false,
  bomba numeric(12,1) check (bomba >= 0 and bomba < 100000000),       -- número embaixo da bomba depois de abastecer: não volta a zero
  foto text check (length(foto) <= 200),
  fornecedor text check (length(fornecedor) <= 80),
  nota text check (length(nota) <= 60),
  obs text check (length(obs) <= 400),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  check (tipo = 'ajuste' or litros > 0),
  check (tipo <> 'saida' or (bomba is not null and (caminhao_id is null) <> (maquina_id is null))),
  check (tipo = 'saida' or (caminhao_id is null and maquina_id is null)),
  check (tipo <> 'ajuste' or coalesce(length(btrim(obs)), 0) >= 3)
);
create index on deposito_movimentos (deposito_id, em);
create index on deposito_movimentos (motorista_id, em);
-- Quanto custou cada entrada. À parte porque o atendimento lê os movimentos.
create table deposito_compras (
  movimento_id uuid primary key references deposito_movimentos on delete cascade,
  valor numeric(12,2) not null check (valor > 0 and valor < 10000000),
  vencimento date check (isfinite(vencimento)),
  pago_em date check (isfinite(pago_em))
);

do $$ declare t text; begin
  foreach t in array array['depositos', 'deposito_movimentos', 'deposito_compras'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
  end loop;
end $$;
create policy atendimento_le on depositos for select to authenticated using ((select privado.eh_atendimento()));
create policy atendimento_le on deposito_movimentos for select to authenticated using ((select privado.eh_atendimento()));
-- Cada um vê só o que abasteceu. Saldo e diferença da bomba não chegam a quem abastece.
create policy motorista_le on deposito_movimentos for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create function public.meus_depositos() returns table (id uuid, nome text, produto text, ativo boolean) language sql stable security definer set search_path = '' as $$
  select d.id, d.nome, d.produto, d.ativo from public.depositos d where privado.meu_motorista() is not null
$$;

create function privado.ev_deposito() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo = 'saida' then
    if new.km is not null then update public.caminhoes set km_atual = new.km where id = new.caminhao_id and new.km > km_atual and new.km - km_atual < 10000; end if;
    if new.horimetro is not null then update public.maquinas set horimetro = new.horimetro where id = new.maquina_id and new.horimetro > horimetro and new.horimetro - horimetro < 1000; end if;
  end if;
  if new.tipo <> 'ajuste' then perform privado.anota('deposito_' || new.tipo, new.id, new.motorista_id); end if;
  return null;
end $$;
create trigger ev after insert on deposito_movimentos for each row execute function privado.ev_deposito();
revoke all on function privado.ev_deposito() from public, anon, authenticated;

-- Abastecer no depósito. Repetir a chamada não duplica: o celular reenvia quando o sinal volta. Depois de gravado, só o administrador corrige.
create function public.abastecer_deposito(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m public.deposito_movimentos; v_eu uuid := privado.meu_motorista(); v_esc boolean := privado.eh_admin() or privado.eh_atendimento();
begin
  if not v_esc and v_eu is null then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 4000 then raise exception 'Confira os dados.'; end if;
  m := jsonb_populate_record(null::public.deposito_movimentos, p);
  if m.id is null then raise exception 'Confira os dados.'; end if;
  if exists (select 1 from public.deposito_movimentos where id = m.id) then return; end if;
  if not exists (select 1 from public.depositos where id = m.deposito_id and ativo) then raise exception 'Depósito não encontrado.'; end if;
  if m.em is null or m.em not between now() - interval '30 days' and now() + interval '15 minutes' then raise exception 'Confira a data e a hora.'; end if;
  if m.litros is null or not (m.litros > 0 and m.litros <= 3000) then raise exception 'Confira os litros.'; end if;
  if m.bomba is null or not (m.bomba >= 0 and m.bomba < 100000000) then raise exception 'Informe o número que fica embaixo da bomba.'; end if;
  if (m.caminhao_id is null) = (m.maquina_id is null) then raise exception 'Escolha o veículo.'; end if;
  if m.caminhao_id is not null and m.km is null then raise exception 'Informe o km do painel.'; end if;
  if not v_esc then
    m.motorista_id := v_eu;
    if not coalesce(privado.dirigia(m.caminhao_id, (m.em at time zone 'America/Sao_Paulo')::date), false) and not coalesce(privado.minha_maquina(m.maquina_id), false) then raise exception 'Este veículo não está com você. Fale com o escritório.' using errcode = '42501'; end if;
    if m.foto is not null and m.foto not like v_eu::text || '/%' then m.foto := null; end if;
    if not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
  end if;
  -- A que viagem ou obra este diesel pertence quem diz é o servidor.
  select v.id into m.viagem_id from public.viagens v where v.caminhao_id = m.caminhao_id and v.status in ('em_andamento', 'concluida') and (m.em at time zone 'America/Sao_Paulo')::date between v.data_saida and coalesce(v.data_chegada, current_date + 1)
    order by (v.motorista_id = m.motorista_id) desc nulls last, v.data_saida desc limit 1;
  if m.viagem_id is not null and privado.acerto_fechado(m.viagem_id) then m.viagem_id := null; end if;
  select i.id into m.obra_maquina_id from public.obra_maquinas i join public.obras o on o.id = i.obra_id where i.maquina_id = m.maquina_id and o.status in ('planejada', 'em_andamento') and o.inicio <= (m.em at time zone 'America/Sao_Paulo')::date
    order by (o.status = 'em_andamento') desc, o.inicio desc limit 1;
  insert into public.deposito_movimentos (id, deposito_id, tipo, em, litros, caminhao_id, maquina_id, obra_maquina_id, motorista_id, viagem_id, km, horimetro, tanque_cheio, bomba, foto, obs)
    values (m.id, m.deposito_id, 'saida', least(m.em, now()), m.litros, m.caminhao_id, m.maquina_id, m.obra_maquina_id, m.motorista_id, m.viagem_id, m.km, m.horimetro, coalesce(m.tanque_cheio, false), m.bomba, m.foto, nullif(btrim(m.obs), ''));
end $$;
-- Diesel comprado que chegou ao tanque. O valor fica em deposito_compras, só do administrador.
create function public.receber_diesel(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m public.deposito_movimentos;
begin
  if not (privado.eh_admin() or privado.eh_atendimento()) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 4000 then raise exception 'Confira os dados.'; end if;
  m := jsonb_populate_record(null::public.deposito_movimentos, p);
  if m.id is null or m.em is null or m.em not between now() - interval '90 days' and now() + interval '15 minutes' then raise exception 'Confira a data e a hora.'; end if;
  if m.litros is null or not (m.litros > 0 and m.litros <= 100000) then raise exception 'Confira os litros.'; end if;
  if exists (select 1 from public.deposito_movimentos where id = m.id) then return; end if;
  if not exists (select 1 from public.depositos where id = m.deposito_id and ativo) then raise exception 'Depósito não encontrado.'; end if;
  insert into public.deposito_movimentos (id, deposito_id, tipo, em, litros, fornecedor, nota, obs) values (m.id, m.deposito_id, 'entrada', least(m.em, now()), m.litros, nullif(btrim(m.fornecedor), ''), nullif(btrim(m.nota), ''), nullif(btrim(m.obs), ''));
end $$;
revoke all on function public.meus_depositos(), public.abastecer_deposito(jsonb), public.receber_diesel(jsonb) from public, anon;
grant execute on function public.meus_depositos(), public.abastecer_deposito(jsonb), public.receber_diesel(jsonb) to authenticated;
create policy atendimento_bomba on storage.objects for select to authenticated using (bucket_id = 'comprovantes' and (select privado.eh_atendimento()) and exists (select 1 from public.deposito_movimentos m where m.foto = name));

alter table acessos drop constraint acessos_avisos_off_check;
alter table acessos add constraint acessos_avisos_off_check check (avisos_off <@ array['viagens','dinheiro','oficina','documentos','resumo','lembretes','diesel','captacao']);

-- Avisos -------------------------------------------------------------------------------------------------------------------
-- Lembrete de fim de tarde: quem rodou o dia todo e não lançou nada. Só chama o serviço de novo, com outro sinal.
create function privado.chamar_lembretes() returns void language plpgsql security definer set search_path = '' as $$
declare c public.avisos_config;
begin
  select * into c from public.avisos_config;
  if c.url is null then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('tarde', true), headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', c.chave_publica_projeto, 'x-segredo', c.segredo), timeout_milliseconds := 30000);
exception when others then raise warning 'lembretes: %', sqlerrm;
end $$;
revoke all on function privado.chamar_lembretes() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('avisos-tarde', '0 21 * * *', 'select privado.chamar_lembretes()'); end if; -- 18h em Brasília
end $$;
create or replace function public.avisos_ler(p_segredo text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'chaves', (select jsonb_build_object('publica', publica, 'privada', privada) from public.avisos_config where publica is not null),
    'eventos', coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from (select id, tipo, ref, motorista_id, autor from public.eventos where feito_em is null order by id limit 300) e), '[]'),
    'acessos', coalesce((select jsonb_agg(jsonb_build_object('email', email, 'papel', papel, 'motorista_id', motorista_id, 'user_id', user_id)) from public.acessos where ativo), '[]'),
    'dados', jsonb_build_object(
      'motoristas', coalesce((select jsonb_agg(to_jsonb(x)) from public.motoristas x), '[]'),
      'motoristaCustos', coalesce((select jsonb_agg(to_jsonb(x)) from public.motorista_custos x), '[]'),
      'caminhoes', coalesce((select jsonb_agg(to_jsonb(x)) from public.caminhoes x), '[]'),
      'caminhaoCustos', coalesce((select jsonb_agg(to_jsonb(x)) from public.caminhao_custos x), '[]'),
      'financiamentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.financiamentos x), '[]'),
      'atribuicoes', coalesce((select jsonb_agg(to_jsonb(x)) from public.atribuicoes x where fim is null), '[]'),
      'viagens', coalesce((select jsonb_agg(to_jsonb(x)) from public.viagens x where data_saida > current_date - 400), '[]'),
      'fretes', coalesce((select jsonb_agg(to_jsonb(f)) from public.viagem_fretes f join public.viagens v on v.id = f.viagem_id where v.data_saida > current_date - 400), '[]'),
      'adiantamentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.adiantamentos x where data > current_date - 60), '[]'),
      'lancamentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.lancamentos x where data > current_date - 400), '[]'),
      'prestadores', coalesce((select jsonb_agg(to_jsonb(x)) from public.prestadores x), '[]'),
      'servicos', coalesce((select jsonb_agg(to_jsonb(x)) from public.servicos x), '[]'),
      'clientes', coalesce((select jsonb_agg(to_jsonb(x)) from public.clientes x), '[]'),
      'documentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.documentos x), '[]'),
      'acertos', coalesce((select jsonb_agg(to_jsonb(x)) from public.acertos x where fechado_em > now() - interval '400 days'), '[]'),
      'oficina', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em) from public.lancamentos l where l.prestador_id is not null and l.servico_id is not null), '[]'),
      'postos', privado.lista_postos(),
      'trocas', privado.lista_trocas(),
      'maquinas', coalesce((select jsonb_agg(to_jsonb(x)) from public.maquinas x), '[]'),
      'obras', coalesce((select jsonb_agg(to_jsonb(x)) from public.obras x where status in ('planejada', 'em_andamento')), '[]'),
      'obraItens', coalesce((select jsonb_agg(to_jsonb(x)) from public.obra_maquinas x join public.obras o on o.id = x.obra_id where o.status in ('planejada', 'em_andamento')), '[]'),
      'obraHoras', coalesce((select jsonb_agg(to_jsonb(x)) from public.obra_horas x where data > current_date - 15 or final is null), '[]'),
      'obraGastos', coalesce((select jsonb_agg(to_jsonb(x)) from public.obra_gastos x where data > current_date - 15), '[]'),
      'depositos', coalesce((select jsonb_agg(to_jsonb(x)) from public.depositos x), '[]'),
      'movimentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.em) from public.deposito_movimentos x), '[]'),
      'compras', coalesce((select jsonb_agg(to_jsonb(x)) from public.deposito_compras x), '[]'),
      'rotas', coalesce((select jsonb_agg(to_jsonb(x)) from public.viagem_rotas x join public.viagens v on v.id = x.viagem_id where v.status in ('planejada', 'em_andamento')), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;
