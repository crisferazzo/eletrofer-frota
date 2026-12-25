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
