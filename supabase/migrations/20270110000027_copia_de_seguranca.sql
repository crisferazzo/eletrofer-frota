-- Cópia de segurança diária (pasta copia/, roteiro no README). A rotina roda fora do Supabase, com um usuário que só lê.
-- Nasce sem senha: enquanto o dono do projeto não criar uma, ninguém entra com ele. A senha nunca fica neste arquivo.
do $$ begin if not exists (select 1 from pg_roles where rolname = 'copia') then create role copia login bypassrls connection limit 4; end if; end $$;
grant pg_read_all_data to copia;

-- segredo: o que a rotina mostra à função copia para baixar os arquivos. Nasce aqui, e ninguém precisa copiar.
create table privado.copia (
  id int primary key default 1 check (id = 1),
  segredo text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  feita_em timestamptz                -- última cópia completa: banco e arquivos
);
insert into privado.copia default values;
alter table privado.copia enable row level security;
revoke all on privado.copia from public, anon, authenticated;

-- A única coisa que o usuário da cópia grava: que ela terminou.
create function privado.copia_feita() returns void language sql security definer set search_path = '' as $$
  update privado.copia set feita_em = now()
$$;
create function public.copia_confere(p_segredo text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.copia where segredo = p_segredo)
$$;
-- Duas noites sem cópia: avisa os administradores, uma vez por dia, até voltar. Vale também se a rotina nem chegou a rodar.
-- Antes da primeira cópia não avisa. Quem entrega é a rotina de avisos, em até 5 minutos.
create function privado.vigiar_copia() returns void language sql security definer set search_path = '' as $$
  insert into public.avisos (email, chave, titulo, corpo)
    select a.email, 'copia:' || (now() at time zone 'America/Sao_Paulo')::date, 'Cópia de segurança parada',
      'A última cópia completa foi em ' || to_char(c.feita_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '. Veja o motivo no GitHub, em Actions.'
    from public.acessos a, privado.copia c where a.papel = 'admin' and a.ativo and c.feita_em < now() - interval '48 hours'
    on conflict (email, chave) do nothing
$$;
revoke all on function privado.copia_feita(), privado.vigiar_copia(), public.copia_confere(text) from public, anon, authenticated;
grant usage on schema privado to copia;
grant execute on function privado.copia_feita() to copia;
grant execute on function public.copia_confere(text) to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('copia-vigia', '0 13 * * *', 'select privado.vigiar_copia()'); end if; -- 10h em Brasília
end $$;
