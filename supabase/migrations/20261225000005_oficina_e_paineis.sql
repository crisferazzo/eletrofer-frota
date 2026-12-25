-- Mecânicos, serviços e histórico de retorno; painéis escolhidos por administrador.
create table prestadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = trim(nome) and length(nome) between 2 and 80),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index prestador_nome on prestadores (lower(nome));
-- retorno_dias: se o mesmo serviço volta antes disso, conta como retorno. Nulo = rotina, não avalia.
create table servicos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = trim(nome) and length(nome) between 2 and 80),
  retorno_dias int default 365 check (retorno_dias between 1 and 1825),
  ativo boolean not null default true
);
create unique index servico_nome on servicos (lower(nome));
insert into servicos (nome, retorno_dias) values
  ('Troca de óleo e filtros', null), ('Revisão preventiva', null), ('Lâmpadas e faróis', null),
  ('Freios', 120), ('Parte elétrica', 180), ('Suspensão', 240),
  ('Alternador e bateria', 365), ('Bomba e bicos injetores', 365), ('Câmbio', 365), ('Carburador', 365), ('Diferencial', 365),
  ('Direção', 365), ('Embreagem', 365), ('Escapamento', 365), ('Motor', 365), ('Radiador e arrefecimento', 365), ('Turbina', 365);

alter table lancamentos add column prestador_id uuid references prestadores, add column servico_id uuid references servicos,
  add check (tipo = 'mecanica' or (prestador_id is null and servico_id is null));
create index on lancamentos (prestador_id);
create index on lancamentos (servico_id);

do $$ declare t text; begin
  foreach t in array array['prestadores','servicos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_tudo on public.%I for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()))', t);
    execute format('create policy motorista_le on public.%I for select to authenticated using ((select privado.meu_motorista()) is not null)', t);
  end loop;
end $$;

-- O motorista inclui mecânico ou serviço ao lançar, mesmo sem sinal. Se dois incluírem o mesmo nome, vale o primeiro cadastro.
create function public.resolver_oficina(p_prestador uuid, p_prestador_nome text, p_servico uuid, p_servico_nome text)
returns table (prestador_id uuid, servico_id uuid) language plpgsql security definer set search_path = '' as $$
declare v_p uuid; v_s uuid; n_p text := trim(regexp_replace(p_prestador_nome, '\s+', ' ', 'g')); n_s text := trim(regexp_replace(p_servico_nome, '\s+', ' ', 'g'));
begin
  if not (privado.eh_admin() or privado.meu_motorista() is not null) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select id into v_p from public.prestadores where id = p_prestador;
  if v_p is null then
    insert into public.prestadores (id, nome) values (p_prestador, n_p) on conflict do nothing;
    select id into v_p from public.prestadores where lower(nome) = lower(n_p);
  end if;
  select id into v_s from public.servicos where id = p_servico;
  if v_s is null then
    insert into public.servicos (id, nome) values (p_servico, n_s) on conflict do nothing;
    select id into v_s from public.servicos where lower(nome) = lower(n_s);
  end if;
  return query select v_p, v_s;
end $$;

-- Histórico da frota para o alerta de retorno. Sem valores: o motorista vê o que foi feito, não quanto os outros gastaram.
create function public.historico_oficina() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em), '[]'::jsonb)
  from public.lancamentos l
  where l.prestador_id is not null and l.servico_id is not null and (privado.eh_admin() or privado.meu_motorista() is not null)
$$;
revoke execute on function public.resolver_oficina(uuid,text,uuid,text), public.historico_oficina() from public, anon;
grant execute on function public.resolver_oficina(uuid,text,uuid,text), public.historico_oficina() to authenticated;

alter table acessos add column paineis text[] not null default '{saldo,decisoes}'
  check (cardinality(paineis) between 1 and 5 and paineis <@ array['saldo','decisoes','mapa','cem','ritmo']);
