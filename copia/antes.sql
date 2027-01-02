-- Roda antes da restauração, na mesma transação. Ver copia/restaurar.mjs.
do $$ begin
  if exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r') or exists (select 1 from pg_namespace where nspname in ('privado', 'auditoria'))
    then raise exception 'O banco de destino não está vazio.'; end if;
  if not exists (select 1 from pg_roles where rolname = 'copia') then create role copia login bypassrls connection limit 4; end if;
end $$;
grant pg_read_all_data to copia;
-- O Supabase libera toda tabela e função nova para quem está fora do app. Aqui vale só o que a cópia disser: sem isto, a restauração abriria o que estava fechado.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
