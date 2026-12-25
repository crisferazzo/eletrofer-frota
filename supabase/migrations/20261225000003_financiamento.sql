-- Financiamento do caminhão. Só o administrador vê e altera.
-- pagas/restantes valem na data em que foram lançadas; o app avança uma parcela a cada vencimento.
create table financiamentos (
  caminhao_id uuid primary key references caminhoes on delete cascade,
  valor_total numeric(12,2) not null check (valor_total > 0),   -- soma de todas as parcelas, com juros
  parcelas_pagas int not null default 0 check (parcelas_pagas >= 0),
  parcelas_restantes int not null check (parcelas_restantes >= 0),
  proximo_vencimento date not null,
  check (parcelas_pagas + parcelas_restantes between 1 and 240)
);
alter table financiamentos enable row level security;
revoke all on financiamentos from anon;
grant select, insert, update, delete on financiamentos to authenticated;
create policy admin_tudo on financiamentos for all to authenticated
  using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
