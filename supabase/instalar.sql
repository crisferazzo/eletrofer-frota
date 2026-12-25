-- Eletrofer Frota: instalação completa. Cole tudo no SQL Editor e clique em Run. Se algo falhar, nada é aplicado.
begin;
-- Eletrofer Frota: esquema principal
-- Valores sigilosos (salário, frete, custos fixos) ficam em tabelas separadas porque RLS filtra linhas, não colunas.

create type papel_usuario as enum ('admin', 'motorista');
create type status_viagem as enum ('planejada', 'em_andamento', 'concluida', 'cancelada');
create type tipo_lancamento as enum ('combustivel', 'pedagio', 'mecanica', 'pneus', 'outros');

create table motoristas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  cnh_categoria text,
  cnh_validade date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table motorista_custos (
  motorista_id uuid primary key references motoristas on delete cascade,
  salario_mensal numeric(12,2) not null default 0 check (salario_mensal >= 0),
  encargos_pct numeric(5,2) not null default 0 check (encargos_pct >= 0),
  comissao_pct numeric(5,2) not null default 0 check (comissao_pct between 0 and 50),
  diaria numeric(10,2) not null default 0 check (diaria >= 0)
);

-- Quem pode entrar no app. O login só vale se o e-mail verificado estiver aqui.
create table acessos (
  email text primary key check (email = lower(trim(email)) and position('@' in email) > 1),
  papel papel_usuario not null,
  motorista_id uuid unique references motoristas on delete cascade,
  user_id uuid unique references auth.users on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (papel = 'admin' or motorista_id is not null)
);

create table caminhoes (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  modelo text not null,
  ano int check (ano between 1960 and 2100),
  eixos int not null default 3 check (eixos between 2 and 11),
  km_atual int not null default 0 check (km_atual >= 0),
  consumo_kml numeric(5,2) not null check (consumo_kml > 0),
  altura_m numeric(4,2) check (altura_m > 0),
  largura_m numeric(4,2) check (largura_m > 0),
  comprimento_m numeric(5,2) check (comprimento_m > 0),
  peso_kg int check (peso_kg > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table caminhao_custos (
  caminhao_id uuid primary key references caminhoes on delete cascade,
  ipva_anual numeric(12,2) not null default 0 check (ipva_anual >= 0),
  seguro_anual numeric(12,2) not null default 0 check (seguro_anual >= 0),
  outros_anual numeric(12,2) not null default 0 check (outros_anual >= 0),
  pneus_valor_jogo numeric(12,2) not null default 0 check (pneus_valor_jogo >= 0),
  pneus_vida_km int not null default 100000 check (pneus_vida_km > 0),
  manutencao_km numeric(8,4) not null default 0 check (manutencao_km >= 0)
);

create table atribuicoes (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references caminhoes on delete cascade,
  motorista_id uuid not null references motoristas on delete cascade,
  inicio date not null default current_date,
  fim date,
  check (fim is null or fim >= inicio)
);
create unique index atribuicao_caminhao_vigente on atribuicoes (caminhao_id) where fim is null;
create unique index atribuicao_motorista_vigente on atribuicoes (motorista_id) where fim is null;

create table viagens (
  id uuid primary key default gen_random_uuid(),
  numero int generated always as identity,
  caminhao_id uuid not null references caminhoes,
  motorista_id uuid not null references motoristas,
  origem text not null,
  destino text not null,
  carga text,
  status status_viagem not null default 'planejada',
  data_saida date not null,
  data_chegada date,
  dias_previstos int not null default 1 check (dias_previstos between 1 and 90),
  km_previsto int not null check (km_previsto > 0),          -- carregado
  km_vazio int not null default 0 check (km_vazio >= 0),     -- retorno/deslocamento vazio
  pedagio_previsto numeric(10,2) not null default 0 check (pedagio_previsto >= 0),
  km_inicial int check (km_inicial >= 0),
  km_final int,
  criado_em timestamptz not null default now(),
  check (km_final is null or km_final > km_inicial),
  check (data_chegada is null or data_chegada >= data_saida)
);
create index on viagens (motorista_id, status);
create index on viagens (caminhao_id, data_saida);

create table viagem_fretes (
  viagem_id uuid primary key references viagens on delete cascade,
  valor numeric(12,2) not null check (valor >= 0)
);

-- id vem do aparelho: reenviar a fila offline nunca duplica o gasto
create table lancamentos (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references caminhoes,
  motorista_id uuid references motoristas,
  viagem_id uuid references viagens on delete set null,
  tipo tipo_lancamento not null,
  data date not null default current_date,
  valor numeric(12,2) not null check (valor > 0),
  litros numeric(8,2) check (litros > 0),
  km int check (km >= 0),
  tanque_cheio boolean not null default false,
  descricao text,
  comprovante text,
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  check (tipo <> 'combustivel' or litros is not null)
);
create index on lancamentos (caminhao_id, data);
create index on lancamentos (viagem_id);
create index on lancamentos (motorista_id, data);

create table parametros (
  id int primary key default 1 check (id = 1),
  dias_operacao_ano int not null default 264 check (dias_operacao_ano between 1 and 366),
  preco_diesel numeric(6,3) not null default 6.00 check (preco_diesel > 0),
  margem_alvo_pct numeric(5,2) not null default 15 check (margem_alvo_pct between 0 and 45)
);
insert into parametros default values;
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
-- Financiamento do caminhão. Só o administrador vê e altera.
-- pagas/restantes valem na data em que foram lançadas; o app avança uma parcela a cada vencimento.
create table financiamentos (
  caminhao_id uuid primary key references caminhoes on delete cascade,
  valor_total numeric(12,2) not null check (valor_total > 0),   -- soma de todas as parcelas, com juros
  parcelas_pagas int not null default 0 check (parcelas_pagas >= 0),
  parcelas_restantes int not null check (parcelas_restantes >= 0),
  proximo_vencimento date not null,
  check (parcelas_pagas + parcelas_restantes between 1 and 240)
);
alter table financiamentos enable row level security;
revoke all on financiamentos from anon;
grant select, insert, update, delete on financiamentos to authenticated;
create policy admin_tudo on financiamentos for all to authenticated
  using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
-- Como o contratante paga o frete. Fica junto do valor: só o administrador vê.
create type forma_pagamento as enum ('cheque', 'pix', 'dinheiro', 'carta_frete');
alter table viagem_fretes add column forma_pagamento forma_pagamento;
-- Mecânicos, serviços e histórico de retorno; painéis escolhidos por administrador.
create table prestadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = trim(nome) and length(nome) between 2 and 80),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index prestador_nome on prestadores (lower(nome));
-- retorno_dias: se o mesmo serviço volta antes disso, conta como retorno. Nulo = rotina, não avalia.
create table servicos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = trim(nome) and length(nome) between 2 and 80),
  retorno_dias int default 365 check (retorno_dias between 1 and 1825),
  ativo boolean not null default true
);
create unique index servico_nome on servicos (lower(nome));
insert into servicos (nome, retorno_dias) values
  ('Troca de óleo e filtros', null), ('Revisão preventiva', null), ('Lâmpadas e faróis', null),
  ('Freios', 120), ('Parte elétrica', 180), ('Suspensão', 240),
  ('Alternador e bateria', 365), ('Bomba e bicos injetores', 365), ('Câmbio', 365), ('Carburador', 365), ('Diferencial', 365),
  ('Direção', 365), ('Embreagem', 365), ('Escapamento', 365), ('Motor', 365), ('Radiador e arrefecimento', 365), ('Turbina', 365);

