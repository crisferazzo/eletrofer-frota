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

-- Ficha de viagem: vários fretes por viagem, adiantamentos, quem pagou cada gasto e vencimento.
alter table viagem_fretes drop constraint viagem_fretes_pkey;
alter table viagem_fretes
  add column id uuid primary key default gen_random_uuid(),
  add column trecho text,
  add column peso_t numeric(8,3) check (peso_t > 0),
  add column valor_t numeric(10,2) check (valor_t > 0),              -- R$ por tonelada
  add column vale_pedagio numeric(10,2) not null default 0 check (vale_pedagio >= 0),
  add column recebido_por text not null default 'empresa' check (recebido_por in ('empresa', 'motorista')),
  add column visivel_motorista boolean not null default false,       -- o motorista só vê o valor se o administrador liberar
  add column ordem int not null default 0,
  add check (peso_t is null or valor_t is null or abs(valor - peso_t * valor_t) < 0.02);
create index on viagem_fretes (viagem_id);

create table adiantamentos (
  id uuid primary key default gen_random_uuid(),
  viagem_id uuid not null references viagens on delete cascade,
  data date not null default current_date,
  valor numeric(12,2) not null check (valor > 0),
  forma_pagamento forma_pagamento,
  criado_em timestamptz not null default now()
);
create index on adiantamentos (viagem_id);
alter table adiantamentos enable row level security;
revoke all on adiantamentos from anon;
grant select, insert, update, delete on adiantamentos to authenticated;
create policy admin_tudo on adiantamentos for all to authenticated
  using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create policy motorista_le on adiantamentos for select to authenticated using (privado.viagem_minha(viagem_id, null));

alter table lancamentos
  add column pago_por text not null default 'motorista' check (pago_por in ('motorista', 'empresa')),
  add column vencimento date,
  add check (vencimento is null or pago_por = 'empresa');

-- A tabela de fretes continua só do administrador. O motorista recebe as cargas dele por aqui:
-- valor, R$/t, forma e vale-pedágio só vêm nos fretes liberados.
create function public.minhas_cargas() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'viagem_id', f.viagem_id, 'trecho', f.trecho, 'peso_t', f.peso_t)
    || case when f.visivel_motorista then jsonb_build_object('valor', f.valor, 'valor_t', f.valor_t, 'forma_pagamento', f.forma_pagamento, 'vale_pedagio', f.vale_pedagio)
       else '{"valor":null,"valor_t":null,"forma_pagamento":null,"vale_pedagio":null}'::jsonb end order by f.ordem, f.id), '[]'::jsonb)
  from public.viagem_fretes f join public.viagens v on v.id = f.viagem_id
  where v.motorista_id = privado.meu_motorista()
$$;
revoke execute on function public.minhas_cargas() from public, anon;
grant execute on function public.minhas_cargas() to authenticated;

-- Notificações no celular. Os gatilhos só anotam o que aconteceu; a Edge Function "avisos" escreve o texto e envia.
create table eventos (
  id bigint generated always as identity primary key,
  tipo text not null,
  ref uuid,
  motorista_id uuid,
  autor uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  feito_em timestamptz
);
create index on eventos (id) where feito_em is null;

create table avisos (
  id uuid primary key default gen_random_uuid(),
  email text not null references acessos on update cascade on delete cascade,
  chave text not null,                                    -- o mesmo aviso nunca chega duas vezes
  grupo text not null default '',
  titulo text not null,
  corpo text not null,
  link text not null default '/',
  urgente boolean not null default false,                 -- chega também de madrugada
  horas int not null default 72,                          -- depois disso não é mais entregue
  criado_em timestamptz not null default now(),
  lido_em timestamptz,
  enviado_em timestamptz,
  tentativas int not null default 0,
  unique (email, chave)
);
create index on avisos (email, criado_em desc);
create index on avisos (criado_em) where enviado_em is null;

-- Um registro por celular ou navegador. Só aceita os serviços de notificação dos navegadores, para o servidor nunca chamar outro endereço.
create table aparelhos (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.google\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id uuid not null references auth.users on delete cascade,
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 40),
  criado_em timestamptz not null default now()
);
create index on aparelhos (user_id);

-- O par de chaves nasce na própria função, no primeiro uso, e a senha entre o banco e a função nasce aqui. Ninguém precisa copiar nada.
create table avisos_config (
  id int primary key default 1 check (id = 1),
  url text,
  segredo text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  publica text,
  privada text
);
insert into avisos_config (url) values ('https://djdxqinuxlapdsekjmps.supabase.co/functions/v1/avisos');

alter table acessos add column avisos_off text[] not null default '{}' check (avisos_off <@ array['viagens','dinheiro','oficina','documentos','resumo','lembretes']);

do $$ declare t text; begin
  foreach t in array array['eventos','avisos','aparelhos','avisos_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t); -- só pelas funções abaixo
  end loop;
end $$;

-- Anotar nunca pode derrubar a viagem ou o gasto que está sendo salvo.
create function privado.anota(p_tipo text, p_ref uuid, p_motorista uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.eventos (tipo, ref, motorista_id) values (p_tipo, p_ref, p_motorista);
exception when others then raise warning 'evento %: %', p_tipo, sqlerrm;
end $$;

create function privado.ev_viagem() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'planejada' then perform privado.anota('viagem_nova', new.id, new.motorista_id); end if;
  elsif new.status <> old.status then
    if new.status = 'em_andamento' then perform privado.anota('viagem_iniciada', new.id, new.motorista_id);
    elsif new.status = 'concluida' then perform privado.anota('viagem_concluida', new.id, new.motorista_id);
    elsif new.status = 'cancelada' then perform privado.anota('viagem_cancelada', new.id, old.motorista_id); end if;
  elsif new.status in ('planejada', 'em_andamento') then
    if new.motorista_id <> old.motorista_id then
      perform privado.anota('viagem_cancelada', new.id, old.motorista_id);
      perform privado.anota('viagem_nova', new.id, new.motorista_id);
    elsif (new.origem, new.destino, new.data_saida, new.caminhao_id) is distinct from (old.origem, old.destino, old.data_saida, old.caminhao_id) then
      perform privado.anota('viagem_alterada', new.id, new.motorista_id);
    end if;
  end if;
  return null;
end $$;
create function privado.ev_lancamento() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.anota('gasto', new.id, new.motorista_id); return null; end $$;
create function privado.ev_adiantamento() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.anota('adiantamento', new.id, null); return null; end $$;
create function privado.ev_frete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.visivel_motorista and (tg_op = 'INSERT' or not old.visivel_motorista) then perform privado.anota('frete_liberado', new.id, null); end if;
  return null;
end $$;
create function privado.ev_atribuicao() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.fim is null then perform privado.anota('caminhao', new.id, new.motorista_id); end if; return null; end $$;
create trigger ev after insert or update on viagens for each row execute function privado.ev_viagem();
create trigger ev after insert on lancamentos for each row execute function privado.ev_lancamento();
create trigger ev after insert on adiantamentos for each row execute function privado.ev_adiantamento();
create trigger ev after insert or update on viagem_fretes for each row execute function privado.ev_frete();
create trigger ev after insert on atribuicoes for each row execute function privado.ev_atribuicao();

-- Chama a Edge Function. Se ela estiver fora, o evento fica guardado e a rotina de 5 minutos tenta de novo.
create function privado.chamar_avisos(p_dia boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c public.avisos_config;
begin
  select * into c from public.avisos_config;
  if c.url is null then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('dia', p_dia), headers := jsonb_build_object('Content-Type', 'application/json', 'x-segredo', c.segredo), timeout_milliseconds := 30000);
exception when others then raise warning 'avisos: %', sqlerrm;
end $$;
create function privado.eh_noite() returns boolean language sql stable set search_path = '' as $$
  select extract(hour from now() at time zone 'America/Sao_Paulo') not between 6 and 20
$$;
create function privado.retomar_avisos() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.eventos where feito_em is null) or exists (select 1 from public.avisos
      where enviado_em is null and tentativas < 5 and criado_em > now() - make_interval(hours => horas) and (urgente or not privado.eh_noite()))
    then perform privado.chamar_avisos(false); end if;
end $$;
create function privado.ev_novo() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.chamar_avisos(false); return null; end $$;
create trigger enviar after insert on eventos for each statement execute function privado.ev_novo();

-- Do aplicativo ------------------------------------------------------------------------------------------------------
create function privado.meu_email() returns text language sql stable security definer set search_path = '' as $$
  select email from public.acessos where user_id = auth.uid() and ativo
$$;
create function public.meus_avisos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('chave', (select publica from public.avisos_config),
    'off', (select to_jsonb(avisos_off) from public.acessos where email = privado.meu_email()),
    'avisos', coalesce((select jsonb_agg(to_jsonb(x)) from (select id, titulo, corpo, link, criado_em, lido_em from public.avisos where email = privado.meu_email() order by criado_em desc, id limit 60) x), '[]'::jsonb))
  where privado.meu_email() is not null
$$;
create function public.ler_avisos() returns void language sql security definer set search_path = '' as $$
  update public.avisos set lido_em = now() where email = privado.meu_email() and lido_em is null
$$;
create function public.silenciar_avisos(p_grupos text[]) returns void language sql security definer set search_path = '' as $$
  update public.acessos set avisos_off = p_grupos where email = privado.meu_email()
$$;
-- O mesmo celular pode trocar de usuário: passa a ser de quem entrou por último.
create function public.registrar_aparelho(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = '' as $$
declare v_antes uuid;
begin
  if privado.meu_email() is null then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select user_id into v_antes from public.aparelhos where endpoint = p_endpoint;
  insert into public.aparelhos (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  if v_antes is distinct from auth.uid() then perform privado.anota('ligado', null, null); end if;
end $$;
create function public.remover_aparelho(p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from public.aparelhos where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Do servidor (Edge Function) ------------------------------------------------------------------------------------------
-- Sem a senha certa devolve nulo, antes de ler qualquer dado.
create function public.avisos_ler(p_segredo text) returns jsonb language sql stable security definer set search_path = '' as $$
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
      'oficina', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em) from public.lancamentos l where l.prestador_id is not null and l.servico_id is not null), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;
-- Vale o primeiro par gravado, mesmo se duas chamadas chegarem juntas.
create function public.avisos_chaves(p_publica text, p_privada text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.avisos_config set publica = p_publica, privada = p_privada where publica is null;
  return (select jsonb_build_object('publica', publica, 'privada', privada) from public.avisos_config);
end $$;
create function public.avisos_gravar(p_avisos jsonb, p_eventos bigint[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos (email, chave, grupo, titulo, corpo, link, urgente, horas)
    select x.email, x.chave, x.grupo, left(x.titulo, 120), left(x.corpo, 400), x.link, x.urgente, x.horas
    from jsonb_to_recordset(p_avisos) x(email text, chave text, grupo text, titulo text, corpo text, link text, urgente boolean, horas int)
    on conflict (email, chave) do nothing;
  update public.eventos set feito_em = now() where id = any (p_eventos);
  delete from public.eventos where feito_em < now() - interval '30 days';
  delete from public.avisos where criado_em < now() - interval '120 days';
end $$;
-- Reserva o que vai sair agora: duas chamadas ao mesmo tempo não mandam em dobro. Grupo silenciado fica na lista do app, sem tocar o celular.
create function public.avisos_pegar() returns jsonb language sql security definer set search_path = '' as $$
  with pego as (
    update public.avisos set enviado_em = now(), tentativas = tentativas + 1 where id in (
      select id from public.avisos where enviado_em is null and tentativas < 5 and criado_em > now() - make_interval(hours => horas)
        and (urgente or not privado.eh_noite()) order by criado_em for update skip locked)
    returning *)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'titulo', p.titulo, 'corpo', p.corpo, 'link', p.link, 'urgente', p.urgente, 'horas', p.horas,
    'naolidos', (select count(*) from public.avisos n where n.email = p.email and n.lido_em is null),
    'aparelhos', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', ap.endpoint, 'p256dh', ap.p256dh, 'auth', ap.auth)), '[]') from public.aparelhos ap where ap.user_id = a.user_id)) order by p.criado_em, p.id), '[]')
  from pego p join public.acessos a on a.email = p.email and a.ativo and not p.grupo = any (a.avisos_off)
$$;
create function public.avisos_falhou(p_ids uuid[], p_mortos text[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.avisos set enviado_em = null where id = any (p_ids);
  delete from public.aparelhos where endpoint = any (p_mortos);
end $$;

revoke all on all functions in schema privado from public, anon;
revoke execute on function privado.anota(text, uuid, uuid), privado.chamar_avisos(boolean), privado.retomar_avisos() from authenticated;
revoke execute on function public.meus_avisos(), public.ler_avisos(), public.silenciar_avisos(text[]), public.registrar_aparelho(text, text, text), public.remover_aparelho(text) from public, anon;
grant execute on function public.meus_avisos(), public.ler_avisos(), public.silenciar_avisos(text[]), public.registrar_aparelho(text, text, text), public.remover_aparelho(text) to authenticated;
revoke execute on function public.avisos_ler(text), public.avisos_chaves(text, text), public.avisos_gravar(jsonb, bigint[]), public.avisos_pegar(), public.avisos_falhou(uuid[], text[]) from public, anon, authenticated;
grant execute on function public.avisos_ler(text), public.avisos_chaves(text, text), public.avisos_gravar(jsonb, bigint[]), public.avisos_pegar(), public.avisos_falhou(uuid[], text[]) to service_role;

-- Chamadas de rede e agendamento só existem no Supabase; nos testes locais este trecho não roda.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('avisos-dia', '0 11 * * *', 'select privado.chamar_avisos(true)');        -- 8h em Brasília
    perform cron.schedule('avisos-pendentes', '*/5 * * * *', 'select privado.retomar_avisos()');
  end if;
end $$;

-- O portão das Edge Functions pede a chave do projeto. É a chave pública, a mesma que vai no app; quem autoriza de fato é o segredo.
alter table avisos_config add column chave_publica_projeto text;
update avisos_config set chave_publica_projeto = 'sb_publishable_ZFzpHngHGucyIotnV8SJnw_n3ZD4MCD' where url is not null;
create or replace function privado.chamar_avisos(p_dia boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c public.avisos_config;
begin
  select * into c from public.avisos_config;
  if c.url is null then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('dia', p_dia), headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', c.chave_publica_projeto, 'x-segredo', c.segredo), timeout_milliseconds := 30000);
exception when others then raise warning 'avisos: %', sqlerrm;
end $$;

-- Clientes, recebimentos, contas pagas, vencimentos de documentos, revisão por km, acerto fechado e guia do primeiro acesso.
create table clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = trim(nome) and length(nome) between 2 and 80),
  telefone text check (length(telefone) <= 40),
  prazo_dias int check (prazo_dias between 0 and 365),              -- prazo combinado depois da chegada; nulo = na chegada
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index cliente_nome on clientes (lower(nome));

-- Ficam na tabela de fretes, que só o administrador lê: o motorista não vê cliente, vencimento nem recebimento.
alter table viagem_fretes
  add column cliente_id uuid references clientes,
  add column vencimento date,
  add column recebido numeric(12,2) not null default 0 check (recebido >= 0),
  add column recebido_em date;
create index on viagem_fretes (cliente_id);

alter table lancamentos
  add column pago_em date,                                          -- conta a prazo que a empresa já pagou
  add column conferido boolean not null default false,              -- gasto fora do padrão que o administrador já olhou
  add check (pago_em is null or pago_por = 'empresa');
-- Quem lança não marca a própria conta como paga nem como conferida.
drop policy motorista_lanca on lancamentos;
create policy motorista_lanca on lancamentos for insert to authenticated with check (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and pago_em is null and not conferido
  and ((viagem_id is null and privado.dirigia(caminhao_id, data)) or privado.viagem_minha(viagem_id, caminhao_id)));

create table documentos (
  caminhao_id uuid not null references caminhoes on delete cascade,
  tipo text not null check (tipo in ('licenciamento', 'seguro', 'ipva', 'tacografo')),
  validade date not null,
  primary key (caminhao_id, tipo)
);
alter table motoristas add column toxicologico_validade date;
alter table caminhoes
  add column tanque_litros int check (tanque_litros between 30 and 5000),
  add column revisao_cada_km int check (revisao_cada_km between 1000 and 300000),
  add column revisao_ultima_km int check (revisao_ultima_km >= 0);
alter table servicos add column conta_revisao boolean not null default false;
update servicos set conta_revisao = true where nome = 'Revisão preventiva';

alter table parametros add column saldo_caixa numeric(14,2), add column saldo_em date, add check ((saldo_caixa is null) = (saldo_em is null));
alter table acessos add column guia_visto boolean not null default false;

-- Acerto: foto da conta no dia em que foi fechada. Se algo mudar depois, o app mostra a diferença em vez de mudar o que foi combinado.
create table acertos (
  viagem_id uuid primary key references viagens on delete cascade,
  motorista_id uuid not null references motoristas,
  frete numeric(12,2) not null, comissao_pct numeric(5,2) not null,
  comissao numeric(12,2) not null, diarias numeric(12,2) not null, gastos numeric(12,2) not null,
  adiantado numeric(12,2) not null, recebido numeric(12,2) not null, saldo numeric(12,2) not null,
  fechado_em timestamptz not null default now(),
  pago_em date,
  forma_pagamento forma_pagamento,
  respondido_em timestamptz, concorda boolean, motivo text check (length(motivo) <= 500),
  check (abs(comissao + diarias + gastos - adiantado - recebido - saldo) < 0.02),
  check ((respondido_em is null) = (concorda is null))
);
create index on acertos (motorista_id);

do $$ declare t text; begin
  foreach t in array array['clientes', 'documentos', 'acertos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
  end loop;
end $$;

-- A resposta é do motorista: ninguém confirma por ele, e mudar um valor pede nova confirmação.
create function privado.guarda_acerto() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.respondido_em := null; new.concorda := null; new.motivo := null;
  elsif (new.comissao, new.diarias, new.gastos, new.adiantado, new.recebido, new.saldo, new.motorista_id) is distinct from (old.comissao, old.diarias, old.gastos, old.adiantado, old.recebido, old.saldo, old.motorista_id) then
    new.respondido_em := null; new.concorda := null; new.motivo := null;
  elsif (new.respondido_em, new.concorda, new.motivo) is distinct from (old.respondido_em, old.concorda, old.motivo) and privado.meu_motorista() is distinct from new.motorista_id then
    raise exception 'Só o motorista confirma o acerto' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guarda before insert or update on acertos for each row execute function privado.guarda_acerto();

-- Sem o percentual e sem o valor do frete, que podem estar ocultos dele.
create function public.meus_acertos() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(a) - 'frete' - 'comissao_pct' order by a.fechado_em desc), '[]'::jsonb)
  from public.acertos a where a.motorista_id = privado.meu_motorista()
$$;
create function public.responder_acerto(p_viagem uuid, p_concorda boolean, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if privado.meu_motorista() is null then raise exception 'Sem acesso' using errcode = '42501'; end if;
  update public.acertos set concorda = p_concorda, respondido_em = now(), motivo = case when p_concorda then null else nullif(left(trim(p_motivo), 500), '') end
    where viagem_id = p_viagem and motorista_id = privado.meu_motorista() and concorda is distinct from true;
  if not found and not exists (select 1 from public.acertos where viagem_id = p_viagem and motorista_id = privado.meu_motorista() and concorda) then
    raise exception 'Este acerto foi reaberto. Atualize a tela.'; end if;
end $$;

-- Corrige sem apagar: a foto e a viagem continuam. O motorista só nas primeiras 24 horas e antes do acerto.
create function public.corrigir_lancamento(p_id uuid, p_data date, p_valor numeric, p_litros numeric, p_km int, p_tanque_cheio boolean, p_descricao text, p_pago_por text, p_vencimento date)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.lancamentos; v_km int;
begin
  select * into l from public.lancamentos where id = p_id for update;
  if l.id is null or not (privado.eh_admin() or l.motorista_id = privado.meu_motorista()) then raise exception 'Lançamento não encontrado' using errcode = '42501'; end if;
  if not privado.eh_admin() then
    if l.criado_por is distinct from auth.uid() or l.criado_em < now() - interval '24 hours' then raise exception 'Só dá para corrigir nas primeiras 24 horas. Fale com o administrador.'; end if;
    if exists (select 1 from public.acertos where viagem_id = l.viagem_id) then raise exception 'O acerto desta viagem já foi fechado. Fale com o administrador.'; end if;
  end if;
  update public.lancamentos set data = p_data, valor = p_valor, litros = p_litros, km = p_km, tanque_cheio = coalesce(p_tanque_cheio, false), descricao = p_descricao,
    pago_por = p_pago_por, vencimento = p_vencimento, pago_em = case when p_pago_por = 'empresa' and p_vencimento is not null then pago_em end, conferido = privado.eh_admin() and conferido where id = p_id;
  -- Se o km errado tinha virado o km do caminhão, volta para o maior km que continua registrado.
  if p_km is distinct from l.km then
    select greatest((select max(x.km) from public.lancamentos x where x.caminhao_id = l.caminhao_id and x.km - c.km_atual < 10000), (select max(greatest(v.km_inicial, v.km_final)) from public.viagens v where v.caminhao_id = l.caminhao_id)) into v_km from public.caminhoes c where c.id = l.caminhao_id;
    update public.caminhoes set km_atual = v_km where id = l.caminhao_id and v_km is not null and (km_atual = l.km or (v_km > km_atual and v_km - km_atual < 10000));
  end if;
end $$;

create function public.marcar_guia() returns void language sql security definer set search_path = '' as $$
  update public.acessos set guia_visto = true where email = privado.meu_email()
$$;
create or replace function public.meus_avisos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('chave', (select publica from public.avisos_config),
    'off', (select to_jsonb(avisos_off) from public.acessos where email = privado.meu_email()),
    'guia', (select guia_visto from public.acessos where email = privado.meu_email()),
    'avisos', coalesce((select jsonb_agg(to_jsonb(x)) from (select id, titulo, corpo, link, criado_em, lido_em from public.avisos where email = privado.meu_email() order by criado_em desc, id limit 60) x), '[]'::jsonb))
  where privado.meu_email() is not null
$$;

create function privado.ev_acerto() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform privado.anota('acerto', new.viagem_id, new.motorista_id);
  elsif new.respondido_em is not null and new.respondido_em is distinct from old.respondido_em then perform privado.anota('acerto_resposta', new.viagem_id, new.motorista_id);
  elsif new.pago_em is not null and old.pago_em is null then perform privado.anota('acerto_pago', new.viagem_id, new.motorista_id); end if;
  return null;
end $$;
create trigger ev after insert or update on acertos for each row execute function privado.ev_acerto();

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
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;

revoke all on function privado.guarda_acerto(), privado.ev_acerto() from public, anon, authenticated;
revoke execute on function public.meus_acertos(), public.responder_acerto(uuid, boolean, text), public.marcar_guia(), public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date) from public, anon;
grant execute on function public.meus_acertos(), public.responder_acerto(uuid, boolean, text), public.marcar_guia(), public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date) to authenticated;

-- Rota escolhida para a viagem, para abrir no mapa mesmo sem sinal. Tabela à parte: o desenho é grande e só as viagens abertas carregam o seu.
create table viagem_rotas (
  viagem_id uuid primary key references viagens on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  km int not null check (km between 1 and 9000),
  minutos int not null check (minutos between 1 and 20000),
  tem_pedagio boolean not null default false,
  linha text not null check (char_length(linha) between 4 and 24000), -- polilinha codificada, 5 casas
  em timestamptz not null default now()
);

-- O motorista escolhe a rota das viagens dele que ainda não terminaram.
create function privado.minha_viagem_aberta(p_viagem uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.viagens v where v.id = p_viagem and v.motorista_id = privado.meu_motorista() and v.status in ('planejada', 'em_andamento'))
$$;
revoke all on function privado.minha_viagem_aberta(uuid) from public, anon;
grant execute on function privado.minha_viagem_aberta(uuid) to authenticated;

alter table viagem_rotas enable row level security;
revoke all on viagem_rotas from anon, authenticated;
grant select, insert, update, delete on viagem_rotas to authenticated;
create policy admin_tudo on viagem_rotas for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create policy motorista_le_rota on viagem_rotas for select to authenticated using (privado.viagem_minha(viagem_id, null));
create policy motorista_poe_rota on viagem_rotas for insert to authenticated with check (privado.minha_viagem_aberta(viagem_id));
create policy motorista_troca_rota on viagem_rotas for update to authenticated using (privado.minha_viagem_aberta(viagem_id)) with check (privado.minha_viagem_aberta(viagem_id));

-- Mudou o trajeto ou o caminhão: a rota antiga não serve mais (outra altura, outro peso).
create function privado.limpa_rota() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.viagem_rotas where viagem_id = new.id;
  return null;
end $$;
revoke all on function privado.limpa_rota() from public, anon, authenticated;
create trigger rota_velha after update on viagens for each row
  when ((new.origem, new.destino, new.caminhao_id) is distinct from (old.origem, old.destino, old.caminhao_id)) execute function privado.limpa_rota();

-- Onde abastecer: os postos da frota, com o preço que cada abastecimento já informa.
create table postos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(trim(nome)) between 2 and 80),
  lat numeric(8,5) check (lat between -90 and 90),
  lon numeric(8,5) check (lon between -180 and 180),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check ((lat is null) = (lon is null))
);
alter table lancamentos add column posto_id uuid references postos on delete set null, add check (posto_id is null or tipo = 'combustivel');
create index on lancamentos (posto_id, data desc) where posto_id is not null;
-- Postos que existem no mapa ao longo da rota escolhida: [[nome, lat, lon], ...]
alter table viagem_rotas add column postos jsonb not null default '[]' check (jsonb_typeof(postos) = 'array' and octet_length(postos::text) < 40000);
-- O que o motorista leu no marcador
alter table caminhoes add column medidor_km int check (medidor_km >= 0), add column medidor_litros numeric(7,1) check (medidor_litros >= 0), add column medidor_em timestamptz;

alter table postos enable row level security;
revoke all on postos from anon, authenticated;
grant select, insert, update, delete on postos to authenticated;
create policy admin_tudo on postos for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
-- O motorista lê os postos só pela função abaixo.

-- O último preço de cada posto, da frota toda. Sem dizer quem abasteceu, quanto gastou ou em que viagem.
-- Preço muito fora do parâmetro é erro de digitação e não entra.
create function privado.lista_postos() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'lat', p.lat, 'lon', p.lon, 'ativo', p.ativo, 'preco', x.preco, 'em', x.data, 'n', coalesce(x.n, 0)) order by p.nome), '[]'::jsonb)
  from public.postos p left join lateral (
    select round(l.valor / l.litros, 3) as preco, l.data, count(*) over () as n from public.lancamentos l, public.parametros q
     where l.posto_id = p.id and l.litros > 0 and l.valor / l.litros between q.preco_diesel * 0.6 and q.preco_diesel * 1.6
     order by l.data desc, l.criado_em desc limit 1) x on true
