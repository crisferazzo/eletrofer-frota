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
