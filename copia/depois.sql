-- Roda depois da restauração, na mesma transação. O que não vai na cópia: extensões e horários. copia/teste-volta.mjs confere que nenhum horário das migrações faltou.
-- Sem endereço, o banco restaurado não chama o projeto antigo. O roteiro do README diz quando preencher.
update public.avisos_config set url = null, chave_publica_projeto = null;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('avisos-dia', '0 11 * * *', 'select privado.chamar_avisos(true)');
    perform cron.schedule('avisos-pendentes', '*/5 * * * *', 'select privado.retomar_avisos()');
    perform cron.schedule('avisos-tarde', '0 21 * * *', 'select privado.chamar_lembretes()');
    perform cron.schedule('avisos-pagar', '*/5 * * * *', 'select privado.chamar_pagamentos()');
    perform cron.schedule('copia-vigia', '0 13 * * *', 'select privado.vigiar_copia()');
  end if;
end $$;