$$;
create function public.postos_da_frota() returns jsonb language sql stable security definer set search_path = '' as $$
  select privado.lista_postos() where privado.eh_admin() or privado.meu_motorista() is not null
$$;

create function privado.metros(la1 numeric, lo1 numeric, la2 numeric, lo2 numeric) returns double precision language sql immutable set search_path = '' as $$
  select 111195 * sqrt(power((la2 - la1)::float8, 2) + power((lo2 - lo1)::float8 * cos(radians(la1::float8)), 2))
$$;
-- Posto novo digitado pelo motorista. Nomes se repetem pelo Brasil: o que decide é o lugar; sem lugar, o nome.
create function public.resolver_posto(p_id uuid, p_nome text, p_lat numeric default null, p_lon numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; n text := trim(regexp_replace(p_nome, '\s+', ' ', 'g'));
begin
  if not (privado.eh_admin() or privado.meu_motorista() is not null) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select id into v from public.postos where id = p_id;
  if v is null and p_lat is not null and p_lon is not null then
    select id into v from public.postos where lat is not null and privado.metros(lat, lon, p_lat, p_lon) < 250 order by privado.metros(lat, lon, p_lat, p_lon) limit 1;
  end if;
  if v is null then select id into v from public.postos where lower(nome) = lower(n) and (lat is null or p_lat is null) order by criado_em limit 1; end if;
  if v is null then insert into public.postos (id, nome, lat, lon) values (p_id, n, p_lat, p_lon) returning id into v;
  elsif p_lat is not null and p_lon is not null then update public.postos set lat = p_lat, lon = p_lon where id = v and lat is null; end if;
  return v;
end $$;

create function public.informar_tanque(p_caminhao uuid, p_km int, p_litros numeric) returns void language plpgsql security definer set search_path = '' as $$
declare c public.caminhoes;
begin
  if not (privado.eh_admin() or privado.vejo_caminhao(p_caminhao)) then raise exception 'Caminhão não encontrado' using errcode = '42501'; end if;
  select * into c from public.caminhoes where id = p_caminhao for update;
  if p_km is null or p_km < c.km_atual - 3000 or p_km > c.km_atual + 10000 then raise exception 'Confira o km do painel. O último registro foi %.', c.km_atual; end if;
  if p_litros is null or p_litros < 0 or p_litros > coalesce(c.tanque_litros, 3000) then raise exception 'Confira a quantidade de diesel.'; end if;
  update public.caminhoes set medidor_km = p_km, medidor_litros = p_litros, medidor_em = now(), km_atual = greatest(km_atual, p_km) where id = p_caminhao;
end $$;

revoke all on function privado.lista_postos(), privado.metros(numeric, numeric, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.postos_da_frota(), public.resolver_posto(uuid, text, numeric, numeric), public.informar_tanque(uuid, int, numeric) from public, anon;
grant execute on function public.postos_da_frota(), public.resolver_posto(uuid, text, numeric, numeric), public.informar_tanque(uuid, int, numeric) to authenticated;

-- Novo grupo de avisos do motorista
alter table acessos drop constraint acessos_avisos_off_check;
alter table acessos add constraint acessos_avisos_off_check check (avisos_off <@ array['viagens','dinheiro','oficina','documentos','resumo','lembretes','diesel']);

-- O serviço de avisos passa a enxergar postos e rotas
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
      'rotas', coalesce((select jsonb_agg(to_jsonb(x)) from public.viagem_rotas x join public.viagens v on v.id = x.viagem_id where v.status in ('planejada', 'em_andamento')), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;

-- Aparência do caminhão, só para o desenho nas telas. Vazio: branco, carga seca e cabine deduzida do modelo.
alter table caminhoes
  add column cor text check (cor ~ '^#[0-9a-f]{6}$'),
  add column carroceria text check (carroceria in ('carga_seca', 'prancha', 'guindaste', 'bau', 'sider', 'graneleiro', 'basculante', 'tanque', 'cavalo')),
  add column cabine text check (cabine in ('leve', 'media', 'alta', 'bicuda'));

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

-- Perfil Atendimento: cadastra viagens e fretes e acompanha os motoristas. Não vê custos, gastos, lucro, recebimentos,
-- adiantamentos, acertos nem parâmetros, e não muda viagem que já terminou.
-- O valor novo do tipo não pode ser usado na mesma transação em que nasce: por isso as comparações são com ::text.
alter type papel_usuario add value if not exists 'atendimento';
alter table acessos drop constraint acessos_check;
alter table acessos add constraint acessos_check check (case papel::text when 'motorista' then motorista_id is not null when 'atendimento' then motorista_id is null else true end);

create function privado.eh_atendimento() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.meu_cadastro() where papel::text = 'atendimento')
$$;
revoke all on function privado.eh_atendimento() from public, anon;
grant execute on function privado.eh_atendimento() to authenticated;

-- Só leitura, e só do que não tem custo nem resultado.
do $$ declare t text; begin
  foreach t in array array['motoristas', 'caminhoes', 'atribuicoes', 'viagens', 'viagem_rotas', 'clientes'] loop
    execute format('create policy atendimento_le on public.%I for select to authenticated using ((select privado.eh_atendimento()))', t);
  end loop;
end $$;
-- Cliente novo entra pelo cadastro do frete. O prazo de pagamento é do administrador.
create policy atendimento_inclui on clientes for insert to authenticated with check ((select privado.eh_atendimento()) and prazo_dias is null and ativo);

create function privado.viagem_aberta(p_viagem uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.viagens where id = p_viagem and status in ('planejada', 'em_andamento'))
$$;
revoke all on function privado.viagem_aberta(uuid) from public, anon;
grant execute on function privado.viagem_aberta(uuid) to authenticated;
create policy atendimento_poe_rota on viagem_rotas for insert to authenticated with check ((select privado.eh_atendimento()) and privado.viagem_aberta(viagem_id));
create policy atendimento_troca_rota on viagem_rotas for update to authenticated
  using ((select privado.eh_atendimento()) and privado.viagem_aberta(viagem_id)) with check ((select privado.eh_atendimento()) and privado.viagem_aberta(viagem_id));

-- A tabela de fretes tem o que já foi recebido, e RLS filtra linhas, não colunas: o atendimento lê e grava só por estas funções.
create function public.atendimento_fretes() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'viagem_id', f.viagem_id, 'trecho', f.trecho, 'peso_t', f.peso_t, 'valor_t', f.valor_t, 'valor', f.valor, 'vale_pedagio', f.vale_pedagio,
    'forma_pagamento', f.forma_pagamento, 'recebido_por', f.recebido_por, 'visivel_motorista', f.visivel_motorista, 'ordem', f.ordem, 'cliente_id', f.cliente_id, 'vencimento', f.vencimento) order by f.ordem, f.id), '[]'::jsonb)
  from public.viagem_fretes f join public.viagens v on v.id = f.viagem_id
  where v.data_saida > current_date - 400 and privado.eh_atendimento()
$$;

create function public.atendimento_salvar_viagem(p_viagem jsonb, p_fretes jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.viagens; a public.viagens; f public.viagem_fretes; o public.viagem_fretes; v_ids uuid[] := '{}';
begin
  if not privado.eh_atendimento() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p_viagem) is distinct from 'object' or jsonb_typeof(p_fretes) is distinct from 'array' or length(p_viagem::text) + length(p_fretes::text) > 20000 then raise exception 'Confira os dados da viagem.'; end if;
  v := jsonb_populate_record(null::public.viagens, p_viagem);
  -- NaN é maior que qualquer número: o teto também o barra
  if v.id is null or not coalesce(v.pedagio_previsto, 0) < 1000000 then raise exception 'Confira os dados da viagem.'; end if;
  select * into a from public.viagens where id = v.id for update;
  if not found then
    insert into public.viagens (id, caminhao_id, motorista_id, origem, destino, carga, data_saida, dias_previstos, km_previsto, km_vazio, pedagio_previsto)
      values (v.id, v.caminhao_id, v.motorista_id, v.origem, v.destino, v.carga, v.data_saida, v.dias_previstos, v.km_previsto, v.km_vazio, v.pedagio_previsto);
  else
    if a.status not in ('planejada', 'em_andamento') or privado.acerto_fechado(a.id) then raise exception 'Esta viagem já terminou. Peça ao administrador para alterar.'; end if;
    if a.status = 'em_andamento' and (v.status = 'cancelada' or (v.caminhao_id, v.motorista_id) is distinct from (a.caminhao_id, a.motorista_id)) then
      raise exception 'O motorista já iniciou esta viagem. Peça ao administrador para trocar ou cancelar.'; end if;
    -- Km do painel e situação são do motorista. Depois da saída, a data que vale é a que ele registrou.
    update public.viagens set caminhao_id = v.caminhao_id, motorista_id = v.motorista_id, origem = v.origem, destino = v.destino, carga = v.carga,
      status = case when v.status = 'cancelada' then 'cancelada' else a.status end, data_saida = case when a.status = 'planejada' then v.data_saida else a.data_saida end,
      dias_previstos = v.dias_previstos, km_previsto = v.km_previsto, km_vazio = v.km_vazio, pedagio_previsto = v.pedagio_previsto where id = v.id;
  end if;
  for f in select * from jsonb_populate_recordset(null::public.viagem_fretes, p_fretes) loop
    if f.id is null or not (coalesce(f.valor, 0) <= 100000000 and coalesce(f.vale_pedagio, 0) <= 1000000 and coalesce(f.peso_t, 0) < 100 and coalesce(f.valor_t, 0) <= 1000000 and isfinite(coalesce(f.vencimento, current_date))) then raise exception 'Confira os valores do frete.'; end if;
    v_ids := v_ids || f.id;
    select * into o from public.viagem_fretes where id = f.id for update;
    if not found then
      insert into public.viagem_fretes (id, viagem_id, trecho, peso_t, valor_t, valor, vale_pedagio, forma_pagamento, recebido_por, ordem, cliente_id, vencimento)
        values (f.id, v.id, f.trecho, f.peso_t, f.valor_t, f.valor, coalesce(f.vale_pedagio, 0), f.forma_pagamento, coalesce(f.recebido_por, 'empresa'), coalesce(f.ordem, 0), f.cliente_id, f.vencimento);
    else
      if o.viagem_id <> v.id then raise exception 'Frete não encontrado' using errcode = '42501'; end if;
      if o.recebido > 0 and (f.valor, f.recebido_por, f.cliente_id) is distinct from (o.valor, o.recebido_por, o.cliente_id) then raise exception 'Este frete já tem pagamento registrado. Peça ao administrador para alterar.'; end if;
      update public.viagem_fretes set trecho = f.trecho, peso_t = f.peso_t, valor_t = f.valor_t, valor = f.valor, vale_pedagio = coalesce(f.vale_pedagio, 0), forma_pagamento = f.forma_pagamento,
        recebido_por = coalesce(f.recebido_por, 'empresa'), ordem = coalesce(f.ordem, 0), cliente_id = f.cliente_id, vencimento = f.vencimento where id = f.id;
    end if;
  end loop;
  if exists (select 1 from public.viagem_fretes x where x.viagem_id = v.id and x.id <> all (v_ids) and x.recebido > 0) then raise exception 'Este frete já tem pagamento registrado. Peça ao administrador para alterar.'; end if;
  delete from public.viagem_fretes x where x.viagem_id = v.id and x.id <> all (v_ids);
