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
