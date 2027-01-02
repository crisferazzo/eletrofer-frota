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
