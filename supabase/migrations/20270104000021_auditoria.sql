-- Auditoria: tudo que muda no sistema, quem mudou e quando. Só acrescenta: ninguém altera nem apaga, nem o administrador.
-- Três camadas: sem permissão para nenhum perfil do app (nem para a chave de serviço); gatilhos que recusam alterar, apagar e esvaziar;
-- e uma corrente de selos, em que cada registro leva o resumo do anterior. Quem mexer por fora, com a senha do banco, quebra a corrente,
-- e o aparelho de cada administrador guarda o último selo que viu (ver src/dominio/auditoria.ts).
create schema auditoria;
revoke all on schema auditoria from public, anon, authenticated;

create table auditoria.registro (
  id bigint generated always as identity primary key,
  em timestamptz not null default clock_timestamp(),
  quem uuid,                         -- auth.users
  papel text,
  origem text not null,              -- app, servidor ou o usuário do banco
  tabela text not null,
  operacao text not null check (operacao in ('incluiu', 'alterou', 'apagou', 'entrou')),
  chave text,
  antes jsonb,                       -- na alteração, só os campos que mudaram
  depois jsonb
);
create index on auditoria.registro (tabela, id desc);
create index on auditoria.registro (quem, id desc);
create index on auditoria.registro (chave);
create table auditoria.elo (n bigint primary key, registro_id bigint not null unique, hash text not null);
alter table auditoria.registro enable row level security;
alter table auditoria.elo enable row level security;
revoke all on all tables in schema auditoria from public, anon, authenticated;
revoke all on all sequences in schema auditoria from public, anon, authenticated;

create function auditoria.imutavel() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'O registro de auditoria não pode ser alterado nem apagado.' using errcode = '42501'; end $$;
create trigger imutavel before update or delete on auditoria.registro for each row execute function auditoria.imutavel();
create trigger imutavel before update or delete on auditoria.elo for each row execute function auditoria.imutavel();
create trigger sem_esvaziar before truncate on auditoria.registro for each statement execute function auditoria.imutavel();
create trigger sem_esvaziar before truncate on auditoria.elo for each statement execute function auditoria.imutavel();
alter table auditoria.registro enable always trigger imutavel, enable always trigger sem_esvaziar;
alter table auditoria.elo enable always trigger imutavel, enable always trigger sem_esvaziar;

-- O fuso fixo garante o mesmo texto, e o mesmo selo, em qualquer conexão.
create function auditoria.selo(p_anterior text, r auditoria.registro) returns text language sql stable set search_path = '' set timezone = 'UTC' as $$
  select encode(sha256(convert_to(p_anterior || '|' || to_jsonb(r)::text, 'UTF8')), 'hex')
$$;
-- No fim da transação, um registro de cada vez: a corrente segue a ordem em que as mudanças passaram a valer.
create function auditoria.encadeia() returns trigger language plpgsql security definer set search_path = '' as $$
declare u auditoria.elo; r auditoria.registro;
begin
  perform pg_advisory_xact_lock(7300421);
  select * into u from auditoria.elo order by n desc limit 1;
  select * into r from auditoria.registro where id = new.id;
  insert into auditoria.elo values (coalesce(u.n, 0) + 1, new.id, auditoria.selo(coalesce(u.hash, ''), r));
  return null;
end $$;
create constraint trigger encadeia after insert on auditoria.registro deferrable initially deferred for each row execute function auditoria.encadeia();
alter table auditoria.registro enable always trigger encadeia;