end $$;
revoke all on function public.atendimento_fretes(), public.atendimento_salvar_viagem(jsonb, jsonb) from public, anon;
grant execute on function public.atendimento_fretes(), public.atendimento_salvar_viagem(jsonb, jsonb) to authenticated;

-- Para calcular a rota do caminhão: preço do diesel e a cota diária do mapa.
create or replace function public.preco_diesel() returns numeric language sql stable security definer set search_path = '' as $$
  select preco_diesel from public.parametros where privado.eh_admin() or privado.eh_atendimento() or privado.meu_motorista() is not null
$$;
create or replace function public.usar_rotas(p_acao text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.eh_atendimento() or privado.meu_motorista() is not null) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  return case p_acao when 'rotas' then privado.conta_uso('rotas', 80) when 'postos' then privado.conta_uso('postos', 80) when 'alertas' then privado.conta_uso('alertas', 200) else false end;
end $$;

-- Um motorista pode trabalhar com vários caminhões. O vínculo no cadastro é só quem costuma dirigir: em cada viagem se escolhe o par.
drop index atribuicao_motorista_vigente;
create index atribuicao_motorista on atribuicoes (motorista_id) where fim is null;
create or replace function public.atribuir_caminhao(p_caminhao uuid, p_motorista uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then raise exception 'Apenas administradores' using errcode = '42501'; end if;
  if exists (select 1 from public.atribuicoes where caminhao_id = p_caminhao and motorista_id = p_motorista and fim is null) then return; end if;
  update public.atribuicoes set fim = greatest(inicio, current_date) where fim is null and caminhao_id = p_caminhao;
  if p_motorista is not null then insert into public.atribuicoes (caminhao_id, motorista_id) values (p_caminhao, p_motorista); end if;
end $$;

-- Gasto fora de viagem (abastecer na véspera, por exemplo): vale para quem costuma dirigir e para quem tem viagem com o caminhão naqueles dias.
create or replace function privado.dirigia(p_caminhao uuid, p_data date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.atribuicoes a
    where a.caminhao_id = p_caminhao and a.motorista_id = privado.meu_motorista() and p_data >= a.inicio and (a.fim is null or p_data <= a.fim))
  or exists (select 1 from public.viagens v
    where v.caminhao_id = p_caminhao and v.motorista_id = privado.meu_motorista() and v.status <> 'cancelada'
      and p_data between v.data_saida - 3 and coalesce(v.data_chegada, v.data_saida + v.dias_previstos) + 3)
$$;

-- CLT ou PJ. PJ emite nota e não tem encargos.
alter table motorista_custos add column regime text not null default 'clt';
alter table motorista_custos add constraint motorista_custos_regime check (regime in ('clt', 'pj') and (regime = 'clt' or encargos_pct = 0));

-- Nome e foto da conta Google de quem trabalha no escritório, só para o administrador.
create function public.equipe() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('email', a.email, 'entrou', u.id is not null,
    'nome', coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), 'foto', coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture'))), '[]'::jsonb)
  from public.acessos a left join auth.users u on u.id = a.user_id where a.papel::text <> 'motorista' and privado.eh_admin()
$$;
revoke all on function public.equipe() from public, anon;
grant execute on function public.equipe() to authenticated;

-- Notificações com botão: acao é o texto do botão, e o link já leva para onde a pendência se resolve.
alter table avisos add column acao text;
create or replace function public.avisos_gravar(p_avisos jsonb, p_eventos bigint[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos (email, chave, grupo, titulo, corpo, link, urgente, horas, acao)
    select x.email, x.chave, x.grupo, left(x.titulo, 120), left(x.corpo, 400), x.link, x.urgente, x.horas, left(x.acao, 40)
    from jsonb_to_recordset(p_avisos) x(email text, chave text, grupo text, titulo text, corpo text, link text, urgente boolean, horas int, acao text)
    on conflict (email, chave) do nothing;
  update public.eventos set feito_em = now() where id = any (p_eventos);
  delete from public.eventos where feito_em < now() - interval '30 days';
  delete from public.avisos where criado_em < now() - interval '120 days';
end $$;
create or replace function public.avisos_pegar() returns jsonb language sql security definer set search_path = '' as $$
  with pego as (
    update public.avisos set enviado_em = now(), tentativas = tentativas + 1 where id in (
      select id from public.avisos where enviado_em is null and tentativas < 5 and criado_em > now() - make_interval(hours => horas)
        and (urgente or not privado.eh_noite()) order by criado_em for update skip locked)
    returning *)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'titulo', p.titulo, 'corpo', p.corpo, 'link', p.link, 'acao', p.acao, 'urgente', p.urgente, 'horas', p.horas,
    'naolidos', (select count(*) from public.avisos n where n.email = p.email and n.lido_em is null),
    'aparelhos', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', ap.endpoint, 'p256dh', ap.p256dh, 'auth', ap.auth)), '[]') from public.aparelhos ap where ap.user_id = a.user_id)) order by p.criado_em, p.id), '[]')
  from pego p join public.acessos a on a.email = p.email and a.ativo and not p.grupo = any (a.avisos_off)
$$;
create or replace function public.meus_avisos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('chave', (select publica from public.avisos_config),
    'off', (select to_jsonb(avisos_off) from public.acessos where email = privado.meu_email()),
    'guia', (select guia_visto from public.acessos where email = privado.meu_email()),
    'avisos', coalesce((select jsonb_agg(to_jsonb(x)) from (select id, chave, titulo, corpo, link, criado_em, lido_em from public.avisos where email = privado.meu_email() order by criado_em desc, id limit 60) x), '[]'::jsonb))
  where privado.meu_email() is not null
$$;

-- Hora-máquina: máquinas, operadores, obras e o registro diário do horímetro.
-- O operador é uma pessoa do mesmo cadastro do motorista: quem faz as duas coisas usa um acesso só.
alter table motoristas add column dirige boolean not null default true, add column opera boolean not null default false,
  add column treinamento_validade date, add constraint motorista_funcao check (dirige or opera);
alter table motorista_custos add column valor_hora numeric(10,2) not null default 0 check (valor_hora >= 0 and valor_hora < 100000);

create table maquinas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo ~ '^[a-z_]{2,40}$'),
  modelo text not null check (length(modelo) between 1 and 80),
  identificacao text check (length(identificacao) <= 40),       -- placa, frota ou número de série
  ano int check (ano between 1950 and 2100),
  horimetro numeric(9,1) not null default 0 check (horimetro >= 0 and horimetro < 1000000),
  consumo_lh numeric(6,2) check (consumo_lh > 0 and consumo_lh < 1000),
  ativo boolean not null default true
);
create table maquina_valores (maquina_id uuid primary key references maquinas on delete cascade, valor_hora numeric(10,2) not null default 0 check (valor_hora >= 0 and valor_hora < 100000));
create table obras (
  id uuid primary key default gen_random_uuid(),
  numero int generated always as identity,
  cliente_id uuid references clientes,
  nome text not null check (length(nome) between 1 and 120),
  local text not null check (length(local) between 1 and 160),
  status status_viagem not null default 'planejada',
  inicio date not null,
  fim_previsto date,
  encerrada_em date,
  obs text check (length(obs) <= 600),
  criado_em timestamptz not null default now(),
  check (fim_previsto >= inicio)
);
create table obra_maquinas (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references obras on delete cascade,
  maquina_id uuid not null references maquinas,
  motorista_id uuid not null references motoristas,
  unique (obra_id, maquina_id)
);
create index on obra_maquinas (motorista_id);
create index on obra_maquinas (maquina_id);
-- RLS filtra linhas, não colunas: o que é dinheiro fica à parte, e o operador nunca recebe.
create table obra_valores (
  obra_maquina_id uuid primary key references obra_maquinas on delete cascade,
  valor_hora numeric(10,2) not null default 0 check (valor_hora >= 0 and valor_hora < 100000),
  minimo_horas numeric(7,1) not null default 0 check (minimo_horas >= 0 and minimo_horas < 100000),
  transporte numeric(10,2) not null default 0 check (transporte >= 0 and transporte < 10000000),
  diesel_cliente boolean not null default false,
  cobra_espera boolean not null default false
);
create table obra_horas (
  id uuid primary key,
  obra_maquina_id uuid not null references obra_maquinas,
  motorista_id uuid not null references motoristas,
  data date not null,
  inicial numeric(9,1) not null check (inicial >= 0 and inicial < 1000000),
  final numeric(9,1) check (final < 1000000),
  parada_horas numeric(4,1) not null default 0 check (parada_horas between 0 and 24),
  parada_motivo text check (parada_motivo in ('chuva', 'quebra', 'espera', 'outro')),
  obs text check (length(obs) <= 400),
  foto_inicial text, foto_final text,
  criado_em timestamptz not null default now(),
  check (final >= inicial and final - inicial <= 24),
  check (parada_horas = 0 or parada_motivo is not null)
);
create index on obra_horas (obra_maquina_id, data);
create unique index obra_dia_aberto on obra_horas (obra_maquina_id) where final is null;
create table obra_gastos (
  id uuid primary key,
  obra_maquina_id uuid not null references obra_maquinas,
  motorista_id uuid references motoristas,
  tipo text not null check (tipo in ('combustivel', 'mecanica', 'pneus', 'outros')),
  data date not null,
  valor numeric(12,2) not null check (valor >= 0 and valor < 10000000),
  litros numeric(8,2) check (litros > 0 and litros < 10000),
  horimetro numeric(9,1) check (horimetro >= 0 and horimetro < 1000000),
  descricao text check (length(descricao) <= 200),
  comprovante text,
  pago_por text not null default 'empresa' check (pago_por in ('motorista', 'empresa')),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  check (valor > 0 or litros is not null)                       -- diesel do tanque da empresa entra só com os litros
);
create index on obra_gastos (obra_maquina_id, data);

create function privado.minha_obra_maquina(p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.obra_maquinas where id = p_id and motorista_id = privado.meu_motorista())
$$;
create function privado.minha_obra(p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.obra_maquinas where obra_id = p_id and motorista_id = privado.meu_motorista())
$$;
create function privado.minha_maquina(p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.obra_maquinas where maquina_id = p_id and motorista_id = privado.meu_motorista())
$$;
create function privado.obra_rodando(p_item uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.obra_maquinas i join public.obras o on o.id = i.obra_id where i.id = p_item and o.status in ('planejada', 'em_andamento'))
$$;
revoke all on function privado.minha_obra_maquina(uuid), privado.minha_obra(uuid), privado.minha_maquina(uuid), privado.obra_rodando(uuid) from public, anon;
grant execute on function privado.minha_obra_maquina(uuid), privado.minha_obra(uuid), privado.minha_maquina(uuid), privado.obra_rodando(uuid) to authenticated;

do $$ declare t text; begin
  foreach t in array array['maquinas', 'maquina_valores', 'obras', 'obra_maquinas', 'obra_valores', 'obra_horas', 'obra_gastos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
  end loop;
  -- O atendimento lê tudo menos os gastos, e grava só pela função salvar_obra.
  foreach t in array array['maquinas', 'maquina_valores', 'obras', 'obra_maquinas', 'obra_valores', 'obra_horas'] loop
    execute format('create policy atendimento_le on public.%I for select to authenticated using ((select privado.eh_atendimento()))', t);
  end loop;
end $$;
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
create policy operador_le on maquinas for select to authenticated using (privado.minha_maquina(id));
create policy operador_le on obras for select to authenticated using (status <> 'cancelada' and privado.minha_obra(id));
create policy operador_le on obra_maquinas for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create policy operador_le on obra_horas for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create policy operador_le on obra_gastos for select to authenticated using (motorista_id = (select privado.meu_motorista()));
create policy operador_lanca on obra_gastos for insert to authenticated with check (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and data between current_date - 30 and current_date + 1
  and privado.minha_obra_maquina(obra_maquina_id) and privado.obra_rodando(obra_maquina_id)
  and (comprovante is null or comprovante like (select privado.meu_motorista())::text || '/%'));
-- A hora do registro é do servidor: enviada pelo celular, a janela de 24 h nunca fecharia.
create function privado.guarda_gasto_obra() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then
    new.criado_em := now(); new.criado_por := auth.uid();
    if not privado.conta_uso('gasto', 200) then raise exception 'Muitos gastos lançados hoje. Fale com o administrador.'; end if;
  end if;
  return new;
end $$;
create trigger gasto_obra_guarda before insert on obra_gastos for each row execute function privado.guarda_gasto_obra();
create policy operador_apaga_24h on obra_gastos for delete to authenticated using (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and criado_em > now() - interval '24 hours');

-- A obra e as máquinas dela, de uma vez. Máquina que já tem horas ou gastos não sai da obra.
create function public.salvar_obra(p_obra jsonb, p_itens jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o public.obras; a public.obras; x jsonb; i public.obra_maquinas; w public.obra_valores; v_ids uuid[] := '{}'; v_adm boolean := privado.eh_admin();
begin
  if not (v_adm or privado.eh_atendimento()) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p_obra) is distinct from 'object' or jsonb_typeof(p_itens) is distinct from 'array' or length(p_obra::text) + length(p_itens::text) > 20000 then raise exception 'Confira os dados da obra.'; end if;
  o := jsonb_populate_record(null::public.obras, p_obra);
  if o.id is null or o.status is null or o.inicio is null or not isfinite(o.inicio) or not isfinite(coalesce(o.fim_previsto, o.inicio)) then raise exception 'Confira os dados da obra.'; end if;
  select * into a from public.obras where id = o.id for update;
  if not found then
    if o.status <> 'planejada' then raise exception 'Confira os dados da obra.'; end if;
    insert into public.obras (id, cliente_id, nome, local, inicio, fim_previsto, obs) values (o.id, o.cliente_id, btrim(o.nome), btrim(o.local), o.inicio, o.fim_previsto, o.obs);
  else
    if a.status in ('concluida', 'cancelada') and not v_adm then raise exception 'Esta obra já terminou. Peça ao administrador para alterar.'; end if;
    if o.status in ('concluida', 'cancelada') and exists (select 1 from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.obra_id = o.id and h.final is null) then
      raise exception 'Há um dia aberto nesta obra. O operador precisa encerrar o horímetro antes.'; end if;
    if o.status = 'cancelada' and exists (select 1 from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.obra_id = o.id) then raise exception 'Esta obra já tem horas registradas. Conclua em vez de cancelar.'; end if;
    if o.status = 'planejada' and exists (select 1 from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.obra_id = o.id) then o.status := 'em_andamento'; end if;
    update public.obras set cliente_id = o.cliente_id, nome = btrim(o.nome), local = btrim(o.local), status = o.status, inicio = o.inicio, fim_previsto = o.fim_previsto, obs = o.obs,
      encerrada_em = case when o.status = 'concluida' then coalesce(a.encerrada_em, (now() at time zone 'America/Sao_Paulo')::date) end where id = o.id;
  end if;
  for x in select * from jsonb_array_elements(p_itens) loop
    i := jsonb_populate_record(null::public.obra_maquinas, x); w := jsonb_populate_record(null::public.obra_valores, coalesce(x -> 'valores', '{}'));
    if i.id is null or i.maquina_id is null or i.motorista_id is null then raise exception 'Escolha a máquina e o operador.'; end if;
    if not exists (select 1 from public.motoristas where id = i.motorista_id and opera) then raise exception 'Esta pessoa não está cadastrada como operador.'; end if;
    if exists (select 1 from public.obra_maquinas y where y.id = i.id and y.obra_id <> o.id) then raise exception 'Máquina não encontrada' using errcode = '42501'; end if;
    if exists (select 1 from public.obra_maquinas y where y.id = i.id and y.maquina_id <> i.maquina_id and exists (select 1 from public.obra_horas h where h.obra_maquina_id = y.id)) then
      raise exception 'Esta máquina já tem horas nesta obra. Inclua a outra máquina em vez de trocar.'; end if;
    if exists (select 1 from public.obra_maquinas y join public.obra_horas h on h.obra_maquina_id = y.id and h.final is null where y.id = i.id and y.motorista_id <> i.motorista_id) then
      raise exception 'O operador está com o dia aberto. Troque depois que ele encerrar.'; end if;
    v_ids := v_ids || i.id;
    insert into public.obra_maquinas (id, obra_id, maquina_id, motorista_id) values (i.id, o.id, i.maquina_id, i.motorista_id)
      on conflict (id) do update set maquina_id = excluded.maquina_id, motorista_id = excluded.motorista_id;
    insert into public.obra_valores values (i.id, coalesce(w.valor_hora, 0), coalesce(w.minimo_horas, 0), coalesce(w.transporte, 0), coalesce(w.diesel_cliente, false), coalesce(w.cobra_espera, false))
      on conflict (obra_maquina_id) do update set valor_hora = excluded.valor_hora, minimo_horas = excluded.minimo_horas, transporte = excluded.transporte, diesel_cliente = excluded.diesel_cliente, cobra_espera = excluded.cobra_espera;
  end loop;
  if cardinality(v_ids) = 0 then raise exception 'Inclua pelo menos uma máquina.'; end if;
  if exists (select 1 from public.obra_maquinas y where y.obra_id = o.id and y.id <> all (v_ids) and (exists (select 1 from public.obra_horas h where h.obra_maquina_id = y.id) or exists (select 1 from public.obra_gastos g where g.obra_maquina_id = y.id))) then
    raise exception 'Uma das máquinas já tem horas ou gastos nesta obra e não pode sair.'; end if;
  delete from public.obra_maquinas y where y.obra_id = o.id and y.id <> all (v_ids);
end $$;

-- O primeiro dia põe a obra em andamento, e a máquina guarda a última leitura.
create function privado.ev_dia() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.obras o set status = 'em_andamento' from public.obra_maquinas i where i.id = new.obra_maquina_id and o.id = i.obra_id and o.status = 'planejada';
  update public.maquinas m set horimetro = coalesce(new.final, new.inicial) from public.obra_maquinas i where i.id = new.obra_maquina_id and m.id = i.maquina_id and m.horimetro < coalesce(new.final, new.inicial);
  return new;
end $$;
revoke all on function privado.ev_dia(), privado.guarda_gasto_obra() from public, anon, authenticated;
create trigger obra_dia after insert or update on obra_horas for each row execute function privado.ev_dia();

-- O operador lê o horímetro no começo e no fim do dia. Repetir a chamada não duplica: o celular reenvia quando o sinal volta.
create function public.comecar_dia(p_id uuid, p_item uuid, p_data date, p_inicial numeric, p_foto text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := privado.meu_motorista(); v_ult numeric;
begin
  if v_eu is null or not privado.minha_obra_maquina(p_item) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if exists (select 1 from public.obra_horas where id = p_id and motorista_id = v_eu) then return; end if;
  perform 1 from public.obra_maquinas where id = p_item for update;
  if not privado.obra_rodando(p_item) then raise exception 'Esta obra já terminou. Fale com o escritório.'; end if;
  if p_data is null or p_data not between current_date - 30 and current_date + 1 then raise exception 'Confira a data.'; end if;
  if exists (select 1 from public.obra_horas where obra_maquina_id = p_item and final is null) then raise exception 'O dia anterior ainda está aberto. Encerre antes de começar outro.'; end if;
  select max(h.final) into v_ult from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.maquina_id = (select maquina_id from public.obra_maquinas where id = p_item) and h.data <= p_data;
  if p_inicial < v_ult then raise exception 'O horímetro não pode ser menor que o último registro (%).', replace(v_ult::text, '.', ','); end if;
  if not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
  insert into public.obra_horas (id, obra_maquina_id, motorista_id, data, inicial, foto_inicial) values (p_id, p_item, v_eu, p_data, p_inicial, case when p_foto like v_eu::text || '/%' then p_foto end);
end $$;
create function public.encerrar_dia(p_id uuid, p_final numeric, p_parada numeric default 0, p_motivo text default null, p_obs text default null, p_foto text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := privado.meu_motorista(); h public.obra_horas;
begin
  select * into h from public.obra_horas where id = p_id and motorista_id = v_eu for update;
  if not found then raise exception 'Dia não encontrado. Fale com o escritório.'; end if;
  if h.final is not null then return; end if;
  if p_final is null or p_final < h.inicial then raise exception 'O horímetro do fim não pode ser menor que o do começo (%).', replace(h.inicial::text, '.', ','); end if;
  if p_final - h.inicial > 24 then raise exception 'São mais de 24 horas em um dia. Confira o horímetro.'; end if;
  update public.obra_horas set final = p_final, parada_horas = coalesce(p_parada, 0), parada_motivo = case when coalesce(p_parada, 0) > 0 then p_motivo end, obs = nullif(btrim(p_obs), ''),
    foto_final = case when p_foto like v_eu::text || '/%' then p_foto end where id = p_id;
end $$;
revoke all on function public.salvar_obra(jsonb, jsonb), public.comecar_dia(uuid, uuid, date, numeric, text), public.encerrar_dia(uuid, numeric, numeric, text, text, text) from public, anon;
grant execute on function public.salvar_obra(jsonb, jsonb), public.comecar_dia(uuid, uuid, date, numeric, text), public.encerrar_dia(uuid, numeric, numeric, text, text, text) to authenticated;

-- Medição: a cobrança da obra. Congela os dias que entraram e guarda a conta como foi enviada ao cliente.
create table medicoes (
  id uuid primary key,
  obra_id uuid not null references obras,
  numero int not null check (numero > 0),
  ate date not null,
  itens jsonb not null,                                       -- por máquina: horas, valor da hora, transporte e valor
  desconto numeric(12,2) not null default 0 check (desconto >= 0),
  valor numeric(12,2) not null check (valor > 0 and valor < 100000000),
  vencimento date not null,
  forma_pagamento forma_pagamento,
  obs text check (length(obs) <= 400),
  recebido numeric(12,2) not null default 0 check (recebido >= 0 and recebido <= valor),
  recebido_em date,
  criado_em timestamptz not null default now(),
  unique (obra_id, numero),
  check (recebido = 0 or recebido_em is not null)
);
alter table obra_horas add column medicao_id uuid references medicoes on delete set null;
create index on obra_horas (medicao_id);
-- Quanto reservar por hora de uso para manutenção e desgaste. Fica à parte de maquina_valores porque o atendimento lê aquela.
create table maquina_custos (maquina_id uuid primary key references maquinas on delete cascade, reserva_hora numeric(10,2) not null default 0 check (reserva_hora >= 0 and reserva_hora < 100000));

alter table medicoes enable row level security;
alter table maquina_custos enable row level security;
revoke all on medicoes, maquina_custos from anon, authenticated;
grant select, insert, update, delete on maquina_custos to authenticated;
-- Medição só nasce e só some pelas funções abaixo; direto, só o recebimento muda.
grant select, update (recebido, recebido_em) on medicoes to authenticated;
create policy admin_tudo on medicoes for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create policy admin_tudo on maquina_custos for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

-- Dia que já foi cobrado não muda. Ao reabrir, a medição some primeiro e a chave solta os dias.
create function privado.guarda_dia_medido() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.medicao_id is not null and exists (select 1 from public.medicoes where id = old.medicao_id) then
    raise exception 'Este dia já está em uma medição. Reabra a medição para corrigir.'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger dia_medido before update or delete on obra_horas for each row execute function privado.guarda_dia_medido();
create function privado.guarda_obra_medida() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' and exists (select 1 from public.medicoes where obra_id = new.id) then
    raise exception 'Esta obra já tem medição. Reabra a medição antes de cancelar.'; end if;
  return new;
end $$;
create trigger obra_medida before update on obras for each row execute function privado.guarda_obra_medida();
revoke all on function privado.guarda_dia_medido(), privado.guarda_obra_medida() from public, anon, authenticated;

-- O valor é refeito aqui a partir dos itens. p_dias diz exatamente quais dias entram: um registro que chegou depois fica para a próxima.
create function public.fechar_medicao(p_medicao jsonb, p_dias uuid[]) returns void language plpgsql security definer set search_path = '' as $$
declare m public.medicoes; x jsonb; v_soma numeric := 0; v_ord int; v_n int; v_status public.status_viagem; v_dias uuid[];
begin
  if not privado.eh_admin() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p_medicao) is distinct from 'object' or jsonb_typeof(p_medicao -> 'itens') is distinct from 'array' or length(p_medicao::text) > 60000 then raise exception 'Confira os dados da medição.'; end if;
  m := jsonb_populate_record(null::public.medicoes, p_medicao);
  if m.id is null or m.ate is null or m.vencimento is null or not isfinite(m.ate) or not isfinite(m.vencimento) then raise exception 'Confira os dados da medição.'; end if;
  select status into v_status from public.obras where id = m.obra_id for update;
  if not found then raise exception 'Obra não encontrada.'; end if;
  if exists (select 1 from public.medicoes where id = m.id) then return; end if;
  if v_status = 'cancelada' then raise exception 'Esta obra foi cancelada.'; end if;
  select coalesce(max(numero), 0) + 1 into v_ord from public.medicoes where obra_id = m.obra_id;
  if m.numero is distinct from v_ord then raise exception 'Outra medição desta obra acabou de ser feita. Abra a obra de novo.'; end if;
  for x in select * from jsonb_array_elements(m.itens) loop
    if not exists (select 1 from public.obra_maquinas where id = (x ->> 'obra_maquina_id')::uuid and obra_id = m.obra_id)
      or coalesce((x ->> 'horas')::numeric, -1) < 0 or coalesce((x ->> 'valor_hora')::numeric, -1) < 0 or coalesce((x ->> 'transporte')::numeric, -1) < 0 then raise exception 'Confira os dados da medição.'; end if;
    v_soma := v_soma + round((x ->> 'horas')::numeric * (x ->> 'valor_hora')::numeric, 2) + round((x ->> 'transporte')::numeric, 2);
  end loop;
  v_soma := v_soma - coalesce(m.desconto, 0);
  if v_soma <= 0 then raise exception 'A medição precisa ter valor a cobrar.'; end if;
  if abs(v_soma - coalesce(m.valor, 0)) > 0.05 then raise exception 'A conta da medição mudou. Abra a obra de novo.'; end if;
  insert into public.medicoes (id, obra_id, numero, ate, itens, desconto, valor, vencimento, forma_pagamento, obs)
    values (m.id, m.obra_id, v_ord, m.ate, m.itens, coalesce(m.desconto, 0), v_soma, m.vencimento, m.forma_pagamento, nullif(btrim(m.obs), ''));
  select coalesce(array_agg(distinct d), '{}') into v_dias from unnest(p_dias) d;
  update public.obra_horas h set medicao_id = m.id from public.obra_maquinas i
    where h.id = any (v_dias) and i.id = h.obra_maquina_id and i.obra_id = m.obra_id and h.final is not null and h.medicao_id is null;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_dias) then raise exception 'Os dias desta obra mudaram. Abra a obra de novo.'; end if;
end $$;
create function public.reabrir_medicao(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.medicoes;
begin
  if not privado.eh_admin() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select * into m from public.medicoes where id = p_id for update;
  if not found then return; end if;
  if m.recebido > 0 then raise exception 'Esta medição já tem recebimento. Desfaça o recebimento antes.'; end if;
  if exists (select 1 from public.medicoes where obra_id = m.obra_id and numero > m.numero) then raise exception 'Reabra primeiro a medição mais nova desta obra.'; end if;
  delete from public.medicoes where id = p_id;
end $$;
revoke all on function public.fechar_medicao(jsonb, uuid[]), public.reabrir_medicao(uuid) from public, anon;
grant execute on function public.fechar_medicao(jsonb, uuid[]), public.reabrir_medicao(uuid) to authenticated;

-- A ficha de papel no app: dados do cliente, termo de responsabilidade assinado na tela e os dados da empresa nos documentos.
alter table clientes add column documento text check (documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'), add column endereco text check (length(endereco) <= 200);
alter table parametros add column empresa jsonb check (jsonb_typeof(empresa) = 'object' and length(empresa::text) <= 800);
create table obra_assinaturas (
  dia_id uuid primary key references obra_horas on delete cascade,
  nome text not null check (length(nome) between 3 and 120),
  documento text check (documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  traco text not null check (length(traco) between 12 and 16000 and traco ~ '^M[ML0-9 ]+$'),  -- desenho em uma caixa de 600 x 220
  inicial numeric(9,1) not null, final numeric(9,1) not null,   -- o que a pessoa viu ao assinar: se o dia for corrigido, dá para notar
  selfie text not null,                                         -- foto de quem assinou, no bucket comprovantes: prova de que a pessoa estava presente
  termo int not null default 1,                                 -- versão do texto
  assinado_em timestamptz not null default now()
);
alter table obra_assinaturas enable row level security;
revoke all on obra_assinaturas from anon, authenticated;
grant select, delete on obra_assinaturas to authenticated;
create function privado.meu_dia(p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.obra_horas where id = p_id and motorista_id = privado.meu_motorista())
$$;
revoke all on function privado.meu_dia(uuid) from public, anon;
grant execute on function privado.meu_dia(uuid) to authenticated;
create policy admin_tudo on obra_assinaturas for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create policy atendimento_le on obra_assinaturas for select to authenticated using ((select privado.eh_atendimento()));
create policy operador_le on obra_assinaturas for select to authenticated using (privado.meu_dia(dia_id));
-- Repetir não duplica. Assina de novo só se as horas foram corrigidas depois.
create function public.assinar_dia(p_dia uuid, p_nome text, p_documento text, p_traco text, p_inicial numeric, p_final numeric, p_selfie text, p_em timestamptz default now()) returns void language plpgsql security definer set search_path = '' as $$
declare h public.obra_horas; a public.obra_assinaturas;
begin
  select * into h from public.obra_horas where id = p_dia for update;
  if not found or not (privado.eh_admin() or coalesce(h.motorista_id = privado.meu_motorista(), false)) then raise exception 'Dia não encontrado. Fale com o escritório.' using errcode = '42501'; end if;
  if h.final is null then raise exception 'Encerre o dia antes de colher a assinatura.'; end if;
  if p_inicial is distinct from h.inicial or p_final is distinct from h.final then raise exception 'As horas deste dia mudaram. Confira com o cliente e colha a assinatura de novo.'; end if;
  select * into a from public.obra_assinaturas where dia_id = p_dia;
  if found and a.inicial = h.inicial and a.final = h.final then return; end if;
  if p_selfie is null or p_selfie not like h.motorista_id::text || '/selfie-%' or not exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_selfie) then raise exception 'Falta a selfie de quem assinou. Colha a assinatura de novo.'; end if;
  if not privado.eh_admin() and not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
  insert into public.obra_assinaturas (dia_id, nome, documento, traco, inicial, final, selfie, assinado_em)
    values (p_dia, btrim(p_nome), nullif(p_documento, ''), p_traco, h.inicial, h.final, p_selfie, case when p_em between now() - interval '30 days' and now() then p_em else now() end)
    on conflict (dia_id) do update set nome = excluded.nome, documento = excluded.documento, traco = excluded.traco, inicial = excluded.inicial, final = excluded.final, selfie = excluded.selfie, assinado_em = excluded.assinado_em;
end $$;
revoke all on function public.assinar_dia(uuid, text, text, text, numeric, numeric, text, timestamptz) from public, anon;
grant execute on function public.assinar_dia(uuid, text, text, text, numeric, numeric, text, timestamptz) to authenticated;
-- O atendimento não abre comprovantes, só a selfie de uma ficha assinada.
create policy selfie_ler on storage.objects for select to authenticated using (bucket_id = 'comprovantes' and (select privado.eh_atendimento()) and exists (select 1 from public.obra_assinaturas a where a.selfie = name));

-- Máquina incluída só com o nome, à espera dos detalhes. Não entra em obra até alguém completar.
alter table maquinas add column rascunho boolean not null default false;
-- Frete ou obra que a pessoa começou a preencher e não terminou. Cada um vê só os seus.
create table rascunhos (
  id uuid primary key,
  user_id uuid not null default auth.uid(),
  tipo text not null check (tipo in ('frete', 'obra')),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and length(dados::text) <= 30000),
  atualizado_em timestamptz not null default now()
);
create index on rascunhos (user_id);
alter table rascunhos enable row level security;
revoke all on rascunhos from anon, authenticated;
grant select, insert, update, delete on rascunhos to authenticated;
create policy dono on rascunhos for all to authenticated using (user_id = (select auth.uid()) and ((select privado.eh_admin()) or (select privado.eh_atendimento())))
  with check (user_id = (select auth.uid()) and ((select privado.eh_admin()) or (select privado.eh_atendimento())));
create function privado.guarda_rascunho() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.atualizado_em := now();
  if tg_op = 'INSERT' and not exists (select 1 from public.rascunhos where id = new.id) and (select count(*) from public.rascunhos where user_id = new.user_id) >= 50 then raise exception 'São muitos rascunhos. Apague os que não usa.'; end if;
  return new;
end $$;
revoke all on function privado.guarda_rascunho() from public, anon, authenticated;
create trigger rascunho_guarda before insert or update on rascunhos for each row execute function privado.guarda_rascunho();

-- O cliente, com CPF ou CNPJ, é informado antes de o operador sair. Para concluir a obra, todos os dias precisam da assinatura e da selfie dele.
create function privado.guarda_obra_cliente() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_dias int; v_faltam int;
begin
  if new.status = 'cancelada' then return new; end if;
  if (tg_op = 'INSERT' or new.cliente_id is distinct from old.cliente_id or new.status is distinct from old.status)
    and not exists (select 1 from public.clientes where id = new.cliente_id and documento is not null) then raise exception 'Falta o cliente com CPF ou CNPJ nesta obra. Complete o cadastro da obra.'; end if;
  if new.status = 'concluida' and (tg_op = 'INSERT' or old.status <> 'concluida') then
    select count(*), count(*) filter (where a.dia_id is null) into v_dias, v_faltam from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id
      left join public.obra_assinaturas a on a.dia_id = h.id and a.inicial = h.inicial and a.final = h.final where m.obra_id = new.id;
    if v_dias = 0 then raise exception 'Esta obra ainda não tem horas registradas.'; end if;
    if v_faltam > 0 then raise exception 'Para concluir, falta a assinatura com selfie do cliente em % dia(s).', v_faltam; end if;
  end if;
  return new;
end $$;
create trigger obra_cliente before insert or update on obras for each row execute function privado.guarda_obra_cliente();
create function privado.guarda_documento() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.documento is null and old.documento is not null and exists (select 1 from public.obras where cliente_id = new.id and status in ('planejada', 'em_andamento')) then raise exception 'Este cliente tem obra aberta. O CPF ou CNPJ não pode ficar vazio.'; end if;
  return new;
end $$;
create trigger documento_guarda before update on clientes for each row execute function privado.guarda_documento();
revoke all on function privado.guarda_obra_cliente(), privado.guarda_documento() from public, anon, authenticated;

-- O atendimento não edita clientes, mas completa o que falta ao criar a obra. O que já existe não muda.
create function public.completar_cliente(p_id uuid, p_documento text, p_telefone text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.eh_atendimento()) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  update public.clientes set documento = coalesce(documento, nullif(p_documento, '')), telefone = coalesce(telefone, nullif(btrim(p_telefone), '')) where id = p_id;
  if not found then raise exception 'Cliente não encontrado.'; end if;
end $$;
-- O operador vê quem é o cliente das obras dele, sem prazo nem outros clientes.
create function public.clientes_das_minhas_obras() returns table (id uuid, nome text, documento text, telefone text, endereco text) language sql stable security definer set search_path = '' as $$
  select distinct c.id, c.nome, c.documento, c.telefone, c.endereco from public.obras o join public.clientes c on c.id = o.cliente_id
  where privado.meu_motorista() is not null and o.status <> 'cancelada' and privado.minha_obra(o.id)
$$;

-- Uma assinatura vale para todos os dias que a pessoa conferiu na tela. O nome e o documento vêm do cadastro.
drop function public.assinar_dia(uuid, text, text, text, numeric, numeric, text, timestamptz);
create function public.assinar_dias(p_dias jsonb, p_traco text, p_selfie text, p_em timestamptz default now()) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb; h public.obra_horas; c public.clientes; v_obra uuid; v_mot uuid; v_ant uuid; v_ok boolean := false;
begin
  if jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) not between 1 and 100 then raise exception 'Confira os dias.'; end if;
  for x in select * from jsonb_array_elements(p_dias) loop
    select * into h from public.obra_horas where id = (x ->> 'id')::uuid for update;
    if not found or not (privado.eh_admin() or coalesce(h.motorista_id = privado.meu_motorista(), false)) then raise exception 'Dia não encontrado. Fale com o escritório.' using errcode = '42501'; end if;
    select obra_id into v_obra from public.obra_maquinas where id = h.obra_maquina_id;
    if v_ant is null then v_ant := v_obra; v_mot := h.motorista_id; select k.* into c from public.obras o join public.clientes k on k.id = o.cliente_id where o.id = v_obra;
    elsif v_ant <> v_obra or v_mot <> h.motorista_id then raise exception 'Assine uma obra de cada vez.'; end if;
    if h.final is null then raise exception 'Encerre o dia antes de colher a assinatura.'; end if;
    if (x ->> 'inicial')::numeric is distinct from h.inicial or (x ->> 'final')::numeric is distinct from h.final then raise exception 'As horas de um dia mudaram. Confira com o cliente e colha a assinatura de novo.'; end if;
    continue when exists (select 1 from public.obra_assinaturas a where a.dia_id = h.id and a.inicial = h.inicial and a.final = h.final); -- reenvio
    if not v_ok then
      if c.id is null then raise exception 'Falta o cliente nesta obra. Fale com o escritório.'; end if;
      if p_selfie is null or p_selfie not like h.motorista_id::text || '/selfie-%' or not exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_selfie) then raise exception 'Falta a selfie de quem assinou. Colha a assinatura de novo.'; end if;
      if not privado.eh_admin() and not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
      v_ok := true;
    end if;
    insert into public.obra_assinaturas (dia_id, nome, documento, traco, inicial, final, selfie, assinado_em)
      values (h.id, c.nome, c.documento, p_traco, h.inicial, h.final, p_selfie, case when p_em between now() - interval '30 days' and now() then p_em else now() end)
      on conflict (dia_id) do update set nome = excluded.nome, documento = excluded.documento, traco = excluded.traco, inicial = excluded.inicial, final = excluded.final, selfie = excluded.selfie, assinado_em = excluded.assinado_em;
  end loop;
end $$;
alter table obra_assinaturas drop constraint obra_assinaturas_nome_check, add constraint obra_assinaturas_nome_check check (length(nome) between 1 and 120);
revoke all on function public.completar_cliente(uuid, text, text), public.clientes_das_minhas_obras(), public.assinar_dias(jsonb, text, text, timestamptz) from public, anon;
grant execute on function public.completar_cliente(uuid, text, text), public.clientes_das_minhas_obras(), public.assinar_dias(jsonb, text, text, timestamptz) to authenticated;

-- Novos tipos de gasto, tipos de óleo, comissão por frete e o atendimento com tudo que não é financeiro.

-- Gastos -----------------------------------------------------------------------------------------------------------------
-- O valor novo do tipo não pode ser usado na mesma transação em que nasce: comparações com ele são sempre com ::text.
alter type tipo_lancamento add value if not exists 'arla';
alter type tipo_lancamento add value if not exists 'estacionamento';
alter type tipo_lancamento add value if not exists 'alimentacao';
alter type tipo_lancamento add value if not exists 'limpeza';
alter type tipo_lancamento add value if not exists 'descarga';
alter type tipo_lancamento add value if not exists 'triagem';
alter table obra_gastos drop constraint obra_gastos_tipo_check;
alter table obra_gastos add constraint obra_gastos_tipo_check check (tipo in ('combustivel', 'mecanica', 'pneus', 'outros', 'arla', 'estacionamento', 'alimentacao', 'limpeza', 'descarga', 'triagem'));

-- Troca de óleo: qual foi trocado. A mesma nota pode ter mais de um.
alter table lancamentos add column oleos text[], add constraint lancamento_oleos check (oleos is null or (tipo = 'mecanica' and cardinality(oleos) between 1 and 3 and oleos <@ array['motor', 'caixa', 'diferencial']));
alter table obra_gastos add column oleos text[], add constraint obra_gasto_oleos check (oleos is null or (tipo = 'mecanica' and cardinality(oleos) between 1 and 3 and oleos <@ array['motor', 'caixa', 'diferencial']));
-- O plano de cada veículo: {"motor": {"cada": 20000, "ultima": 184000, "em": "2026-12-01"}, ...}. Caminhão conta em km, máquina em horas.
alter table caminhoes add column oleo jsonb not null default '{}', add constraint caminhao_oleo check (jsonb_typeof(oleo) = 'object' and length(oleo::text) < 600);
alter table maquinas add column oleo jsonb not null default '{}', add constraint maquina_oleo check (jsonb_typeof(oleo) = 'object' and length(oleo::text) < 600);

-- Todas as trocas da frota, sem valor. marca: km do caminhão ou horímetro da máquina.
create function privado.lista_trocas() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t order by t ->> 'data', t ->> 'id'), '[]'::jsonb) from (
    select jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'oleos', l.oleos, 'data', l.data, 'marca', l.km) t from public.lancamentos l where l.oleos is not null
    union all select jsonb_build_object('id', g.id, 'maquina_id', i.maquina_id, 'oleos', g.oleos, 'data', g.data, 'marca', g.horimetro) from public.obra_gastos g join public.obra_maquinas i on i.id = g.obra_maquina_id where g.oleos is not null) x
