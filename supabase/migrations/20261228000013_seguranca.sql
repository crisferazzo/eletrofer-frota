-- Correções da auditoria de segurança de 25/12/2026. Quem ataca aqui é um usuário com login chamando a API direto, sem as telas:
-- toda regra que só existia no aplicativo passa a existir também no banco.

-- Identidade ------------------------------------------------------------------------------------------------------------
-- O app só entra com código por e-mail ou Google. Uma sessão aberta com senha não prova que a pessoa lê aquele e-mail:
-- alguém poderia cadastrar antes o e-mail de um administrador com uma senha própria. Para o banco, essa sessão não é ninguém.
create function privado.meu_id() returns uuid language sql stable security definer set search_path = '' as $$
  select case when j.amr @> '[{"method":"password"}]' or j.amr @> '["password"]' then null else auth.uid() end
  from (select coalesce(coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb -> 'amr', '[]') as amr) j
$$;
-- O vínculo só vale enquanto a conta continua com o mesmo e-mail confirmado que o administrador cadastrou.
create function privado.meu_cadastro() returns setof public.acessos language sql stable security definer set search_path = '' as $$
  select a.* from public.acessos a join auth.users u on u.id = a.user_id
   where a.user_id = privado.meu_id() and a.ativo and u.email_confirmed_at is not null and lower(u.email) = a.email
$$;
create or replace function privado.eh_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.meu_cadastro() where papel = 'admin')
$$;
create or replace function privado.meu_motorista() returns uuid language sql stable security definer set search_path = '' as $$
  select motorista_id from privado.meu_cadastro() where papel = 'motorista'
$$;
create or replace function privado.meu_email() returns text language sql stable security definer set search_path = '' as $$
  select email from privado.meu_cadastro()
