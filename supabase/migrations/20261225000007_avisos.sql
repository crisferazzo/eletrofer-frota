-- Notificações no celular. Os gatilhos só anotam o que aconteceu; a Edge Function "avisos" escreve o texto e envia.
create table eventos (
  id bigint generated always as identity primary key,
  tipo text not null,
  ref uuid,
  motorista_id uuid,
  autor uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  feito_em timestamptz
);
create index on eventos (id) where feito_em is null;

create table avisos (
  id uuid primary key default gen_random_uuid(),
  email text not null references acessos on update cascade on delete cascade,
  chave text not null,                                    -- o mesmo aviso nunca chega duas vezes
  grupo text not null default '',
  titulo text not null,
  corpo text not null,
  link text not null default '/',
  urgente boolean not null default false,                 -- chega também de madrugada
  horas int not null default 72,                          -- depois disso não é mais entregue
  criado_em timestamptz not null default now(),
  lido_em timestamptz,
  enviado_em timestamptz,
  tentativas int not null default 0,
  unique (email, chave)
);
create index on avisos (email, criado_em desc);
create index on avisos (criado_em) where enviado_em is null;

-- Um registro por celular ou navegador. Só aceita os serviços de notificação dos navegadores, para o servidor nunca chamar outro endereço.
create table aparelhos (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9-]+\.google\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id uuid not null references auth.users on delete cascade,
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 40),
  criado_em timestamptz not null default now()
);
create index on aparelhos (user_id);

-- O par de chaves nasce na própria função, no primeiro uso, e a senha entre o banco e a função nasce aqui. Ninguém precisa copiar nada.
create table avisos_config (
  id int primary key default 1 check (id = 1),
  url text,
  segredo text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  publica text,
  privada text
);
insert into avisos_config (url) values ('https://djdxqinuxlapdsekjmps.supabase.co/functions/v1/avisos');

alter table acessos add column avisos_off text[] not null default '{}' check (avisos_off <@ array['viagens','dinheiro','oficina','documentos','resumo','lembretes']);

