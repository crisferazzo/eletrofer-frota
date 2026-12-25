-- Rode UMA vez no SQL Editor, trocando pelo e-mail do administrador da frota.
insert into public.acessos (email, papel) values (lower('SEU-EMAIL@exemplo.com'), 'admin');
