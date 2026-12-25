-- O portão das Edge Functions pede a chave do projeto. É a chave pública, a mesma que vai no app; quem autoriza de fato é o segredo.
alter table avisos_config add column chave_publica_projeto text;
update avisos_config set chave_publica_projeto = 'sb_publishable_ZFzpHngHGucyIotnV8SJnw_n3ZD4MCD' where url is not null;
create or replace function privado.chamar_avisos(p_dia boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c public.avisos_config;
begin
  select * into c from public.avisos_config;
  if c.url is null then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('dia', p_dia), headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', c.chave_publica_projeto, 'x-segredo', c.segredo), timeout_milliseconds := 30000);
exception when others then raise warning 'avisos: %', sqlerrm;
end $$;
