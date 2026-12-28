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
