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