$$;
create or replace function public.meu_acesso() returns table (papel papel_usuario, motorista_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  update public.acessos a set user_id = u.id from auth.users u
   where u.id = privado.meu_id() and u.email_confirmed_at is not null
     and a.email = lower(u.email) and a.user_id is null;
  return query select c.papel, c.motorista_id from privado.meu_cadastro() c;
end $$;
revoke all on function privado.meu_id(), privado.meu_cadastro() from public, anon, authenticated;

-- Só cria conta quem já foi cadastrado, para ninguém usar o login para mandar e-mails a estranhos.
-- Precisa ser ligada no painel: Authentication > Hooks > Before User Created > public.so_cadastrados.
create function public.so_cadastrados(event jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.acessos where email = lower(trim(event -> 'user' ->> 'email')) and ativo) then '{}'::jsonb
    else '{"error":{"http_code":403,"message":"Este e-mail ainda não foi liberado. Peça ao administrador da frota para cadastrá-lo."}}'::jsonb end
$$;
revoke all on function public.so_cadastrados(jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.so_cadastrados(jsonb) to supabase_auth_admin; end if;
end $$;

-- Limite de uso por pessoa e por dia --------------------------------------------------------------------------------------
create table privado.usos (user_id uuid not null, acao text not null, dia date not null default current_date, n int not null default 1, primary key (user_id, acao, dia));
alter table privado.usos enable row level security;
revoke all on privado.usos from public, anon, authenticated;
create function privado.conta_uso(p_acao text, p_max int) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from privado.usos where user_id = auth.uid() and dia < current_date - 1;
  insert into privado.usos as u (user_id, acao) values (auth.uid(), p_acao) on conflict (user_id, acao, dia) do update set n = u.n + 1 where u.n < p_max;
  return found;
end $$;
revoke all on function privado.conta_uso(text, int) from public, anon, authenticated;
-- A função de rotas pergunta aqui antes de gastar a cota da openrouteservice ou da TomTom. Alertas: um a cada 15 minutos dá 96 por dia.
create function public.usar_rotas(p_acao text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.meu_motorista() is not null) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  return case p_acao when 'rotas' then privado.conta_uso('rotas', 80) when 'postos' then privado.conta_uso('postos', 80) when 'alertas' then privado.conta_uso('alertas', 200) else false end;
end $$;
revoke all on function public.usar_rotas(text) from public, anon;
grant execute on function public.usar_rotas(text) to authenticated;
create function privado.limita_cadastro() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not privado.eh_admin() and not privado.conta_uso('cadastro', 60) then raise exception 'Muitos cadastros novos hoje. Fale com o administrador.'; end if;
  return new;
end $$;
revoke all on function privado.limita_cadastro() from public, anon, authenticated;
create trigger limite before insert on public.postos for each row execute function privado.limita_cadastro();
create trigger limite before insert on public.prestadores for each row execute function privado.limita_cadastro();
create trigger limite before insert on public.servicos for each row execute function privado.limita_cadastro();
-- Até 10 celulares por pessoa: ficam os usados por último.
create or replace function public.registrar_aparelho(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = '' as $$
declare v_antes uuid;
begin
  if privado.meu_email() is null then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select user_id into v_antes from public.aparelhos where endpoint = p_endpoint;
  insert into public.aparelhos (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, criado_em = now();
  delete from public.aparelhos where user_id = auth.uid() and endpoint <> p_endpoint
    and endpoint not in (select endpoint from public.aparelhos where user_id = auth.uid() and endpoint <> p_endpoint order by criado_em desc limit 9);
  if v_antes is distinct from auth.uid() then perform privado.anota('ligado', null, null); end if;
end $$;

-- Gastos ----------------------------------------------------------------------------------------------------------------
-- Quem já rodou a versão de rascunho desta correção pode rodar esta por cima.
drop trigger if exists guarda on public.lancamentos;
alter table public.lancamentos drop constraint if exists lancamento_valor_real, drop constraint if exists lancamento_litros_real, drop constraint if exists lancamento_datas_reais;
alter table public.viagens drop constraint if exists viagem_datas_reais;
alter table public.viagem_rotas drop constraint if exists rota_postos_formato, drop constraint if exists rota_postos_limite, drop constraint if exists rota_linha_limite;
-- A hora do registro é do servidor. Sem isto, o motorista envia criado_em no futuro e a janela de 24 h nunca fecha.
-- Na inclusão e na correção, a data do gasto não pode ser futura (1 dia de folga pelo fuso), e conta paga ou conferida não muda mais.
create or replace function privado.guarda_lancamento() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or privado.eh_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.criado_em := now();
    if not privado.conta_uso('gasto', 200) then raise exception 'Muitos gastos lançados hoje. Fale com o administrador.'; end if;
  -- Só a correção feita pelo próprio motorista; atualizações internas (ex.: posto apagado pelo administrador) não passam por aqui.
  elsif old.pago_em is not null or old.conferido then raise exception 'Este gasto já foi pago ou conferido. Fale com o administrador.'; end if;
  new.descricao := left(new.descricao, 500);
  if new.data > current_date + 1 then raise exception 'A data não pode ser no futuro.'; end if;
  return new;
end $$;
revoke all on function privado.guarda_lancamento() from public, anon, authenticated;
create trigger guarda before insert or update on public.lancamentos for each row execute function privado.guarda_lancamento();

-- Apagar segue a regra de corrigir: não vale depois do acerto, nem em conta já paga ou conferida.
create or replace function privado.acerto_fechado(p_viagem uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.acertos where viagem_id = p_viagem)
$$;
revoke all on function privado.acerto_fechado(uuid) from public, anon;
grant execute on function privado.acerto_fechado(uuid) to authenticated;
drop policy motorista_corrige_24h on public.lancamentos;
create policy motorista_corrige_24h on public.lancamentos for delete to authenticated using (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and criado_em > now() - interval '24 hours'
  and pago_em is null and not conferido and not privado.acerto_fechado(viagem_id));

-- Foto só da própria pasta.
drop policy motorista_lanca on public.lancamentos;
create policy motorista_lanca on public.lancamentos for insert to authenticated with check (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and pago_em is null and not conferido
  and (comprovante is null or split_part(comprovante, '/', 1) = (select privado.meu_motorista())::text)
  and ((viagem_id is null and privado.dirigia(caminhao_id, data)) or privado.viagem_minha(viagem_id, caminhao_id)));

-- NaN e infinity passam em "valor > 0" e em "date". NaN é maior que qualquer número, então um teto o barra.
-- NOT VALID: vale para o que entrar daqui em diante. Depois de conferir os dados antigos, rode VALIDATE CONSTRAINT em cada uma.
alter table public.lancamentos
  add constraint lancamento_valor_real check (valor < 10000000) not valid,
  add constraint lancamento_litros_real check (litros < 10000) not valid,
  add constraint lancamento_datas_reais check (isfinite(data) and (vencimento is null or isfinite(vencimento))) not valid;
alter table public.viagens
  add constraint viagem_datas_reais check (isfinite(data_saida) and (data_chegada is null or isfinite(data_chegada))) not valid;

-- Postos da rota: só [texto, número, número]. Um item fora disso derruba os avisos das 8h da frota toda.
alter table public.viagem_rotas add constraint rota_postos_formato check (not jsonb_path_exists(postos,
  'strict $[*] ? (!(@.type() == "array" && @.size() == 3 && @[0].type() == "string" && @[1].type() == "number" && @[2].type() == "number"))')) not valid;

-- O servidor já limita a 300 postos; o banco passa a exigir o mesmo, para a conta caber no tempo da função de avisos.
alter table public.viagem_rotas add constraint rota_postos_limite check (jsonb_array_length(postos) <= 300) not valid;
-- O mesmo para o desenho: o servidor já reduz a 1500 pontos. Cada ponto termina 2 números, e o último caractere de cada número fica entre "?" e "^".
alter table public.viagem_rotas add constraint rota_linha_limite check (char_length(regexp_replace(linha, '[^?-^]', '', 'g')) <= 3200) not valid;

-- Viagem e km ----------------------------------------------------------------------------------------------------------
-- Início e fim da viagem: km obrigatório e data plausível para o motorista (a data de chegada define as diárias).
create or replace function public.iniciar_viagem(p_id uuid, p_km int, p_data date default current_date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.viagem_minha(p_id, null)) then raise exception 'Viagem não encontrada' using errcode = '42501'; end if;
  if p_km is null then raise exception 'Informe o km do painel.'; end if;
  if p_data is null or (not privado.eh_admin() and p_data not between current_date - 60 and current_date + 1) then raise exception 'Confira a data da viagem.'; end if;
  update public.viagens set status = 'em_andamento', km_inicial = p_km, data_saida = p_data where id = p_id and status = 'planejada';
end $$;
create or replace function public.concluir_viagem(p_id uuid, p_km int, p_data date default current_date) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.viagens;
begin
  if not (privado.eh_admin() or privado.viagem_minha(p_id, null)) then raise exception 'Viagem não encontrada' using errcode = '42501'; end if;
  select * into v from public.viagens where id = p_id for update;
  if v.status = 'concluida' then return; end if; -- reenvio da fila offline
  if v.status <> 'em_andamento' then raise exception 'A viagem não está em andamento'; end if;
  if p_km is null then raise exception 'Informe o km do painel.'; end if;
  if p_data is null or (not privado.eh_admin() and p_data not between current_date - 60 and current_date + 1) then raise exception 'Confira a data da viagem.'; end if;
  if p_km <= v.km_inicial then raise exception 'O km final deve ser maior que o inicial (%)', v.km_inicial; end if;
  if p_km - v.km_inicial > 30000 and not privado.eh_admin() then raise exception 'Confira o km do painel. A viagem começou com %.', v.km_inicial; end if;
  update public.viagens set status = 'concluida', km_final = p_km, data_chegada = greatest(p_data, data_saida) where id = p_id;
  update public.caminhoes set km_atual = greatest(km_atual, p_km) where id = v.caminhao_id and p_km - km_atual < 10000;
end $$;

-- O km do caminhão já ignorava saltos de 10.000, mas vários saltos seguidos passavam. Agora o teto vale para a soma de 7 dias.
alter table public.caminhoes add column km_base int, add column km_base_em timestamptz;
create function privado.guarda_km() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or privado.eh_admin() then new.km_base := null; new.km_base_em := null; return new; end if;
  if new.km_atual > old.km_atual then
    if old.km_base_em is null or old.km_base_em < now() - interval '7 days' then new.km_base := old.km_atual; new.km_base_em := now(); end if;
    if new.km_atual > new.km_base + 10000 then new.km_atual := old.km_atual; end if;
  end if;
  return new;
end $$;
revoke all on function privado.guarda_km() from public, anon, authenticated;
create trigger guarda_km before update of km_atual on public.caminhoes for each row execute function privado.guarda_km();

-- Marcador do tanque: só quem dirige o caminhão hoje ou tem viagem aberta com ele.
create or replace function public.informar_tanque(p_caminhao uuid, p_km int, p_litros numeric) returns void language plpgsql security definer set search_path = '' as $$
declare c public.caminhoes;
begin
  if not (privado.eh_admin() or exists (select 1 from public.atribuicoes a where a.caminhao_id = p_caminhao and a.motorista_id = privado.meu_motorista() and a.fim is null)
    or exists (select 1 from public.viagens v where v.caminhao_id = p_caminhao and v.motorista_id = privado.meu_motorista() and v.status in ('planejada', 'em_andamento')))
    then raise exception 'Caminhão não encontrado' using errcode = '42501'; end if;
  select * into c from public.caminhoes where id = p_caminhao for update;
  if p_km is null or p_km < c.km_atual - 3000 or p_km > c.km_atual + 10000 then raise exception 'Confira o km do painel. O último registro foi %.', c.km_atual; end if;
  if p_litros is null or p_litros < 0 or p_litros > coalesce(c.tanque_litros, 3000) then raise exception 'Confira a quantidade de diesel.'; end if;
  update public.caminhoes set medidor_km = p_km, medidor_litros = p_litros, medidor_em = now(), km_atual = greatest(km_atual, p_km) where id = p_caminhao returning * into c;
  if p_km > c.km_atual then raise exception 'O km subiu demais em poucos dias. Fale com o administrador.'; end if;
end $$;

-- Privilégios que a RLS não cobre e que ninguém usa
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
