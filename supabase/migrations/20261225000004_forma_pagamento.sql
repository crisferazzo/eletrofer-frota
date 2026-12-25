-- Como o contratante paga o frete. Fica junto do valor: só o administrador vê.
create type forma_pagamento as enum ('cheque', 'pix', 'dinheiro', 'carta_frete');
alter table viagem_fretes add column forma_pagamento forma_pagamento;
