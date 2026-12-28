-- Um motorista pode trabalhar com vários caminhões. O vínculo no cadastro é só quem costuma dirigir: em cada viagem se escolhe o par.
drop index atribuicao_motorista_vigente;
create index atribuicao_motorista on atribuicoes (motorista_id) where fim is null;
create or replace function public.atribuir_caminhao(p_caminhao uuid, p_motorista uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then raise exception 'Apenas administradores' using errcode = '42501'; end if;
  if exists (select 1 from public.atribuicoes where caminhao_id = p_caminhao and motorista_id = p_motorista and fim is null) then return; end if;
  update public.atribuicoes set fim = greatest(inicio, current_date) where fim is null and caminhao_id = p_caminhao;
  if p_motorista is not null then insert into public.atribuicoes (caminhao_id, motorista_id) values (p_caminhao, p_motorista); end if;
end $$;

-- Gasto fora de viagem (abastecer na véspera, por exemplo): vale para quem costuma dirigir e para quem tem viagem com o caminhão naqueles dias.
create or replace function privado.dirigia(p_caminhao uuid, p_data date) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.atribuicoes a
    where a.caminhao_id = p_caminhao and a.motorista_id = privado.meu_motorista() and p_data >= a.inicio and (a.fim is null or p_data <= a.fim))
  or exists (select 1 from public.viagens v
    where v.caminhao_id = p_caminhao and v.motorista_id = privado.meu_motorista() and v.status <> 'cancelada'
      and p_data between v.data_saida - 3 and coalesce(v.data_chegada, v.data_saida + v.dias_previstos) + 3)
$$;

-- CLT ou PJ. PJ emite nota e não tem encargos.
alter table motorista_custos add column regime text not null default 'clt';
alter table motorista_custos add constraint motorista_custos_regime check (regime in ('clt', 'pj') and (regime = 'clt' or encargos_pct = 0));

-- Nome e foto da conta Google de quem trabalha no escritório, só para o administrador.
create function public.equipe() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('email', a.email, 'entrou', u.id is not null,
    'nome', coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), 'foto', coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture'))), '[]'::jsonb)
  from public.acessos a left join auth.users u on u.id = a.user_id where a.papel::text <> 'motorista' and privado.eh_admin()
$$;
revoke all on function public.equipe() from public, anon;
grant execute on function public.equipe() to authenticated;

-- Notificações com botão: acao é o texto do botão, e o link já leva para onde a pendência se resolve.
alter table avisos add column acao text;
create or replace function public.avisos_gravar(p_avisos jsonb, p_eventos bigint[]) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos (email, chave, grupo, titulo, corpo, link, urgente, horas, acao)
    select x.email, x.chave, x.grupo, left(x.titulo, 120), left(x.corpo, 400), x.link, x.urgente, x.horas, left(x.acao, 40)
    from jsonb_to_recordset(p_avisos) x(email text, chave text, grupo text, titulo text, corpo text, link text, urgente boolean, horas int, acao text)
    on conflict (email, chave) do nothing;
  update public.eventos set feito_em = now() where id = any (p_eventos);
  delete from public.eventos where feito_em < now() - interval '30 days';
  delete from public.avisos where criado_em < now() - interval '120 days';
end $$;
create or replace function public.avisos_pegar() returns jsonb language sql security definer set search_path = '' as $$
  with pego as (
    update public.avisos set enviado_em = now(), tentativas = tentativas + 1 where id in (
      select id from public.avisos where enviado_em is null and tentativas < 5 and criado_em > now() - make_interval(hours => horas)
        and (urgente or not privado.eh_noite()) order by criado_em for update skip locked)
    returning *)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'titulo', p.titulo, 'corpo', p.corpo, 'link', p.link, 'acao', p.acao, 'urgente', p.urgente, 'horas', p.horas,
    'naolidos', (select count(*) from public.avisos n where n.email = p.email and n.lido_em is null),
    'aparelhos', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', ap.endpoint, 'p256dh', ap.p256dh, 'auth', ap.auth)), '[]') from public.aparelhos ap where ap.user_id = a.user_id)) order by p.criado_em, p.id), '[]')
  from pego p join public.acessos a on a.email = p.email and a.ativo and not p.grupo = any (a.avisos_off)
$$;
create or replace function public.meus_avisos() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('chave', (select publica from public.avisos_config),
    'off', (select to_jsonb(avisos_off) from public.acessos where email = privado.meu_email()),
    'guia', (select guia_visto from public.acessos where email = privado.meu_email()),
    'avisos', coalesce((select jsonb_agg(to_jsonb(x)) from (select id, chave, titulo, corpo, link, criado_em, lido_em from public.avisos where email = privado.meu_email() order by criado_em desc, id limit 60) x), '[]'::jsonb))
  where privado.meu_email() is not null
$$;
