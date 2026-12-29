-- Propostas de frete guardadas: o escritório volta a elas quando o cliente responde.
-- Ficam sem custo, lucro nem margem (o atendimento lê) e sem o nome do cliente (ele vem do cadastro e a auditoria não o repete).
create table propostas (
  id uuid primary key,
  cliente_id uuid references clientes(id) on delete set null,
  caminhao_id uuid references caminhoes(id) on delete set null,
  origem text not null check (length(origem) between 1 and 120),
  destino text not null check (length(destino) between 1 and 120),
  frete numeric(12,2) not null check (frete > 0 and frete <= 2000000),
  valida_ate date not null,
  dados jsonb not null default '{}' check (jsonb_typeof(dados) = 'object' and length(dados::text) <= 4000),
  viagem_id uuid references viagens(id) on delete set null,
  criada_em timestamptz not null default now(),
  criada_por uuid not null default auth.uid()
);
create index on propostas (criada_em desc);
alter table propostas enable row level security;
revoke all on propostas from anon, authenticated;
-- Quem criou e quando não se escreve pelo app
grant select, delete on propostas to authenticated;
grant insert (id, cliente_id, caminhao_id, origem, destino, frete, valida_ate, dados) on propostas to authenticated;
grant update (id, cliente_id, caminhao_id, origem, destino, frete, valida_ate, dados, viagem_id) on propostas to authenticated;
create policy escritorio on propostas for all to authenticated using ((select privado.eh_admin()) or (select privado.eh_atendimento()))
  with check ((select privado.eh_admin()) or (select privado.eh_atendimento()));
create trigger zz_auditoria after insert or update or delete on propostas for each row execute function auditoria.anota('id');
alter table propostas enable always trigger zz_auditoria;
