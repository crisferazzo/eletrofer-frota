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