do $$ declare t text; begin
  foreach t in array array['eventos','avisos','aparelhos','avisos_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t); -- só pelas funções abaixo
  end loop;
end $$;

-- Anotar nunca pode derrubar a viagem ou o gasto que está sendo salvo.
create function privado.anota(p_tipo text, p_ref uuid, p_motorista uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.eventos (tipo, ref, motorista_id) values (p_tipo, p_ref, p_motorista);
exception when others then raise warning 'evento %: %', p_tipo, sqlerrm;
end $$;

create function privado.ev_viagem() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'planejada' then perform privado.anota('viagem_nova', new.id, new.motorista_id); end if;
  elsif new.status <> old.status then
    if new.status = 'em_andamento' then perform privado.anota('viagem_iniciada', new.id, new.motorista_id);
    elsif new.status = 'concluida' then perform privado.anota('viagem_concluida', new.id, new.motorista_id);
    elsif new.status = 'cancelada' then perform privado.anota('viagem_cancelada', new.id, old.motorista_id); end if;
  elsif new.status in ('planejada', 'em_andamento') then
    if new.motorista_id <> old.motorista_id then
      perform privado.anota('viagem_cancelada', new.id, old.motorista_id);
      perform privado.anota('viagem_nova', new.id, new.motorista_id);
    elsif (new.origem, new.destino, new.data_saida, new.caminhao_id) is distinct from (old.origem, old.destino, old.data_saida, old.caminhao_id) then
      perform privado.anota('viagem_alterada', new.id, new.motorista_id);
    end if;
  end if;
  return null;
end $$;
create function privado.ev_lancamento() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.anota('gasto', new.id, new.motorista_id); return null; end $$;
create function privado.ev_adiantamento() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.anota('adiantamento', new.id, null); return null; end $$;
create function privado.ev_frete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.visivel_motorista and (tg_op = 'INSERT' or not old.visivel_motorista) then perform privado.anota('frete_liberado', new.id, null); end if;
  return null;
end $$;
create function privado.ev_atribuicao() returns trigger language plpgsql security definer set search_path = '' as $$
begin if new.fim is null then perform privado.anota('caminhao', new.id, new.motorista_id); end if; return null; end $$;
create trigger ev after insert or update on viagens for each row execute function privado.ev_viagem();
create trigger ev after insert on lancamentos for each row execute function privado.ev_lancamento();
create trigger ev after insert on adiantamentos for each row execute function privado.ev_adiantamento();
create trigger ev after insert or update on viagem_fretes for each row execute function privado.ev_frete();
create trigger ev after insert on atribuicoes for each row execute function privado.ev_atribuicao();

-- Chama a Edge Function. Se ela estiver fora, o evento fica guardado e a rotina de 5 minutos tenta de novo.
create function privado.chamar_avisos(p_dia boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c public.avisos_config;
begin
  select * into c from public.avisos_config;
  if c.url is null then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('dia', p_dia), headers := jsonb_build_object('Content-Type', 'application/json', 'x-segredo', c.segredo), timeout_milliseconds := 30000);
exception when others then raise warning 'avisos: %', sqlerrm;
end $$;
create function privado.eh_noite() returns boolean language sql stable set search_path = '' as $$
  select extract(hour from now() at time zone 'America/Sao_Paulo') not between 6 and 20
$$;
create function privado.retomar_avisos() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.eventos where feito_em is null) or exists (select 1 from public.avisos
      where enviado_em is null and tentativas < 5 and criado_em > now() - make_interval(hours => horas) and (urgente or not privado.eh_noite()))
    then perform privado.chamar_avisos(false); end if;
end $$;
create function privado.ev_novo() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform privado.chamar_avisos(false); return null; end $$;
create trigger enviar after insert on eventos for each statement execute function privado.ev_novo();

-- Do aplicativo ------------------------------------------------------------------------------------------------------
create function privado.meu_email() returns text language sql stable security definer set search_path = '' as $$
  select email from public.acessos where user_id = auth.uid() and ativo
$$;
create function public.meus_avisos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('chave', (select publica from public.avisos_config),
    'off', (select to_jsonb(avisos_off) from public.acessos where email = privado.meu_email()),
    'avisos', coalesce((select jsonb_agg(to_jsonb(x)) from (select id, titulo, corpo, link, criado_em, lido_em from public.avisos where email = privado.meu_email() order by criado_em desc, id limit 60) x), '[]'::jsonb))
  where privado.meu_email() is not null
$$;
create function public.ler_avisos() returns void language sql security definer set search_path = '' as $$
  update public.avisos set lido_em = now() where email = privado.meu_email() and lido_em is null
$$;
create function public.silenciar_avisos(p_grupos text[]) returns void language sql security definer set search_path = '' as $$
  update public.acessos set avisos_off = p_grupos where email = privado.meu_email()
$$;
-- O mesmo celular pode trocar de usuário: passa a ser de quem entrou por último.
create function public.registrar_aparelho(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = '' as $$
declare v_antes uuid;
begin
  if privado.meu_email() is null then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select user_id into v_antes from public.aparelhos where endpoint = p_endpoint;
  insert into public.aparelhos (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  if v_antes is distinct from auth.uid() then perform privado.anota('ligado', null, null); end if;
end $$;
create function public.remover_aparelho(p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from public.aparelhos where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Do servidor (Edge Function) ------------------------------------------------------------------------------------------
-- Sem a senha certa devolve nulo, antes de ler qualquer dado.
create function public.avisos_ler(p_segredo text) returns jsonb language sql stable security definer set search_path = '' as $$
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
      'lancamentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.lancamentos x where data > current_date - 400), '[]'),
      'prestadores', coalesce((select jsonb_agg(to_jsonb(x)) from public.prestadores x), '[]'),
      'servicos', coalesce((select jsonb_agg(to_jsonb(x)) from public.servicos x), '[]'),
      'oficina', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em) from public.lancamentos l where l.prestador_id is not null and l.servico_id is not null), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;
-- Vale o primeiro par gravado, mesmo se duas chamadas chegarem juntas.
create function public.avisos_chaves(p_publica text, p_privada text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.avisos_config set publica = p_publica, privada = p_privada where publica is null;
  return (select jsonb_build_object('publica', publica, 'privada', privada) from public.avisos_config);
end $$;
create function public.avisos_gravar(p_avisos jsonb, p_eventos bigint[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos (email, chave, grupo, titulo, corpo, link, urgente, horas)
    select x.email, x.chave, x.grupo, left(x.titulo, 120), left(x.corpo, 400), x.link, x.urgente, x.horas
    from jsonb_to_recordset(p_avisos) x(email text, chave text, grupo text, titulo text, corpo text, link text, urgente boolean, horas int)
    on conflict (email, chave) do nothing;
  update public.eventos set feito_em = now() where id = any (p_eventos);
  delete from public.eventos where feito_em < now() - interval '30 days';
  delete from public.avisos where criado_em < now() - interval '120 days';
end $$;
-- Reserva o que vai sair agora: duas chamadas ao mesmo tempo não mandam em dobro. Grupo silenciado fica na lista do app, sem tocar o celular.
create function public.avisos_pegar() returns jsonb language sql security definer set search_path = '' as $$
  with pego as (
    update public.avisos set enviado_em = now(), tentativas = tentativas + 1 where id in (
      select id from public.avisos where enviado_em is null and tentativas < 5 and criado_em > now() - make_interval(hours => horas)
        and (urgente or not privado.eh_noite()) order by criado_em for update skip locked)
    returning *)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'titulo', p.titulo, 'corpo', p.corpo, 'link', p.link, 'urgente', p.urgente, 'horas', p.horas,
    'naolidos', (select count(*) from public.avisos n where n.email = p.email and n.lido_em is null),
    'aparelhos', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', ap.endpoint, 'p256dh', ap.p256dh, 'auth', ap.auth)), '[]') from public.aparelhos ap where ap.user_id = a.user_id)) order by p.criado_em, p.id), '[]')
  from pego p join public.acessos a on a.email = p.email and a.ativo and not p.grupo = any (a.avisos_off)
$$;
create function public.avisos_falhou(p_ids uuid[], p_mortos text[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.avisos set enviado_em = null where id = any (p_ids);
  delete from public.aparelhos where endpoint = any (p_mortos);
end $$;

revoke all on all functions in schema privado from public, anon;
revoke execute on function privado.anota(text, uuid, uuid), privado.chamar_avisos(boolean), privado.retomar_avisos() from authenticated;
revoke execute on function public.meus_avisos(), public.ler_avisos(), public.silenciar_avisos(text[]), public.registrar_aparelho(text, text, text), public.remover_aparelho(text) from public, anon;
grant execute on function public.meus_avisos(), public.ler_avisos(), public.silenciar_avisos(text[]), public.registrar_aparelho(text, text, text), public.remover_aparelho(text) to authenticated;
revoke execute on function public.avisos_ler(text), public.avisos_chaves(text, text), public.avisos_gravar(jsonb, bigint[]), public.avisos_pegar(), public.avisos_falhou(uuid[], text[]) from public, anon, authenticated;
grant execute on function public.avisos_ler(text), public.avisos_chaves(text, text), public.avisos_gravar(jsonb, bigint[]), public.avisos_pegar(), public.avisos_falhou(uuid[], text[]) to service_role;

-- Chamadas de rede e agendamento só existem no Supabase; nos testes locais este trecho não roda.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('avisos-dia', '0 11 * * *', 'select privado.chamar_avisos(true)');        -- 8h em Brasília
    perform cron.schedule('avisos-pendentes', '*/5 * * * *', 'select privado.retomar_avisos()');
  end if;
end $$;