$$;
create function public.trocas_de_oleo() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when privado.eh_admin() or privado.eh_atendimento() then privado.lista_trocas() else '[]'::jsonb end
$$;
revoke all on function privado.lista_trocas() from public, anon, authenticated;
revoke all on function public.trocas_de_oleo() from public, anon;
grant execute on function public.trocas_de_oleo() to authenticated;

drop function public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date);
create function public.corrigir_lancamento(p_id uuid, p_data date, p_valor numeric, p_litros numeric, p_km int, p_tanque_cheio boolean, p_descricao text, p_pago_por text, p_vencimento date, p_oleos text[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.lancamentos; v_km int;
begin
  select * into l from public.lancamentos where id = p_id for update;
  if l.id is null or not (privado.eh_admin() or l.motorista_id = privado.meu_motorista()) then raise exception 'Lançamento não encontrado' using errcode = '42501'; end if;
  if not privado.eh_admin() then
    if l.criado_por is distinct from auth.uid() or l.criado_em < now() - interval '24 hours' then raise exception 'Só dá para corrigir nas primeiras 24 horas. Fale com o administrador.'; end if;
    if exists (select 1 from public.acertos where viagem_id = l.viagem_id) then raise exception 'O acerto desta viagem já foi fechado. Fale com o administrador.'; end if;
  end if;
  update public.lancamentos set data = p_data, valor = p_valor, litros = p_litros, km = p_km, tanque_cheio = coalesce(p_tanque_cheio, false), descricao = p_descricao, oleos = case when l.tipo = 'mecanica' and p_oleos is not null then nullif(p_oleos, '{}') else oleos end,
    pago_por = p_pago_por, vencimento = p_vencimento, pago_em = case when p_pago_por = 'empresa' and p_vencimento is not null then pago_em end, conferido = privado.eh_admin() and conferido where id = p_id;
  -- Se o km errado tinha virado o km do caminhão, volta para o maior km que continua registrado.
  if p_km is distinct from l.km then
    select greatest((select max(x.km) from public.lancamentos x where x.caminhao_id = l.caminhao_id and x.km - c.km_atual < 10000), (select max(greatest(v.km_inicial, v.km_final)) from public.viagens v where v.caminhao_id = l.caminhao_id)) into v_km from public.caminhoes c where c.id = l.caminhao_id;
    update public.caminhoes set km_atual = v_km where id = l.caminhao_id and v_km is not null and (km_atual = l.km or (v_km > km_atual and v_km - km_atual < 10000));
  end if;
end $$;
revoke all on function public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date, text[]) from public, anon;
grant execute on function public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date, text[]) to authenticated;

