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