alter table lancamentos add column prestador_id uuid references prestadores, add column servico_id uuid references servicos,
  add check (tipo = 'mecanica' or (prestador_id is null and servico_id is null));
create index on lancamentos (prestador_id);
create index on lancamentos (servico_id);

do $$ declare t text; begin
  foreach t in array array['prestadores','servicos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
    execute format('create policy motorista_le on public.%I for select to authenticated using ((select privado.meu_motorista()) is not null)', t);
  end loop;
end $$;

-- O motorista inclui mecânico ou serviço ao lançar, mesmo sem sinal. Se dois incluírem o mesmo nome, vale o primeiro cadastro.
create function public.resolver_oficina(p_prestador uuid, p_prestador_nome text, p_servico uuid, p_servico_nome text)
returns table (prestador_id uuid, servico_id uuid) language plpgsql security definer set search_path = '' as $$
declare v_p uuid; v_s uuid; n_p text := trim(regexp_replace(p_prestador_nome, '\s+', ' ', 'g')); n_s text := trim(regexp_replace(p_servico_nome, '\s+', ' ', 'g'));
begin
  if not (privado.eh_admin() or privado.meu_motorista() is not null) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select id into v_p from public.prestadores where id = p_prestador;
  if v_p is null then
    insert into public.prestadores (id, nome) values (p_prestador, n_p) on conflict do nothing;
    select id into v_p from public.prestadores where lower(nome) = lower(n_p);
  end if;
  select id into v_s from public.servicos where id = p_servico;
  if v_s is null then
    insert into public.servicos (id, nome) values (p_servico, n_s) on conflict do nothing;
    select id into v_s from public.servicos where lower(nome) = lower(n_s);
  end if;
  return query select v_p, v_s;
end $$;

-- Histórico da frota para o alerta de retorno. Sem valores: o motorista vê o que foi feito, não quanto os outros gastaram.
create function public.historico_oficina() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em), '[]'::jsonb)
  from public.lancamentos l
  where l.prestador_id is not null and l.servico_id is not null and (privado.eh_admin() or privado.meu_motorista() is not null)
$$;
revoke execute on function public.resolver_oficina(uuid,text,uuid,text), public.historico_oficina() from public, anon;
grant execute on function public.resolver_oficina(uuid,text,uuid,text), public.historico_oficina() to authenticated;

alter table acessos add column paineis text[] not null default '{saldo,decisoes}'
  check (cardinality(paineis) between 1 and 5 and paineis <@ array['saldo','decisoes','mapa','cem','ritmo']);

commit;