-- Comissão -----------------------------------------------------------------------------------------------------------------
-- Combinada em cada frete. Nula: vale a do cadastro do motorista. viagem_fretes é só do administrador, e nenhuma função a devolve a outro perfil.
alter table viagem_fretes add column comissao_pct numeric(5,2) check (comissao_pct between 0 and 50);
-- O motorista recebe só o resultado. Com as parcelas da conta, a comissão sairia por diferença.
create or replace function public.meus_acertos() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('viagem_id', a.viagem_id, 'motorista_id', a.motorista_id, 'saldo', a.saldo, 'fechado_em', a.fechado_em, 'pago_em', a.pago_em, 'forma_pagamento', a.forma_pagamento,
    'respondido_em', a.respondido_em, 'concorda', a.concorda, 'motivo', a.motivo) order by a.fechado_em desc), '[]'::jsonb)
  from public.acertos a where a.motorista_id = privado.meu_motorista()
$$;

-- Atendimento ----------------------------------------------------------------------------------------------------------------
-- Cadastros que não têm dinheiro: lê, inclui e altera. Apagar continua só do administrador.
do $$ declare t text; begin
  foreach t in array array['documentos', 'prestadores', 'servicos', 'postos'] loop
    execute format('create policy atendimento_le on public.%I for select to authenticated using ((select privado.eh_atendimento()))', t);
  end loop;
  foreach t in array array['caminhoes', 'motoristas', 'maquinas', 'maquina_valores', 'documentos', 'prestadores', 'servicos', 'postos', 'obra_horas'] loop
    execute format('create policy atendimento_cria on public.%I for insert to authenticated with check ((select privado.eh_atendimento()))', t);
    execute format('create policy atendimento_altera on public.%I for update to authenticated using ((select privado.eh_atendimento())) with check ((select privado.eh_atendimento()))', t);
  end loop;
end $$;
-- Vencimento apagado no cadastro do caminhão e dia de obra lançado errado. Dia já medido o gatilho segura.
create policy atendimento_apaga on documentos for delete to authenticated using ((select privado.eh_atendimento()));
create policy atendimento_apaga on obra_horas for delete to authenticated using ((select privado.eh_atendimento()));
create policy atendimento_altera on clientes for update to authenticated using ((select privado.eh_atendimento())) with check ((select privado.eh_atendimento()));
-- RLS não compara com o valor antigo: o prazo de pagamento continua do administrador.
create function privado.guarda_prazo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.prazo_dias is distinct from old.prazo_dias and privado.eh_atendimento() then raise exception 'O prazo de pagamento é definido pelo administrador.' using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function privado.guarda_prazo() from public, anon, authenticated;
create trigger prazo_guarda before update on clientes for each row execute function privado.guarda_prazo();

create or replace function public.postos_da_frota() returns jsonb language sql stable security definer set search_path = '' as $$
  select privado.lista_postos() where privado.eh_admin() or privado.eh_atendimento() or privado.meu_motorista() is not null
$$;
create or replace function public.historico_oficina() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em), '[]'::jsonb)
  from public.lancamentos l
  where l.prestador_id is not null and l.servico_id is not null and (privado.eh_admin() or privado.eh_atendimento() or privado.meu_motorista() is not null)
$$;
create or replace function public.atribuir_caminhao(p_caminhao uuid, p_motorista uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.eh_atendimento()) then raise exception 'Apenas o escritório' using errcode = '42501'; end if;
  if exists (select 1 from public.atribuicoes where caminhao_id = p_caminhao and motorista_id = p_motorista and fim is null) then return; end if;
  update public.atribuicoes set fim = greatest(inicio, current_date) where fim is null and caminhao_id = p_caminhao;
  if p_motorista is not null then insert into public.atribuicoes (caminhao_id, motorista_id) values (p_caminhao, p_motorista); end if;
end $$;

-- Quem já entra no app, só os motoristas. O acesso do escritório é assunto do administrador.
create function public.acessos_dos_motoristas() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('email', a.email, 'papel', a.papel, 'motorista_id', a.motorista_id, 'ativo', a.ativo)), '[]'::jsonb)
  from public.acessos a where a.papel::text = 'motorista' and privado.eh_atendimento()
$$;
-- O atendimento libera o primeiro acesso e bloqueia ou libera de novo. Trocar o e-mail passaria a conta da pessoa, com os acertos dela, para outra: só o administrador.
create function public.acesso_do_motorista(p_motorista uuid, p_email text, p_ativo boolean) returns void language plpgsql security definer set search_path = '' as $$
declare a public.acessos; v_email text := lower(btrim(p_email));
begin
  if not privado.eh_atendimento() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select * into a from public.acessos where motorista_id = p_motorista for update;
  if found then
    if v_email is distinct from a.email then raise exception 'Só o administrador troca o e-mail de quem já tem acesso.' using errcode = '42501'; end if;
    update public.acessos set ativo = coalesce(p_ativo, false) where email = a.email;
  elsif coalesce(v_email, '') <> '' then
    if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'E-mail inválido.'; end if;
    if exists (select 1 from public.acessos where email = v_email) then raise exception 'Esse e-mail já está em uso por outro cadastro.'; end if;
    insert into public.acessos (email, papel, motorista_id, ativo) values (v_email, 'motorista', p_motorista, coalesce(p_ativo, true));
    perform privado.anota('acesso_novo', p_motorista, p_motorista);
  end if;
end $$;
-- Para lembrar o motorista de lançar: quantos gastos e o dia do último, por viagem aberta ou recém-concluída. Sem valores.
create function public.atendimento_gastos() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('viagem_id', v.id, 'n', coalesce(x.n, 0), 'ultimo', x.ultimo)), '[]'::jsonb)
  from public.viagens v left join lateral (select count(*) n, max(l.data) ultimo from public.lancamentos l where l.viagem_id = v.id) x on true
  where privado.eh_atendimento() and (v.status = 'em_andamento' or (v.status = 'concluida' and v.data_chegada > current_date - 10))
$$;
revoke all on function public.acessos_dos_motoristas(), public.acesso_do_motorista(uuid, text, boolean), public.atendimento_gastos() from public, anon;
grant execute on function public.acessos_dos_motoristas(), public.acesso_do_motorista(uuid, text, boolean), public.atendimento_gastos() to authenticated;

-- Viagem: agora também troca motorista e cancela com a viagem rodando, e corrige a que terminou, até o acerto ser fechado.
create or replace function public.atendimento_salvar_viagem(p_viagem jsonb, p_fretes jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v public.viagens; a public.viagens; f public.viagem_fretes; o public.viagem_fretes; v_ids uuid[] := '{}';
begin
  if not privado.eh_atendimento() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p_viagem) is distinct from 'object' or jsonb_typeof(p_fretes) is distinct from 'array' or length(p_viagem::text) + length(p_fretes::text) > 20000 then raise exception 'Confira os dados da viagem.'; end if;
  v := jsonb_populate_record(null::public.viagens, p_viagem);
  -- NaN é maior que qualquer número: o teto também o barra
  if v.id is null or not coalesce(v.pedagio_previsto, 0) < 1000000 then raise exception 'Confira os dados da viagem.'; end if;
  select * into a from public.viagens where id = v.id for update;
  if not found then
    insert into public.viagens (id, caminhao_id, motorista_id, origem, destino, carga, data_saida, dias_previstos, km_previsto, km_vazio, pedagio_previsto)
      values (v.id, v.caminhao_id, v.motorista_id, v.origem, v.destino, v.carga, v.data_saida, v.dias_previstos, v.km_previsto, v.km_vazio, v.pedagio_previsto);
  else
    if a.status = 'cancelada' then raise exception 'Esta viagem foi cancelada. Crie outra.'; end if;
    if privado.acerto_fechado(a.id) then raise exception 'O acerto desta viagem já foi fechado. Peça ao administrador para alterar.'; end if;
    if a.status = 'concluida' and v.status = 'cancelada' then raise exception 'Esta viagem já terminou e não pode ser cancelada.'; end if;
    -- Formulário aberto antes de o motorista sair: trocar ou cancelar agora seria sem saber que ele já está na estrada.
    if a.status <> 'planejada' and v.km_inicial is null and (v.status = 'cancelada' or (v.caminhao_id, v.motorista_id) is distinct from (a.caminhao_id, a.motorista_id)) then
      raise exception 'O motorista já iniciou esta viagem. Abra de novo e confira antes de trocar ou cancelar.'; end if;
    -- Km do painel e situação são do motorista. Com a viagem rodando, a data que vale é a que ele registrou.
    update public.viagens set caminhao_id = v.caminhao_id, motorista_id = v.motorista_id, origem = v.origem, destino = v.destino, carga = v.carga,
      status = case when v.status = 'cancelada' then 'cancelada' else a.status end, data_saida = case when a.status = 'planejada' or (a.status = 'concluida' and v.status = 'concluida') then v.data_saida else a.data_saida end,
      dias_previstos = v.dias_previstos, km_previsto = v.km_previsto, km_vazio = v.km_vazio, pedagio_previsto = v.pedagio_previsto where id = v.id;
  end if;
  for f in select * from jsonb_populate_recordset(null::public.viagem_fretes, p_fretes) loop
    if f.id is null or not (coalesce(f.valor, 0) <= 100000000 and coalesce(f.vale_pedagio, 0) <= 1000000 and coalesce(f.peso_t, 0) < 100 and coalesce(f.valor_t, 0) <= 1000000 and isfinite(coalesce(f.vencimento, current_date))) then raise exception 'Confira os valores do frete.'; end if;
    v_ids := v_ids || f.id;
    select * into o from public.viagem_fretes where id = f.id for update;
    if not found then
      insert into public.viagem_fretes (id, viagem_id, trecho, peso_t, valor_t, valor, vale_pedagio, forma_pagamento, recebido_por, ordem, cliente_id, vencimento)
        values (f.id, v.id, f.trecho, f.peso_t, f.valor_t, f.valor, coalesce(f.vale_pedagio, 0), f.forma_pagamento, coalesce(f.recebido_por, 'empresa'), coalesce(f.ordem, 0), f.cliente_id, f.vencimento);
    else
      if o.viagem_id <> v.id then raise exception 'Frete não encontrado' using errcode = '42501'; end if;
      if o.recebido > 0 and (f.valor, f.recebido_por, f.cliente_id) is distinct from (o.valor, o.recebido_por, o.cliente_id) then raise exception 'Este frete já tem pagamento registrado. Peça ao administrador para alterar.'; end if;
      update public.viagem_fretes set trecho = f.trecho, peso_t = f.peso_t, valor_t = f.valor_t, valor = f.valor, vale_pedagio = coalesce(f.vale_pedagio, 0), forma_pagamento = f.forma_pagamento,
        recebido_por = coalesce(f.recebido_por, 'empresa'), ordem = coalesce(f.ordem, 0), cliente_id = f.cliente_id, vencimento = f.vencimento where id = f.id;
    end if;
  end loop;
  if exists (select 1 from public.viagem_fretes x where x.viagem_id = v.id and x.id <> all (v_ids) and x.recebido > 0) then raise exception 'Este frete já tem pagamento registrado. Peça ao administrador para alterar.'; end if;
  delete from public.viagem_fretes x where x.viagem_id = v.id and x.id <> all (v_ids);