-- Dados pessoais não ficam em texto claro no registro, e desenhos longos viram um resumo que ainda prova se mudaram.
create function auditoria.limpa(p_tabela text, p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, case
    when v = 'null'::jsonb then v
    when k in ('documento', 'telefone') then to_jsonb('•••' || right(v #>> '{}', 3))
    when k = 'email' then to_jsonb(left(v #>> '{}', 2) || '•••@' || split_part(v #>> '{}', '@', 2))
    when k = 'endereco' then to_jsonb('•••'::text)
    when k = 'nome' and p_tabela in ('motoristas', 'clientes', 'obra_assinaturas') then to_jsonb(split_part(v #>> '{}', ' ', 1) || case when strpos(v #>> '{}', ' ') > 0 then ' ' || left(split_part(v #>> '{}', ' ', 2), 1) || '.' else '' end)
    when length(v::text) > 1500 then jsonb_build_object('resumo', encode(sha256(convert_to(v::text, 'UTF8')), 'hex'), 'tamanho', length(v::text))
    else v end), '{}'::jsonb) from jsonb_each(p) x(k, v)
$$;
-- Argumentos: as colunas da chave da tabela. Se o registro falhar, a mudança também não vale.
create function auditoria.anota() returns trigger language plpgsql security definer set search_path = '' as $$
declare a jsonb; d jsonb; x jsonb; v_chave text := ''; v_quem uuid := auth.uid(); v_papel text;
begin
  if tg_op <> 'INSERT' then a := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then d := to_jsonb(new); end if;
  x := coalesce(d, a);
  for i in 0 .. tg_nargs - 1 loop v_chave := v_chave || case when i > 0 then ',' else '' end || coalesce(case when tg_argv[i] = 'email' then auditoria.limpa(tg_table_name, jsonb_build_object('email', x -> 'email')) ->> 'email' else x ->> tg_argv[i] end, ''); end loop;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, v) into a from jsonb_each(to_jsonb(old)) o(k, v) where d -> k is distinct from v;
    if a is null then return null; end if;
    select jsonb_object_agg(k, d -> k) into d from jsonb_object_keys(a) k;
  end if;
  if tg_table_name = 'rascunhos' then a := a - 'dados'; d := d - 'dados'; end if;
  select papel::text into v_papel from public.acessos where user_id = v_quem;
  insert into auditoria.registro (quem, papel, origem, tabela, operacao, chave, antes, depois)
    values (v_quem, v_papel, case when v_quem is not null then 'app' else coalesce(nullif(current_setting('role', true), 'none'), session_user::text) end, tg_table_name,
      case tg_op when 'INSERT' then 'incluiu' when 'UPDATE' then 'alterou' else 'apagou' end, v_chave, auditoria.limpa(tg_table_name, a), auditoria.limpa(tg_table_name, d));
  return null;
end $$;

-- Em todas as tabelas do app. Ficam de fora só as que não são ação de ninguém: a fila de avisos e os endereços dos celulares.
create function auditoria.fora() returns text[] language sql immutable set search_path = '' as $$ select array['avisos', 'avisos_config', 'aparelhos', 'eventos'] $$;
do $$ declare t record; begin
  for t in select c.oid, c.relname, (select string_agg(quote_literal(a.attname), ', ' order by k.o) from pg_index i, unnest(i.indkey) with ordinality k(n, o), pg_attribute a where i.indrelid = c.oid and i.indisprimary and a.attrelid = c.oid and a.attnum = k.n) pk
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (auditoria.fora()) loop
    execute format('create trigger zz_auditoria after insert or update or delete on public.%I for each row execute function auditoria.anota(%s)', t.relname, t.pk);
    execute format('alter table public.%I enable always trigger zz_auditoria', t.relname);
  end loop;
end $$;

-- Primeira abertura do app no dia, por pessoa.
create or replace function public.meu_acesso() returns table (papel papel_usuario, motorista_id uuid) language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := privado.meu_id();
begin
  update public.acessos a set user_id = u.id from auth.users u
   where u.id = v_eu and u.email_confirmed_at is not null
     and a.email = lower(u.email) and a.user_id is null;
  insert into auditoria.registro (quem, papel, origem, tabela, operacao) select v_eu, c.papel::text, 'app', 'acessos', 'entrou' from privado.meu_cadastro() c
    where not exists (select 1 from auditoria.registro r where r.quem = v_eu and r.operacao = 'entrou' and (r.em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date);
  return query select c.papel, c.motorista_id from privado.meu_cadastro() c;
end $$;

-- Leitura, só do administrador, do mais novo para o mais antigo. p_antes: continua de onde parou.
create function public.auditoria_ler(p_antes bigint default null, p_quem uuid default null, p_tabela text default null, p_de date default null, p_ate date default null, p_chave text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
    select r.id, r.em, r.quem, r.papel, r.origem, r.tabela, r.operacao, r.chave, r.antes, r.depois, e.n,
      coalesce(m.nome, u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', a.email, u.email) nome
    from auditoria.registro r left join auditoria.elo e on e.registro_id = r.id left join public.acessos a on a.user_id = r.quem left join public.motoristas m on m.id = a.motorista_id left join auth.users u on u.id = r.quem
    where (p_antes is null or r.id < p_antes) and (p_quem is null or r.quem = p_quem) and (p_tabela is null or r.tabela = p_tabela) and (p_chave is null or r.chave = p_chave)
      and (p_de is null or r.em >= p_de::timestamp at time zone 'America/Sao_Paulo') and (p_ate is null or r.em < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
    order by r.id desc limit 60) x), '[]'::jsonb);
end $$;
-- Refaz a conta dos selos, em partes. quebra: o primeiro registro que não confere. soltos: registros sem selo. desligadas: tabelas sem vigia.
create function public.auditoria_conferir(p_de bigint default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ant text := ''; v_n bigint := p_de; x record; v_quebra bigint; v_total bigint;
begin
  if not privado.eh_admin() then raise exception 'Sem acesso' using errcode = '42501'; end if;
  if p_de > 0 then select hash into v_ant from auditoria.elo where n = p_de; if not found then return jsonb_build_object('quebra', p_de, 'ate', p_de, 'total', 0); end if; end if;
  for x in select e.n, e.hash, r from auditoria.elo e left join auditoria.registro r on r.id = e.registro_id where e.n > p_de order by e.n limit 5000 loop
    if x.n <> v_n + 1 or (x.r).id is null or x.hash <> auditoria.selo(v_ant, x.r) then v_quebra := v_n + 1; exit; end if;
    v_ant := x.hash; v_n := x.n;
  end loop;
  select coalesce(max(n), 0) into v_total from auditoria.elo;
  return jsonb_build_object('ate', v_n, 'selo', v_ant, 'total', v_total, 'quebra', v_quebra,
    'soltos', (select count(*) from auditoria.registro r where not exists (select 1 from auditoria.elo e where e.registro_id = r.id)),
    'desligadas', coalesce((select jsonb_agg(c.relname) from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (auditoria.fora())
      and not exists (select 1 from pg_catalog.pg_trigger t where t.tgrelid = c.oid and t.tgname = 'zz_auditoria' and t.tgenabled = 'A')), '[]'::jsonb));
end $$;
-- O selo em uma posição: o aparelho compara com o que guardou da última vez.
create function public.auditoria_selo(p_n bigint default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('n', e.n, 'selo', e.hash) from auditoria.elo e where privado.eh_admin() and (p_n is null or e.n = p_n) order by e.n desc limit 1
$$;
revoke all on all functions in schema auditoria from public, anon, authenticated;
revoke all on function public.auditoria_ler(bigint, uuid, text, date, date, text), public.auditoria_conferir(bigint), public.auditoria_selo(bigint) from public, anon;
grant execute on function public.auditoria_ler(bigint, uuid, text, date, date, text), public.auditoria_conferir(bigint), public.auditoria_selo(bigint) to authenticated;

-- O ponto de partida: quantas linhas cada tabela tinha quando a auditoria começou.
do $$ declare t text; n bigint; begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (auditoria.fora()) order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    insert into auditoria.registro (origem, tabela, operacao, depois) values ('instalação', t, 'incluiu', jsonb_build_object('linhas', n));
  end loop;
end $$;
