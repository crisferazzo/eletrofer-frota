-- Onde abastecer: os postos da frota, com o preço que cada abastecimento já informa.
create table postos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(trim(nome)) between 2 and 80),
  lat numeric(8,5) check (lat between -90 and 90),
  lon numeric(8,5) check (lon between -180 and 180),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check ((lat is null) = (lon is null))
);
alter table lancamentos add column posto_id uuid references postos on delete set null, add check (posto_id is null or tipo = 'combustivel');
create index on lancamentos (posto_id, data desc) where posto_id is not null;
-- Postos que existem no mapa ao longo da rota escolhida: [[nome, lat, lon], ...]
alter table viagem_rotas add column postos jsonb not null default '[]' check (jsonb_typeof(postos) = 'array' and octet_length(postos::text) < 40000);
-- O que o motorista leu no marcador
alter table caminhoes add column medidor_km int check (medidor_km >= 0), add column medidor_litros numeric(7,1) check (medidor_litros >= 0), add column medidor_em timestamptz;

alter table postos enable row level security;
revoke all on postos from anon, authenticated;
grant select, insert, update, delete on postos to authenticated;
create policy admin_tudo on postos for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
-- O motorista lê os postos só pela função abaixo.

-- O último preço de cada posto, da frota toda. Sem dizer quem abasteceu, quanto gastou ou em que viagem.
-- Preço muito fora do parâmetro é erro de digitação e não entra.
create function privado.lista_postos() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'lat', p.lat, 'lon', p.lon, 'ativo', p.ativo, 'preco', x.preco, 'em', x.data, 'n', coalesce(x.n, 0)) order by p.nome), '[]'::jsonb)
  from public.postos p left join lateral (
    select round(l.valor / l.litros, 3) as preco, l.data, count(*) over () as n from public.lancamentos l, public.parametros q
     where l.posto_id = p.id and l.litros > 0 and l.valor / l.litros between q.preco_diesel * 0.6 and q.preco_diesel * 1.6
     order by l.data desc, l.criado_em desc limit 1) x on true
$$;
create function public.postos_da_frota() returns jsonb language sql stable security definer set search_path = '' as $$
  select privado.lista_postos() where privado.eh_admin() or privado.meu_motorista() is not null
$$;

create function privado.metros(la1 numeric, lo1 numeric, la2 numeric, lo2 numeric) returns double precision language sql immutable set search_path = '' as $$
  select 111195 * sqrt(power((la2 - la1)::float8, 2) + power((lo2 - lo1)::float8 * cos(radians(la1::float8)), 2))
$$;
-- Posto novo digitado pelo motorista. Nomes se repetem pelo Brasil: o que decide é o lugar; sem lugar, o nome.
create function public.resolver_posto(p_id uuid, p_nome text, p_lat numeric default null, p_lon numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; n text := trim(regexp_replace(p_nome, '\s+', ' ', 'g'));
begin
  if not (privado.eh_admin() or privado.meu_motorista() is not null) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  select id into v from public.postos where id = p_id;
  if v is null and p_lat is not null and p_lon is not null then
    select id into v from public.postos where lat is not null and privado.metros(lat, lon, p_lat, p_lon) < 250 order by privado.metros(lat, lon, p_lat, p_lon) limit 1;
  end if;
  if v is null then select id into v from public.postos where lower(nome) = lower(n) and (lat is null or p_lat is null) order by criado_em limit 1; end if;
  if v is null then insert into public.postos (id, nome, lat, lon) values (p_id, n, p_lat, p_lon) returning id into v;
  elsif p_lat is not null and p_lon is not null then update public.postos set lat = p_lat, lon = p_lon where id = v and lat is null; end if;
  return v;
end $$;

create function public.informar_tanque(p_caminhao uuid, p_km int, p_litros numeric) returns void language plpgsql security definer set search_path = '' as $$
declare c public.caminhoes;
begin
  if not (privado.eh_admin() or privado.vejo_caminhao(p_caminhao)) then raise exception 'Caminhão não encontrado' using errcode = '42501'; end if;
  select * into c from public.caminhoes where id = p_caminhao for update;
  if p_km is null or p_km < c.km_atual - 3000 or p_km > c.km_atual + 10000 then raise exception 'Confira o km do painel. O último registro foi %.', c.km_atual; end if;
  if p_litros is null or p_litros < 0 or p_litros > coalesce(c.tanque_litros, 3000) then raise exception 'Confira a quantidade de diesel.'; end if;
  update public.caminhoes set medidor_km = p_km, medidor_litros = p_litros, medidor_em = now(), km_atual = greatest(km_atual, p_km) where id = p_caminhao;
end $$;

revoke all on function privado.lista_postos(), privado.metros(numeric, numeric, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.postos_da_frota(), public.resolver_posto(uuid, text, numeric, numeric), public.informar_tanque(uuid, int, numeric) from public, anon;
grant execute on function public.postos_da_frota(), public.resolver_posto(uuid, text, numeric, numeric), public.informar_tanque(uuid, int, numeric) to authenticated;

-- Novo grupo de avisos do motorista
alter table acessos drop constraint acessos_avisos_off_check;
alter table acessos add constraint acessos_avisos_off_check check (avisos_off <@ array['viagens','dinheiro','oficina','documentos','resumo','lembretes','diesel']);

-- O serviço de avisos passa a enxergar postos e rotas
create or replace function public.avisos_ler(p_segredo text) returns jsonb language sql stable security definer set search_path = '' as $$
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
      'clientes', coalesce((select jsonb_agg(to_jsonb(x)) from public.clientes x), '[]'),
      'documentos', coalesce((select jsonb_agg(to_jsonb(x)) from public.documentos x), '[]'),
      'acertos', coalesce((select jsonb_agg(to_jsonb(x)) from public.acertos x where fechado_em > now() - interval '400 days'), '[]'),
      'oficina', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'caminhao_id', l.caminhao_id, 'prestador_id', l.prestador_id, 'servico_id', l.servico_id, 'data', l.data, 'km', l.km) order by l.data, l.criado_em) from public.lancamentos l where l.prestador_id is not null and l.servico_id is not null), '[]'),
      'postos', privado.lista_postos(),
      'rotas', coalesce((select jsonb_agg(to_jsonb(x)) from public.viagem_rotas x join public.viagens v on v.id = x.viagem_id where v.status in ('planejada', 'em_andamento')), '[]'),
      'parametros', (select to_jsonb(p) from public.parametros p)))
  where exists (select 1 from public.avisos_config where segredo = p_segredo)
$$;