end $$;

-- Obra: o atendimento também corrige a que já terminou.
create or replace function public.salvar_obra(p_obra jsonb, p_itens jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o public.obras; a public.obras; x jsonb; i public.obra_maquinas; w public.obra_valores; v_ids uuid[] := '{}';
begin
  if not (privado.eh_admin() or privado.eh_atendimento()) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if jsonb_typeof(p_obra) is distinct from 'object' or jsonb_typeof(p_itens) is distinct from 'array' or length(p_obra::text) + length(p_itens::text) > 20000 then raise exception 'Confira os dados da obra.'; end if;
  o := jsonb_populate_record(null::public.obras, p_obra);
  if o.id is null or o.status is null or o.inicio is null or not isfinite(o.inicio) or not isfinite(coalesce(o.fim_previsto, o.inicio)) then raise exception 'Confira os dados da obra.'; end if;
  select * into a from public.obras where id = o.id for update;
  if not found then
    if o.status <> 'planejada' then raise exception 'Confira os dados da obra.'; end if;
    insert into public.obras (id, cliente_id, nome, local, inicio, fim_previsto, obs) values (o.id, o.cliente_id, btrim(o.nome), btrim(o.local), o.inicio, o.fim_previsto, o.obs);
  else
    if o.status in ('concluida', 'cancelada') and exists (select 1 from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.obra_id = o.id and h.final is null) then
      raise exception 'Há um dia aberto nesta obra. O operador precisa encerrar o horímetro antes.'; end if;
    if o.status = 'cancelada' and exists (select 1 from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.obra_id = o.id) then raise exception 'Esta obra já tem horas registradas. Conclua em vez de cancelar.'; end if;
    if o.status = 'planejada' and exists (select 1 from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.obra_id = o.id) then o.status := 'em_andamento'; end if;
    update public.obras set cliente_id = o.cliente_id, nome = btrim(o.nome), local = btrim(o.local), status = o.status, inicio = o.inicio, fim_previsto = o.fim_previsto, obs = o.obs,
      encerrada_em = case when o.status = 'concluida' then coalesce(a.encerrada_em, (now() at time zone 'America/Sao_Paulo')::date) end where id = o.id;
  end if;
  for x in select * from jsonb_array_elements(p_itens) loop
    i := jsonb_populate_record(null::public.obra_maquinas, x); w := jsonb_populate_record(null::public.obra_valores, coalesce(x -> 'valores', '{}'));
    if i.id is null or i.maquina_id is null or i.motorista_id is null then raise exception 'Escolha a máquina e o operador.'; end if;
    if not exists (select 1 from public.motoristas where id = i.motorista_id and opera) then raise exception 'Esta pessoa não está cadastrada como operador.'; end if;
    if exists (select 1 from public.obra_maquinas y where y.id = i.id and y.obra_id <> o.id) then raise exception 'Máquina não encontrada' using errcode = '42501'; end if;
    if exists (select 1 from public.obra_maquinas y where y.id = i.id and y.maquina_id <> i.maquina_id and exists (select 1 from public.obra_horas h where h.obra_maquina_id = y.id)) then
      raise exception 'Esta máquina já tem horas nesta obra. Inclua a outra máquina em vez de trocar.'; end if;
    if exists (select 1 from public.obra_maquinas y join public.obra_horas h on h.obra_maquina_id = y.id and h.final is null where y.id = i.id and y.motorista_id <> i.motorista_id) then
      raise exception 'O operador está com o dia aberto. Troque depois que ele encerrar.'; end if;
    v_ids := v_ids || i.id;
    insert into public.obra_maquinas (id, obra_id, maquina_id, motorista_id) values (i.id, o.id, i.maquina_id, i.motorista_id)
      on conflict (id) do update set maquina_id = excluded.maquina_id, motorista_id = excluded.motorista_id;
    insert into public.obra_valores values (i.id, coalesce(w.valor_hora, 0), coalesce(w.minimo_horas, 0), coalesce(w.transporte, 0), coalesce(w.diesel_cliente, false), coalesce(w.cobra_espera, false))
      on conflict (obra_maquina_id) do update set valor_hora = excluded.valor_hora, minimo_horas = excluded.minimo_horas, transporte = excluded.transporte, diesel_cliente = excluded.diesel_cliente, cobra_espera = excluded.cobra_espera;
  end loop;
  if cardinality(v_ids) = 0 then raise exception 'Inclua pelo menos uma máquina.'; end if;
  if exists (select 1 from public.obra_maquinas y where y.obra_id = o.id and y.id <> all (v_ids) and (exists (select 1 from public.obra_horas h where h.obra_maquina_id = y.id) or exists (select 1 from public.obra_gastos g where g.obra_maquina_id = y.id))) then
    raise exception 'Uma das máquinas já tem horas ou gastos nesta obra e não pode sair.'; end if;
  delete from public.obra_maquinas y where y.obra_id = o.id and y.id <> all (v_ids);
end $$;

-- Colher a assinatura do cliente pelo escritório.
create or replace function public.assinar_dias(p_dias jsonb, p_traco text, p_selfie text, p_em timestamptz default now()) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb; h public.obra_horas; c public.clientes; v_obra uuid; v_mot uuid; v_ant uuid; v_ok boolean := false;
begin
  if jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) not between 1 and 100 then raise exception 'Confira os dias.'; end if;
  for x in select * from jsonb_array_elements(p_dias) loop
    select * into h from public.obra_horas where id = (x ->> 'id')::uuid for update;
    if not found or not (privado.eh_admin() or privado.eh_atendimento() or coalesce(h.motorista_id = privado.meu_motorista(), false)) then raise exception 'Dia não encontrado. Fale com o escritório.' using errcode = '42501'; end if;
    select obra_id into v_obra from public.obra_maquinas where id = h.obra_maquina_id;
    if v_ant is null then v_ant := v_obra; v_mot := h.motorista_id; select k.* into c from public.obras o join public.clientes k on k.id = o.cliente_id where o.id = v_obra;
    elsif v_ant <> v_obra or v_mot <> h.motorista_id then raise exception 'Assine uma obra de cada vez.'; end if;
    if h.final is null then raise exception 'Encerre o dia antes de colher a assinatura.'; end if;
    if (x ->> 'inicial')::numeric is distinct from h.inicial or (x ->> 'final')::numeric is distinct from h.final then raise exception 'As horas de um dia mudaram. Confira com o cliente e colha a assinatura de novo.'; end if;
    continue when exists (select 1 from public.obra_assinaturas a where a.dia_id = h.id and a.inicial = h.inicial and a.final = h.final); -- reenvio
    if not v_ok then
      if c.id is null then raise exception 'Falta o cliente nesta obra. Fale com o escritório.'; end if;
      if p_selfie is null or p_selfie not like h.motorista_id::text || '/selfie-%' or not exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_selfie) then raise exception 'Falta a selfie de quem assinou. Colha a assinatura de novo.'; end if;
      if not privado.eh_admin() and not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
      v_ok := true;
    end if;
    insert into public.obra_assinaturas (dia_id, nome, documento, traco, inicial, final, selfie, assinado_em)
      values (h.id, c.nome, c.documento, p_traco, h.inicial, h.final, p_selfie, case when p_em between now() - interval '30 days' and now() then p_em else now() end)
      on conflict (dia_id) do update set nome = excluded.nome, documento = excluded.documento, traco = excluded.traco, inicial = excluded.inicial, final = excluded.final, selfie = excluded.selfie, assinado_em = excluded.assinado_em;
  end loop;
end $$;
create policy atendimento_selfie on storage.objects for insert to authenticated with check (bucket_id = 'comprovantes' and (select privado.eh_atendimento()) and split_part(name, '/', 2) like 'selfie-%');
create policy atendimento_horimetro on storage.objects for select to authenticated using (bucket_id = 'comprovantes' and (select privado.eh_atendimento()) and exists (select 1 from public.obra_horas h where name in (h.foto_inicial, h.foto_final)));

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

-- Auditoria: tudo que muda no sistema, quem mudou e quando. Só acrescenta: ninguém altera nem apaga, nem o administrador.
-- Três camadas: sem permissão para nenhum perfil do app (nem para a chave de serviço); gatilhos que recusam alterar, apagar e esvaziar;
-- e uma corrente de selos, em que cada registro leva o resumo do anterior. Quem mexer por fora, com a senha do banco, quebra a corrente,
-- e o aparelho de cada administrador guarda o último selo que viu (ver src/dominio/auditoria.ts).
create schema auditoria;
revoke all on schema auditoria from public, anon, authenticated;

create table auditoria.registro (
  id bigint generated always as identity primary key,
  em timestamptz not null default clock_timestamp(),
  quem uuid,                         -- auth.users
  papel text,
  origem text not null,              -- app, servidor ou o usuário do banco
  tabela text not null,
  operacao text not null check (operacao in ('incluiu', 'alterou', 'apagou', 'entrou')),
  chave text,
  antes jsonb,                       -- na alteração, só os campos que mudaram
  depois jsonb
);
create index on auditoria.registro (tabela, id desc);
create index on auditoria.registro (quem, id desc);
create index on auditoria.registro (chave);
create table auditoria.elo (n bigint primary key, registro_id bigint not null unique, hash text not null);
alter table auditoria.registro enable row level security;
alter table auditoria.elo enable row level security;
revoke all on all tables in schema auditoria from public, anon, authenticated;
revoke all on all sequences in schema auditoria from public, anon, authenticated;

create function auditoria.imutavel() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'O registro de auditoria não pode ser alterado nem apagado.' using errcode = '42501'; end $$;
create trigger imutavel before update or delete on auditoria.registro for each row execute function auditoria.imutavel();
create trigger imutavel before update or delete on auditoria.elo for each row execute function auditoria.imutavel();
create trigger sem_esvaziar before truncate on auditoria.registro for each statement execute function auditoria.imutavel();
create trigger sem_esvaziar before truncate on auditoria.elo for each statement execute function auditoria.imutavel();
alter table auditoria.registro enable always trigger imutavel, enable always trigger sem_esvaziar;
alter table auditoria.elo enable always trigger imutavel, enable always trigger sem_esvaziar;

-- O fuso fixo garante o mesmo texto, e o mesmo selo, em qualquer conexão.
create function auditoria.selo(p_anterior text, r auditoria.registro) returns text language sql stable set search_path = '' set timezone = 'UTC' as $$
  select encode(sha256(convert_to(p_anterior || '|' || to_jsonb(r)::text, 'UTF8')), 'hex')
$$;
-- No fim da transação, um registro de cada vez: a corrente segue a ordem em que as mudanças passaram a valer.
create function auditoria.encadeia() returns trigger language plpgsql security definer set search_path = '' as $$
declare u auditoria.elo; r auditoria.registro;
begin
  perform pg_advisory_xact_lock(7300421);
  select * into u from auditoria.elo order by n desc limit 1;
  select * into r from auditoria.registro where id = new.id;
  insert into auditoria.elo values (coalesce(u.n, 0) + 1, new.id, auditoria.selo(coalesce(u.hash, ''), r));
  return null;
end $$;
create constraint trigger encadeia after insert on auditoria.registro deferrable initially deferred for each row execute function auditoria.encadeia();
alter table auditoria.registro enable always trigger encadeia;

