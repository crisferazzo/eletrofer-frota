-- Aparência do caminhão, só para o desenho nas telas. Vazio: branco, carga seca e cabine deduzida do modelo.
alter table caminhoes
  add column cor text check (cor ~ '^#[0-9a-f]{6}$'),
  add column carroceria text check (carroceria in ('carga_seca', 'prancha', 'guindaste', 'bau', 'sider', 'graneleiro', 'basculante', 'tanque', 'cavalo')),
  add column cabine text check (cabine in ('leve', 'media', 'alta', 'bicuda'));
