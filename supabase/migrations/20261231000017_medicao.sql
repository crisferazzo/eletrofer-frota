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