-- Dados pessoais não ficam em texto claro no registro, e desenhos longos viram um resumo que ainda prova se mudaram.
create function auditoria.limpa(p_tabela text, p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, case
    when v = 'null'::jsonb then v
    when k in ('documento', 'telefone') then to_jsonb('•••' || right(v #>> '{}', 3))
    when k = 'email' then to_jsonb(left(v #>> '{}', 2) || '•••@' || split_part(v #>> '{}', '@', 2))
    when k = 'endereco' then to_jsonb('•••'::text)
    when k = 'nome' and p_tabela in ('motoristas', 'clientes', 'obra_assinaturas') then to_jsonb(split_part(v #>> '{}', ' ', 1) || case when strpos(v #>> '{}', ' ') > 0 then ' ' || left(split_part(v #>> '{}', ' ', 2), 1) || '.' else '' end)
    when length(v::text) > 1500 then jsonb_build_object('resumo', encode(sha256(convert_to(v::text, 'UTF8')), 'hex'), 'tamanho', length(v::text))
    else v end), '{}'::jsonb) from jsonb_each(p) x(k, v)
$$;
-- Argumentos: as colunas da chave da tabela. Se o registro falhar, a mudança também não vale.
create function auditoria.anota() returns trigger language plpgsql security definer set search_path = '' as $$
declare a jsonb; d jsonb; x jsonb; v_chave text := ''; v_quem uuid := auth.uid(); v_papel text;
begin
  if tg_op <> 'INSERT' then a := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then d := to_jsonb(new); end if;
  x := coalesce(d, a);
  for i in 0 .. tg_nargs - 1 loop v_chave := v_chave || case when i > 0 then ',' else '' end || coalesce(case when tg_argv[i] = 'email' then auditoria.limpa(tg_table_name, jsonb_build_object('email', x -> 'email')) ->> 'email' else x ->> tg_argv[i] end, ''); end loop;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, v) into a from jsonb_each(to_jsonb(old)) o(k, v) where d -> k is distinct from v;
    if a is null then return null; end if;
    select jsonb_object_agg(k, d -> k) into d from jsonb_object_keys(a) k;
  end if;
  if tg_table_name = 'rascunhos' then a := a - 'dados'; d := d - 'dados'; end if;
  select papel::text into v_papel from public.acessos where user_id = v_quem;
  insert into auditoria.registro (quem, papel, origem, tabela, operacao, chave, antes, depois)
    values (v_quem, v_papel, case when v_quem is not null then 'app' else coalesce(nullif(current_setting('role', true), 'none'), session_user::text) end, tg_table_name,
      case tg_op when 'INSERT' then 'incluiu' when 'UPDATE' then 'alterou' else 'apagou' end, v_chave, auditoria.limpa(tg_table_name, a), auditoria.limpa(tg_table_name, d));
  return null;
end $$;

-- Em todas as tabelas do app. Ficam de fora só as que não são ação de ninguém: a fila de avisos e os endereços dos celulares.
create function auditoria.fora() returns text[] language sql immutable set search_path = '' as $$ select array['avisos', 'avisos_config', 'aparelhos', 'eventos'] $$;
do $$ declare t record; begin
  for t in select c.oid, c.relname, (select string_agg(quote_literal(a.attname), ', ' order by k.o) from pg_index i, unnest(i.indkey) with ordinality k(n, o), pg_attribute a where i.indrelid = c.oid and i.indisprimary and a.attrelid = c.oid and a.attnum = k.n) pk
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (auditoria.fora()) loop
    execute format('create trigger zz_auditoria after insert or update or delete on public.%I for each row execute function auditoria.anota(%s)', t.relname, t.pk);
    execute format('alter table public.%I enable always trigger zz_auditoria', t.relname);
  end loop;
end $$;

-- Primeira abertura do app no dia, por pessoa.
create or replace function public.meu_acesso() returns table (papel papel_usuario, motorista_id uuid) language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := privado.meu_id();
begin
  update public.acessos a set user_id = u.id from auth.users u
   where u.id = v_eu and u.email_confirmed_at is not null
     and a.email = lower(u.email) and a.user_id is null;
  insert into auditoria.registro (quem, papel, origem, tabela, operacao) select v_eu, c.papel::text, 'app', 'acessos', 'entrou' from privado.meu_cadastro() c
    where not exists (select 1 from auditoria.registro r where r.quem = v_eu and r.operacao = 'entrou' and (r.em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date);
  return query select c.papel, c.motorista_id from privado.meu_cadastro() c;
end $$;

-- Leitura, só do administrador, do mais novo para o mais antigo. p_antes: continua de onde parou.
create function public.auditoria_ler(p_antes bigint default null, p_quem uuid default null, p_tabela text default null, p_de date default null, p_ate date default null, p_chave text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
    select r.id, r.em, r.quem, r.papel, r.origem, r.tabela, r.operacao, r.chave, r.antes, r.depois, e.n,
      coalesce(m.nome, u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', a.email, u.email) nome
    from auditoria.registro r left join auditoria.elo e on e.registro_id = r.id left join public.acessos a on a.user_id = r.quem left join public.motoristas m on m.id = a.motorista_id left join auth.users u on u.id = r.quem
    where (p_antes is null or r.id < p_antes) and (p_quem is null or r.quem = p_quem) and (p_tabela is null or r.tabela = p_tabela) and (p_chave is null or r.chave = p_chave)
      and (p_de is null or r.em >= p_de::timestamp at time zone 'America/Sao_Paulo') and (p_ate is null or r.em < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
    order by r.id desc limit 60) x), '[]'::jsonb);
end $$;
-- Refaz a conta dos selos, em partes. quebra: o primeiro registro que não confere. soltos: registros sem selo. desligadas: tabelas sem vigia.
create function public.auditoria_conferir(p_de bigint default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ant text := ''; v_n bigint := p_de; x record; v_quebra bigint; v_total bigint;
begin
  if not privado.eh_admin() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if p_de > 0 then select hash into v_ant from auditoria.elo where n = p_de; if not found then return jsonb_build_object('quebra', p_de, 'ate', p_de, 'total', 0); end if; end if;
  for x in select e.n, e.hash, r from auditoria.elo e left join auditoria.registro r on r.id = e.registro_id where e.n > p_de order by e.n limit 5000 loop
    if x.n <> v_n + 1 or (x.r).id is null or x.hash <> auditoria.selo(v_ant, x.r) then v_quebra := v_n + 1; exit; end if;
    v_ant := x.hash; v_n := x.n;
  end loop;
  select coalesce(max(n), 0) into v_total from auditoria.elo;
  return jsonb_build_object('ate', v_n, 'selo', v_ant, 'total', v_total, 'quebra', v_quebra,
    'soltos', (select count(*) from auditoria.registro r where not exists (select 1 from auditoria.elo e where e.registro_id = r.id)),
    'desligadas', coalesce((select jsonb_agg(c.relname) from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (auditoria.fora())
      and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = c.oid and t.tgname = 'zz_auditoria' and t.tgenabled = 'A')), '[]'::jsonb));
end $$;
-- O selo em uma posição: o aparelho compara com o que guardou da última vez.
create function public.auditoria_selo(p_n bigint default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('n', e.n, 'selo', e.hash) from auditoria.elo e where privado.eh_admin() and (p_n is null or e.n = p_n) order by e.n desc limit 1
$$;
revoke all on all functions in schema auditoria from public, anon, authenticated;
revoke all on function public.auditoria_ler(bigint, uuid, text, date, date, text), public.auditoria_conferir(bigint), public.auditoria_selo(bigint) from public, anon;
grant execute on function public.auditoria_ler(bigint, uuid, text, date, date, text), public.auditoria_conferir(bigint), public.auditoria_selo(bigint) to authenticated;

-- O ponto de partida: quantas linhas cada tabela tinha quando a auditoria começou.
do $$ declare t text; n bigint; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (auditoria.fora()) order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    insert into auditoria.registro (origem, tabela, operacao, depois) values ('instalação', t, 'incluiu', jsonb_build_object('linhas', n));
  end loop;
end $$;

-- Faixas plausíveis. O app pergunta antes de gravar o que é estranho (src/dominio/plausivel.ts). Aqui fica o teto
-- que só o administrador passa, para quem chama a API sem as telas ou ainda está com o app antigo.
-- O km de um gasto não é recusado: o registro vale mais que o km, e o hodômetro já ignora o salto absurdo.
-- As funções são as mesmas de antes, só com as conferências novas; as permissões continuam como estavam.
create or replace function public.iniciar_viagem(p_id uuid, p_km int, p_data date default current_date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_km int;
begin
  if not (privado.eh_admin() or privado.viagem_minha(p_id, null)) then raise exception 'Viagem não encontrada' using errcode = '42501'; end if;
  if p_km is null then raise exception 'Informe o km do painel.'; end if;
  if p_data is null or (not privado.eh_admin() and p_data not between current_date - 60 and current_date + 1) then raise exception 'Confira a data da viagem.'; end if;
  -- Só enquanto a viagem está por iniciar: o reenvio da fila offline não pode esbarrar no km que já andou.
  if not privado.eh_admin() then
    select c.km_atual into v_km from public.viagens v join public.caminhoes c on c.id = v.caminhao_id where v.id = p_id and v.status = 'planejada';
    if v_km > 0 and (p_km < v_km - 3000 or p_km > v_km + 30000) then raise exception 'Confira o km do painel. O último registro do caminhão foi %. Se ele estiver errado, fale com o escritório.', v_km; end if;
  end if;
  update public.viagens set status = 'em_andamento', km_inicial = p_km, data_saida = p_data where id = p_id and status = 'planejada';
end $$;

create or replace function privado.guarda_lancamento() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_conta boolean := true;
begin
  if auth.uid() is null or privado.eh_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.criado_em := now();
    if not privado.conta_uso('gasto', 200) then raise exception 'Muitos gastos lançados hoje. Fale com o administrador.'; end if;
  -- Só a correção feita pelo próprio motorista; atualizações internas (ex.: posto apagado pelo administrador) não passam por aqui.
  elsif old.pago_em is not null or old.conferido then raise exception 'Este gasto já foi pago ou conferido. Fale com o administrador.'; end if;
  -- Na correção, só confere o que mudou: um gasto antigo não esbarra nas regras novas ao trocar a descrição.
  if tg_op = 'UPDATE' then
    v_conta := (new.tipo, new.valor, new.litros) is distinct from (old.tipo, old.valor, old.litros);
  end if;
  if v_conta and new.valor > 100000 and new.valor < 10000000 then raise exception 'Valor alto demais. Confira os centavos ou fale com o administrador.'; end if;
  if v_conta and new.tipo = 'combustivel' and new.valor < 10000000 and new.litros > 0 and new.litros < 10000 and new.valor / new.litros not between 2 and 20 then raise exception 'O preço por litro não faz sentido. Confira o valor pago e os litros.'; end if;
  new.descricao := left(new.descricao, 500);
  if new.data > current_date + 1 then raise exception 'A data não pode ser no futuro.'; end if;
  return new;
end $$;

create or replace function privado.guarda_gasto_obra() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then
    new.criado_em := now(); new.criado_por := auth.uid();
    if not privado.conta_uso('gasto', 200) then raise exception 'Muitos gastos lançados hoje. Fale com o administrador.'; end if;
    if new.valor > 100000 then raise exception 'Valor alto demais. Confira os centavos ou fale com o administrador.'; end if;
    if new.tipo = 'combustivel' and new.litros > 0 and new.valor > 0 and new.valor / new.litros not between 2 and 20 then raise exception 'O preço por litro não faz sentido. Confira o valor pago e os litros.'; end if;
  end if;
  return new;
end $$;

create or replace function public.comecar_dia(p_id uuid, p_item uuid, p_data date, p_inicial numeric, p_foto text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := privado.meu_motorista(); v_ult numeric; v_ref numeric;
begin
  if v_eu is null or not privado.minha_obra_maquina(p_item) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if exists (select 1 from public.obra_horas where id = p_id and motorista_id = v_eu) then return; end if;
  perform 1 from public.obra_maquinas where id = p_item for update;
  if not privado.obra_rodando(p_item) then raise exception 'Esta obra já terminou. Fale com o escritório.'; end if;
  if p_data is null or p_data not between current_date - 30 and current_date + 1 then raise exception 'Confira a data.'; end if;
  if exists (select 1 from public.obra_horas where obra_maquina_id = p_item and final is null) then raise exception 'O dia anterior ainda está aberto. Encerre antes de começar outro.'; end if;
  select max(h.final) into v_ult from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id where m.maquina_id = (select maquina_id from public.obra_maquinas where id = p_item) and h.data <= p_data;
  if p_inicial < v_ult then raise exception 'O horímetro não pode ser menor que o último registro (%).', replace(v_ult::text, '.', ','); end if;
  -- Teto: um horímetro digitado sem a vírgula fica dez vezes maior.
  select greatest(coalesce(v_ult, 0), m.horimetro) into v_ref from public.maquinas m join public.obra_maquinas i on i.maquina_id = m.id where i.id = p_item;
  if v_ref > 0 and p_inicial > v_ref + 2000 then raise exception 'O horímetro parece errado. O último registro foi %. Confira a vírgula.', replace(v_ref::text, '.', ','); end if;
  if not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
  insert into public.obra_horas (id, obra_maquina_id, motorista_id, data, inicial, foto_inicial) values (p_id, p_item, v_eu, p_data, p_inicial, case when p_foto like v_eu::text || '/%' then p_foto end);
end $$;

commit;

-- Propostas de frete guardadas: o escritório volta a elas quando o cliente responde.
-- Ficam sem custo, lucro nem margem (o atendimento lê) e sem o nome do cliente (ele vem do cadastro e a auditoria não o repete).
create table propostas (
  id uuid primary key,
  cliente_id uuid references clientes(id) on delete set null,
  caminhao_id uuid references caminhoes(id) on delete set null,
  origem text not null check (length(origem) between 1 and 120),
  destino text not null check (length(destino) between 1 and 120),
  frete numeric(12,2) not null check (frete > 0 and frete <= 2000000),
  valida_ate date not null,
  dados jsonb not null default '{}' check (jsonb_typeof(dados) = 'object' and length(dados::text) <= 4000),
  viagem_id uuid references viagens(id) on delete set null,
  criada_em timestamptz not null default now(),
  criada_por uuid not null default auth.uid()
);
create index on propostas (criada_em desc);
alter table propostas enable row level security;
revoke all on propostas from anon, authenticated;
-- Quem criou e quando não se escreve pelo app
grant select, delete on propostas to authenticated;
grant insert (id, cliente_id, caminhao_id, origem, destino, frete, valida_ate, dados) on propostas to authenticated;
grant update (id, cliente_id, caminhao_id, origem, destino, frete, valida_ate, dados, viagem_id) on propostas to authenticated;
create policy escritorio on propostas for all to authenticated using ((select privado.eh_admin()) or (select privado.eh_atendimento()))
  with check ((select privado.eh_admin()) or (select privado.eh_atendimento()));
create trigger zz_auditoria after insert or update or delete on propostas for each row execute function auditoria.anota('id');
alter table propostas enable always trigger zz_auditoria;

-- Forma de pagamento em todo gasto, notas fiscais, gastos de máquina fora de obra, feriados e o alerta diário do que pagar.

-- Forma de pagamento ------------------------------------------------------------------------------------------------------
-- Texto com lista, e não o tipo forma_pagamento dos fretes: frete não se recebe em boleto da empresa, e gasto não se paga com carta-frete.
-- Nula: lançado antes desta mudança, ou por um celular que ainda não atualizou o app. A tela cobra o que falta.
-- dados_pagamento: linha digitável do boleto, número do cheque, chave PIX.
do $$ declare t text; begin
  foreach t in array array['lancamentos', 'obra_gastos', 'deposito_compras'] loop
    execute format($f$alter table public.%I add column forma text check (forma in ('boleto', 'cheque', 'pix', 'transferencia', 'dinheiro', 'cartao', 'tag')), add column dados_pagamento text check (length(dados_pagamento) <= 200)$f$, t);
  end loop;
end $$;

-- Tipos que só o administrador lança. Seguro e IPVA já entram no custo das viagens pelo valor anual do cadastro: aqui são a conta a pagar.
-- O valor novo do tipo não pode ser usado na mesma transação em que nasce: comparações com ele são sempre com ::text.
alter type tipo_lancamento add value if not exists 'seguro';
alter type tipo_lancamento add value if not exists 'ipva';
alter type tipo_lancamento add value if not exists 'multa';
alter table obra_gastos drop constraint obra_gastos_tipo_check;
alter table obra_gastos add constraint obra_gastos_tipo_check check (tipo in ('combustivel', 'mecanica', 'pneus', 'outros', 'arla', 'estacionamento', 'alimentacao', 'limpeza', 'descarga', 'triagem', 'seguro', 'ipva', 'multa'));

-- Gasto de máquina -----------------------------------------------------------------------------------------------------------
-- Com obra, pela máquina da obra. Sem obra (seguro, conserto no pátio), direto na máquina. Sempre um dos dois.
alter table obra_gastos alter column obra_maquina_id drop not null;
alter table obra_gastos
  add column maquina_id uuid references maquinas,
  add column vencimento date check (isfinite(vencimento)),
  add column pago_em date check (isfinite(pago_em)),
  add constraint obra_gasto_de_quem check ((obra_maquina_id is null) <> (maquina_id is null)),
  add constraint obra_gasto_a_prazo check (pago_por = 'empresa' or (vencimento is null and pago_em is null));
create index on obra_gastos (maquina_id, data) where maquina_id is not null;
-- Quem lança não marca a própria conta como paga.
drop policy operador_lanca on obra_gastos;
create policy operador_lanca on obra_gastos for insert to authenticated with check (
  motorista_id = (select privado.meu_motorista()) and criado_por = (select auth.uid()) and data between current_date - 30 and current_date + 1
  and maquina_id is null and pago_em is null
  and privado.minha_obra_maquina(obra_maquina_id) and privado.obra_rodando(obra_maquina_id)
  and (comprovante is null or comprovante like (select privado.meu_motorista())::text || '/%'));
create or replace function privado.lista_trocas() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t order by t ->> 'data', t ->> 'id'), '[]'::jsonb) from (
    select jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'oleos', l.oleos, 'data', l.data, 'marca', l.km) t from public.lancamentos l where l.oleos is not null
    union all select jsonb_build_object('id', g.id, 'maquina_id', coalesce(g.maquina_id, i.maquina_id), 'oleos', g.oleos, 'data', g.data, 'marca', g.horimetro) from public.obra_gastos g left join public.obra_maquinas i on i.id = g.obra_maquina_id where g.oleos is not null) x
$$;

-- Tipos do administrador ficam com ele: o motorista e o operador não lançam seguro, IPVA nem multa.
create function privado.so_do_escritorio() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not privado.eh_admin() and new.tipo::text in ('seguro', 'ipva', 'multa') then raise exception 'Este tipo de gasto é lançado pelo escritório.'; end if;
  return new;
end $$;
revoke all on function privado.so_do_escritorio() from public, anon, authenticated;
create trigger tipo_do_escritorio before insert on lancamentos for each row execute function privado.so_do_escritorio();
create trigger tipo_do_escritorio before insert on obra_gastos for each row execute function privado.so_do_escritorio();

-- Corrigir ---------------------------------------------------------------------------------------------------------------------
-- Parâmetro nulo não muda nada: um app antigo continua corrigindo sem apagar a forma de pagamento. Dados do pagamento vazios ('') limpam.
-- Tipo e caminhão só o administrador muda, e o caminhão só em gasto fora de viagem.
drop function public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date, text[]);
create function public.corrigir_lancamento(p_id uuid, p_data date, p_valor numeric, p_litros numeric, p_km int, p_tanque_cheio boolean, p_descricao text, p_pago_por text, p_vencimento date, p_oleos text[] default null,
  p_forma text default null, p_dados text default null, p_tipo text default null, p_caminhao uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.lancamentos; v_km int; v_adm boolean := privado.eh_admin(); v_tipo text; v_cam uuid;
begin
  select * into l from public.lancamentos where id = p_id for update;
  if l.id is null or not (v_adm or l.motorista_id = privado.meu_motorista()) then raise exception 'Lançamento não encontrado' using errcode = '42501'; end if;
  if not v_adm then
    if l.criado_por is distinct from auth.uid() or l.criado_em < now() - interval '24 hours' then raise exception 'Só dá para corrigir nas primeiras 24 horas. Fale com o administrador.'; end if;
    if exists (select 1 from public.acertos where viagem_id = l.viagem_id) then raise exception 'O acerto desta viagem já foi fechado. Fale com o administrador.'; end if;
  end if;
  v_tipo := case when v_adm then coalesce(p_tipo, l.tipo::text) else l.tipo::text end; v_cam := case when v_adm then coalesce(p_caminhao, l.caminhao_id) else l.caminhao_id end;
  if v_cam <> l.caminhao_id and l.viagem_id is not null then raise exception 'Este gasto é de uma viagem. O caminhão não pode ser trocado.'; end if;
  update public.lancamentos set data = p_data, valor = p_valor, km = p_km, descricao = p_descricao, tipo = v_tipo::public.tipo_lancamento, caminhao_id = v_cam,
    litros = case when v_tipo = 'combustivel' then p_litros end, tanque_cheio = v_tipo = 'combustivel' and coalesce(p_tanque_cheio, false),
    posto_id = case when v_tipo = 'combustivel' then posto_id end, prestador_id = case when v_tipo = 'mecanica' then prestador_id end, servico_id = case when v_tipo = 'mecanica' then servico_id end,
    oleos = case when v_tipo <> 'mecanica' then null when p_oleos is not null then nullif(p_oleos, '{}') else oleos end,
    forma = coalesce(p_forma, forma), dados_pagamento = case when p_dados is null then dados_pagamento else nullif(left(trim(p_dados), 200), '') end,
    pago_por = p_pago_por, vencimento = p_vencimento, pago_em = case when p_pago_por = 'empresa' and p_vencimento is not null then pago_em end, conferido = v_adm and conferido where id = p_id;
  -- Se o km errado tinha virado o km do caminhão, volta para o maior km que continua registrado.
  if p_km is distinct from l.km or v_cam <> l.caminhao_id then
    select greatest((select max(x.km) from public.lancamentos x where x.caminhao_id = l.caminhao_id and x.km - c.km_atual < 10000), (select max(greatest(v.km_inicial, v.km_final)) from public.viagens v where v.caminhao_id = l.caminhao_id)) into v_km from public.caminhoes c where c.id = l.caminhao_id;
    update public.caminhoes set km_atual = v_km where id = l.caminhao_id and v_km is not null and (km_atual = l.km or (v_km > km_atual and v_km - km_atual < 10000));
    if v_cam <> l.caminhao_id then update public.caminhoes set km_atual = p_km where id = v_cam and p_km > km_atual and p_km - km_atual < 10000; end if;
  end if;
end $$;
revoke all on function public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date, text[], text, text, text, uuid) from public, anon;
grant execute on function public.corrigir_lancamento(uuid, date, numeric, numeric, int, boolean, text, text, date, text[], text, text, text, uuid) to authenticated;

-- Notas fiscais ------------------------------------------------------------------------------------------------------------------
-- Vários arquivos por gasto: o PDF, o XML e a foto. Só o administrador vê e anexa.
create table notas_fiscais (
  id uuid primary key,
  lancamento_id uuid references lancamentos on delete cascade,
  obra_gasto_id uuid references obra_gastos on delete cascade,
  movimento_id uuid references deposito_movimentos on delete cascade,
  arquivo text not null unique check (length(arquivo) <= 200),
  nome text not null check (length(nome) between 1 and 200),
  tipo text not null check (tipo in ('imagem', 'pdf', 'xml')),
  numero text check (length(numero) <= 60),                          -- lidos do XML, quando há
  chave text check (chave ~ '^[0-9]{44}$'),
  valor numeric(12,2) check (valor >= 0 and valor < 10000000),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  check (num_nonnulls(lancamento_id, obra_gasto_id, movimento_id) = 1)
);
create index on notas_fiscais (lancamento_id) where lancamento_id is not null;
create index on notas_fiscais (obra_gasto_id) where obra_gasto_id is not null;
create index on notas_fiscais (movimento_id) where movimento_id is not null;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas', 'notas', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/xml', 'text/xml']) on conflict (id) do nothing;
create policy nota_ler on storage.objects for select to authenticated using (bucket_id = 'notas' and (select privado.eh_admin()));
create policy nota_enviar on storage.objects for insert to authenticated with check (bucket_id = 'notas' and (select privado.eh_admin()));
create policy nota_apagar on storage.objects for delete to authenticated using (bucket_id = 'notas' and (select privado.eh_admin()));

-- Feriados ------------------------------------------------------------------------------------------------------------------------
-- Os nacionais o app calcula. Aqui ficam os da cidade e do estado, e qualquer outro dia em que o banco ou o escritório não abre.
create table feriados (
  id uuid primary key default gen_random_uuid(),
  data date not null unique check (isfinite(data)),
  nome text not null check (nome = trim(nome) and length(nome) between 2 and 80),
  anual boolean not null default true                                -- repete todo ano no mesmo dia
);
do $$ declare t text; begin
  foreach t in array array['notas_fiscais', 'feriados'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
    execute format('create trigger zz_auditoria after insert or update or delete on public.%I for each row execute function auditoria.anota(''id'')', t);
    execute format('alter table public.%I enable always trigger zz_auditoria', t);
  end loop;
end $$;

-- Alerta do que pagar --------------------------------------------------------------------------------------------------------------
-- A hora é a de Brasília. Fora de 6h às 20h os celulares ficam em silêncio, então o alerta não pode ser marcado para lá.
alter table parametros add column alerta_pagar time not null default '07:30' check (alerta_pagar between '06:00' and '20:00');
alter table avisos_config add column pagar_em date;                  -- último dia em que o alerta saiu
-- A cada 5 minutos, junto dos avisos pendentes. Enquanto o servidor de avisos não confirmar, tenta de novo.
create function privado.chamar_pagamentos() returns void language plpgsql security definer set search_path = '' as $$
declare c public.avisos_config; v_agora timestamp := now() at time zone 'America/Sao_Paulo';
begin
  select * into c from public.avisos_config;
  if c.url is null or c.pagar_em >= v_agora::date or v_agora::time < (select alerta_pagar from public.parametros limit 1) or privado.eh_noite() then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('pagar', true), headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', c.chave_publica_projeto, 'x-segredo', c.segredo), timeout_milliseconds := 30000);
exception when others then raise warning 'pagamentos: %', sqlerrm;
end $$;
revoke all on function privado.chamar_pagamentos() from public, anon, authenticated;
create function public.avisos_pagar_feito(p_dia date) returns void language sql security definer set search_path = '' as $$
  update public.avisos_config set pagar_em = p_dia where pagar_em is null or pagar_em < p_dia
$$;
revoke all on function public.avisos_pagar_feito(date) from public, anon, authenticated;
grant execute on function public.avisos_pagar_feito(date) to service_role;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('avisos-pagar', '*/5 * * * *', 'select privado.chamar_pagamentos()'); end if;
end $$;
-- Conta a prazo em aberto vai sempre, por mais antiga que seja a compra.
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
      'lancamentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.lancamentos x where data > current_date - 400 or (vencimento is not null and pago_em is null)), '[]'),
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
      'obraGastos', coalesce((select jsonb_agg(to_jsonb(x)) from public.obra_gastos x where data > current_date - 15 or (vencimento is not null and pago_em is null)), '[]'),
      'depositos', coalesce((select jsonb_agg(to_jsonb(x)) from public.depositos x), '[]'),
      'movimentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.em) from public.deposito_movimentos x), '[]'),
      'compras', coalesce((select jsonb_agg(to_jsonb(x)) from public.deposito_compras x), '[]'),
      'feriados', coalesce((select jsonb_agg(to_jsonb(x)) from public.feriados x), '[]'),
      'rotas', coalesce((select jsonb_agg(to_jsonb(x)) from public.viagem_rotas x join public.viagens v on v.id = x.viagem_id where v.status in ('planejada', 'em_andamento')), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;

-- Multas: da notificação de autuação até o pagamento, com os prazos de indicar o motorista e de se defender.

-- A multa nasce sem conta: a notificação de autuação chega antes da cobrança. Quando a cobrança chega, vira um gasto do tipo multa.
create table multas (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references caminhoes,
  motorista_id uuid references motoristas on delete set null,        -- quem dirigia
  viagem_id uuid references viagens on delete set null,
  tipo text not null default 'transito' check (tipo in ('transito', 'nic', 'transporte')), -- nic: por não indicar o motorista; transporte: ANTT
  auto text check (auto = trim(auto) and length(auto) between 1 and 40),
  orgao text check (length(orgao) between 1 and 80),
  descricao text not null check (length(trim(descricao)) between 2 and 160),
  data date not null check (isfinite(data)),
  hora time,
  local text check (length(local) <= 160),
  valor numeric(12,2) check (valor > 0 and valor < 1000000),         -- sem desconto; nulo enquanto não se sabe
  expedida_em date check (isfinite(expedida_em)),
  indicar_ate date check (isfinite(indicar_ate)),
  defesa_ate date check (isfinite(defesa_ate)),
  indicacao text check (indicacao in ('feita', 'dispensada')),
  defesa text check (defesa in ('feita', 'dispensada')),
  cancelada_em date check (isfinite(cancelada_em)),
  lancamento_id uuid unique references lancamentos on delete set null, -- apagar a conta devolve a multa para "esperando a cobrança"
  obs text check (length(obs) <= 500),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  constraint multa_cancelada_sem_conta check (cancelada_em is null or lancamento_id is null),
  constraint multa_datas check (expedida_em >= data and indicar_ate >= data and defesa_ate >= data)
);
create unique index multas_auto on multas (upper(auto), upper(coalesce(orgao, ''))) where auto is not null;
create index on multas (caminhao_id, data);
alter table multas enable row level security;
revoke all on multas from anon, authenticated;
grant select, insert, update, delete on multas to authenticated;
create policy admin_tudo on multas for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create trigger zz_auditoria after insert or update or delete on multas for each row execute function auditoria.anota('id');
alter table multas enable always trigger zz_auditoria;

-- A notificação e o boleto ficam no mesmo lugar das notas fiscais.
alter table notas_fiscais drop constraint notas_fiscais_check;
alter table notas_fiscais add column multa_id uuid references multas on delete cascade;
alter table notas_fiscais add constraint notas_fiscais_check check (num_nonnulls(lancamento_id, obra_gasto_id, movimento_id, multa_id) = 1);
create index on notas_fiscais (multa_id) where multa_id is not null;

-- A conta e a ligação com a multa nascem juntas. Vale a data da infração: o custo cai na viagem e no mês em que ela aconteceu.
create function public.cobrar_multa(p_id uuid, p_lancamento uuid, p_valor numeric, p_vencimento date, p_forma text, p_dados text default null)
returns void language plpgsql set search_path = '' as $$
declare m public.multas;
begin
  if not privado.eh_admin() then raise exception 'Só o administrador registra a cobrança.' using errcode = '42501'; end if;
  select * into m from public.multas where id = p_id for update;
  if m.id is null then raise exception 'Multa não encontrada.'; end if;
  if m.lancamento_id is not null then raise exception 'Esta multa já tem uma conta.'; end if;
  if m.cancelada_em is not null then raise exception 'Esta multa foi cancelada.'; end if;
  insert into public.lancamentos (id, caminhao_id, viagem_id, tipo, data, valor, descricao, pago_por, vencimento, forma, dados_pagamento)
    values (p_lancamento, m.caminhao_id, m.viagem_id, 'multa', m.data, p_valor, 'Multa: ' || m.descricao, 'empresa', p_vencimento, p_forma, nullif(left(trim(p_dados), 200), ''));
  update public.multas set lancamento_id = p_lancamento where id = p_id;
end $$;
revoke all on function public.cobrar_multa(uuid, uuid, numeric, date, text, text) from public, anon;
grant execute on function public.cobrar_multa(uuid, uuid, numeric, date, text, text) to authenticated;

-- Corrigiu o caminhão, a viagem ou a data da multa: a conta acompanha.
create function privado.multa_na_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lancamento_id is not null and (new.caminhao_id, new.data, new.viagem_id) is distinct from (old.caminhao_id, old.data, old.viagem_id) then
    update public.lancamentos set caminhao_id = new.caminhao_id, viagem_id = new.viagem_id, data = new.data where id = new.lancamento_id;
  end if;
  return null;
end $$;
revoke all on function privado.multa_na_conta() from public, anon, authenticated;
create trigger conta_acompanha after update on multas for each row execute function privado.multa_na_conta();

-- O servidor de avisos recebe as multas que ainda esperam uma decisão ou a cobrança.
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
      'lancamentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.lancamentos x where data > current_date - 400 or (vencimento is not null and pago_em is null)), '[]'),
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
      'obraGastos', coalesce((select jsonb_agg(to_jsonb(x)) from public.obra_gastos x where data > current_date - 15 or (vencimento is not null and pago_em is null)), '[]'),
      'depositos', coalesce((select jsonb_agg(to_jsonb(x)) from public.depositos x), '[]'),
      'movimentos', coalesce((select jsonb_agg(to_jsonb(x) order by x.em) from public.deposito_movimentos x), '[]'),
      'compras', coalesce((select jsonb_agg(to_jsonb(x)) from public.deposito_compras x), '[]'),
      'multas', coalesce((select jsonb_agg(to_jsonb(x)) from public.multas x where lancamento_id is null and cancelada_em is null), '[]'),
      'feriados', coalesce((select jsonb_agg(to_jsonb(x)) from public.feriados x), '[]'),
      'rotas', coalesce((select jsonb_agg(to_jsonb(x)) from public.viagem_rotas x join public.viagens v on v.id = x.viagem_id where v.status in ('planejada', 'em_andamento')), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;

-- Gasto sem caminhão nem máquina: o escritório nem sempre sabe de quem é a conta. Fica em lancamentos, sem caminhão, até alguém ligar.

alter table lancamentos alter column caminhao_id drop not null;
-- Só o escritório lança assim. A regra do motorista usa viagem_minha(), em que caminhão nulo valeria como "qualquer um": esta trava fecha.
alter table lancamentos add constraint lancamento_sem_veiculo
  check (caminhao_id is not null or (motorista_id is null and viagem_id is null and km is null and pago_por = 'empresa'));

-- Corrigir: igual à versão anterior, agora valendo também para ligar um caminhão a um gasto que não tinha.
create or replace function public.corrigir_lancamento(p_id uuid, p_data date, p_valor numeric, p_litros numeric, p_km int, p_tanque_cheio boolean, p_descricao text, p_pago_por text, p_vencimento date, p_oleos text[] default null,
  p_forma text default null, p_dados text default null, p_tipo text default null, p_caminhao uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.lancamentos; v_km int; v_adm boolean := privado.eh_admin(); v_tipo text; v_cam uuid;
begin
  select * into l from public.lancamentos where id = p_id for update;
  if l.id is null or not (v_adm or l.motorista_id = privado.meu_motorista()) then raise exception 'Lançamento não encontrado' using errcode = '42501'; end if;
  if not v_adm then
    if l.criado_por is distinct from auth.uid() or l.criado_em < now() - interval '24 hours' then raise exception 'Só dá para corrigir nas primeiras 24 horas. Fale com o administrador.'; end if;
    if exists (select 1 from public.acertos where viagem_id = l.viagem_id) then raise exception 'O acerto desta viagem já foi fechado. Fale com o administrador.'; end if;
  end if;
  v_tipo := case when v_adm then coalesce(p_tipo, l.tipo::text) else l.tipo::text end; v_cam := case when v_adm then coalesce(p_caminhao, l.caminhao_id) else l.caminhao_id end;
  if v_cam is distinct from l.caminhao_id and l.viagem_id is not null then raise exception 'Este gasto é de uma viagem. O caminhão não pode ser trocado.'; end if;
  update public.lancamentos set data = p_data, valor = p_valor, km = p_km, descricao = p_descricao, tipo = v_tipo::public.tipo_lancamento, caminhao_id = v_cam,
    litros = case when v_tipo = 'combustivel' then p_litros end, tanque_cheio = v_tipo = 'combustivel' and coalesce(p_tanque_cheio, false),
    posto_id = case when v_tipo = 'combustivel' then posto_id end, prestador_id = case when v_tipo = 'mecanica' then prestador_id end, servico_id = case when v_tipo = 'mecanica' then servico_id end,
    oleos = case when v_tipo <> 'mecanica' then null when p_oleos is not null then nullif(p_oleos, '{}') else oleos end,
    forma = coalesce(p_forma, forma), dados_pagamento = case when p_dados is null then dados_pagamento else nullif(left(trim(p_dados), 200), '') end,
    pago_por = p_pago_por, vencimento = p_vencimento, pago_em = case when p_pago_por = 'empresa' and p_vencimento is not null then pago_em end, conferido = v_adm and conferido where id = p_id;
  -- Se o km errado tinha virado o km do caminhão, volta para o maior km que continua registrado.
  if p_km is distinct from l.km or v_cam is distinct from l.caminhao_id then
    select greatest((select max(x.km) from public.lancamentos x where x.caminhao_id = l.caminhao_id and x.km - c.km_atual < 10000), (select max(greatest(v.km_inicial, v.km_final)) from public.viagens v where v.caminhao_id = l.caminhao_id)) into v_km from public.caminhoes c where c.id = l.caminhao_id;
    update public.caminhoes set km_atual = v_km where id = l.caminhao_id and v_km is not null and (km_atual = l.km or (v_km > km_atual and v_km - km_atual < 10000));
    if v_cam is distinct from l.caminhao_id then update public.caminhoes set km_atual = p_km where id = v_cam and p_km > km_atual and p_km - km_atual < 10000; end if;
  end if;
end $$;

-- Ligar a uma máquina muda o gasto de tabela. Tudo numa transação: as notas vão junto, e apagar o original não as leva embora.
create function public.ligar_gasto_maquina(p_id uuid, p_maquina uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l public.lancamentos;
begin
  if not privado.eh_admin() then raise exception 'Só o escritório liga um gasto a uma máquina.' using errcode = '42501'; end if;
  select * into l from public.lancamentos where id = p_id and caminhao_id is null for update;
  if l.id is null then raise exception 'Lançamento não encontrado' using errcode = '42501'; end if;
  if l.tipo::text = 'pedagio' then raise exception 'Pedágio é só de caminhão.'; end if;
  insert into public.obra_gastos (id, maquina_id, tipo, data, valor, litros, descricao, comprovante, pago_por, vencimento, pago_em, forma, dados_pagamento, oleos, criado_por, criado_em)
    values (l.id, p_maquina, l.tipo::text, l.data, l.valor, l.litros, left(l.descricao, 200), l.comprovante, l.pago_por, l.vencimento, l.pago_em, l.forma, l.dados_pagamento, l.oleos, l.criado_por, l.criado_em);
  update public.notas_fiscais set obra_gasto_id = l.id, lancamento_id = null where lancamento_id = l.id;
  delete from public.lancamentos where id = l.id;
end $$;
revoke all on function public.ligar_gasto_maquina(uuid, uuid) from public, anon;
grant execute on function public.ligar_gasto_maquina(uuid, uuid) to authenticated;

-- Cópia de segurança diária (pasta copia/, roteiro no README). A rotina roda fora do Supabase, com um usuário que só lê.
-- Nasce sem senha: enquanto o dono do projeto não criar uma, ninguém entra com ele. A senha nunca fica neste arquivo.
do $$ begin if not exists (select 1 from pg_roles where rolname = 'copia') then create role copia login bypassrls connection limit 4; end if; end $$;
grant pg_read_all_data to copia;

-- segredo: o que a rotina mostra à função copia para baixar os arquivos. Nasce aqui, e ninguém precisa copiar.
create table privado.copia (
  id int primary key default 1 check (id = 1),
  segredo text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  feita_em timestamptz                -- última cópia completa: banco e arquivos
);
insert into privado.copia default values;
alter table privado.copia enable row level security;
revoke all on privado.copia from public, anon, authenticated;

-- A única coisa que o usuário da cópia grava: que ela terminou.
create function privado.copia_feita() returns void language sql security definer set search_path = '' as $$
  update privado.copia set feita_em = now()
$$;
create function public.copia_confere(p_segredo text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.copia where segredo = p_segredo)
$$;
-- Duas noites sem cópia: avisa os administradores, uma vez por dia, até voltar. Vale também se a rotina nem chegou a rodar.
-- Antes da primeira cópia não avisa. Quem entrega é a rotina de avisos, em até 5 minutos.
create function privado.vigiar_copia() returns void language sql security definer set search_path = '' as $$
  insert into public.avisos (email, chave, titulo, corpo)
    select a.email, 'copia:' || (now() at time zone 'America/Sao_Paulo')::date, 'Cópia de segurança parada',
      'A última cópia completa foi em ' || to_char(c.feita_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '. Veja o motivo no GitHub, em Actions.'
    from public.acessos a, privado.copia c where a.papel = 'admin' and a.ativo and c.feita_em < now() - interval '48 hours'
    on conflict (email, chave) do nothing
$$;
revoke all on function privado.copia_feita(), privado.vigiar_copia(), public.copia_confere(text) from public, anon, authenticated;
grant usage on schema privado to copia;
grant execute on function privado.copia_feita() to copia;
grant execute on function public.copia_confere(text) to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('copia-vigia', '0 13 * * *', 'select privado.vigiar_copia()'); end if; -- 10h em Brasília
end $$;
