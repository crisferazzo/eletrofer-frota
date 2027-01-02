-- O mínimo do Supabase em um Postgres comum, para testar ou abrir uma cópia neste computador. Rode como dono do servidor, em um banco novo.
-- Imita o que importa para a restauração: o usuário postgres não é dono do servidor, e tabela nova em public nasce liberada.
do $$ declare r text; begin
  foreach r in array array['anon nologin', 'authenticated nologin', 'service_role nologin bypassrls', 'postgres login createrole createdb bypassrls'] loop
    if not exists (select 1 from pg_roles where rolname = split_part(r, ' ', 1)) then execute 'create role ' || r; end if;
  end loop;
end $$;
grant anon, authenticated, service_role, pg_read_all_data to postgres with admin option;
do $$ begin execute format('grant create on database %I to postgres', current_database()); end $$;
grant usage, create on schema public to postgres with grant option; grant usage on schema public to anon, authenticated, service_role;
create schema auth; create schema storage;
grant usage on schema auth, storage to postgres with grant option; grant usage on schema auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb, confirmed_at timestamptz generated always as (email_confirmed_at) stored);
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, provider text, provider_id text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, token text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, created_at timestamptz default now(), metadata jsonb, version text, archived_at timestamptz, is_delete_marker boolean default false);
alter table storage.objects enable row level security; alter table storage.objects owner to postgres;
create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
grant all on all tables in schema auth, storage to postgres with grant option; grant all on storage.objects to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
