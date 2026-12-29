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
