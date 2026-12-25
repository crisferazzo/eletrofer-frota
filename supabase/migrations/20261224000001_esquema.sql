-- Eletrofer Frota: esquema principal
-- Valores sigilosos (salário, frete, custos fixos) ficam em tabelas separadas porque RLS filtra linhas, não colunas.

create type papel_usuario as enum ('admin', 'motorista');
create type status_viagem as enum ('planejada', 'em_andamento', 'concluida', 'cancelada');
create type tipo_lancamento as enum ('combustivel', 'pedagio', 'mecanica', 'pneus', 'outros');

create table motoristas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  cnh_categoria text,
  cnh_validade date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table motorista_custos (
  motorista_id uuid primary key references motoristas on delete cascade,
  salario_mensal numeric(12,2) not null default 0 check (salario_mensal >= 0),
  encargos_pct numeric(5,2) not null default 0 check (encargos_pct >= 0),
  comissao_pct numeric(5,2) not null default 0 check (comissao_pct between 0 and 50),
  diaria numeric(10,2) not null default 0 check (diaria >= 0)
);

-- Quem pode entrar no app. O login só vale se o e-mail verificado estiver aqui.
create table acessos (
  email text primary key check (email = lower(trim(email)) and position('@' in email) > 1),
  papel papel_usuario not null,
  motorista_id uuid unique references motoristas on delete cascade,
  user_id uuid unique references auth.users on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (papel = 'admin' or motorista_id is not null)
);

create table caminhoes (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  modelo text not null,
  ano int check (ano between 1960 and 2100),
  eixos int not null default 3 check (eixos between 2 and 11),
  km_atual int not null default 0 check (km_atual >= 0),
  consumo_kml numeric(5,2) not null check (consumo_kml > 0),
  altura_m numeric(4,2) check (altura_m > 0),
  largura_m numeric(4,2) check (largura_m > 0),
  comprimento_m numeric(5,2) check (comprimento_m > 0),
  peso_kg int check (peso_kg > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table caminhao_custos (
  caminhao_id uuid primary key references caminhoes on delete cascade,
  ipva_anual numeric(12,2) not null default 0 check (ipva_anual >= 0),
  seguro_anual numeric(12,2) not null default 0 check (seguro_anual >= 0),
  outros_anual numeric(12,2) not null default 0 check (outros_anual >= 0),
  pneus_valor_jogo numeric(12,2) not null default 0 check (pneus_valor_jogo >= 0),
  pneus_vida_km int not null default 100000 check (pneus_vida_km > 0),
  manutencao_km numeric(8,4) not null default 0 check (manutencao_km >= 0)
);

create table atribuicoes (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references caminhoes on delete cascade,
  motorista_id uuid not null references motoristas on delete cascade,
  inicio date not null default current_date,
  fim date,
  check (fim is null or fim >= inicio)
);
create unique index atribuicao_caminhao_vigente on atribuicoes (caminhao_id) where fim is null;
create unique index atribuicao_motorista_vigente on atribuicoes (motorista_id) where fim is null;

create table viagens (
  id uuid primary key default gen_random_uuid(),
  numero int generated always as identity,
  caminhao_id uuid not null references caminhoes,
  motorista_id uuid not null references motoristas,
  origem text not null,
  destino text not null,
  carga text,
  status status_viagem not null default 'planejada',
  data_saida date not null,
  data_chegada date,
  dias_previstos int not null default 1 check (dias_previstos between 1 and 90),
  km_previsto int not null check (km_previsto > 0),          -- carregado
  km_vazio int not null default 0 check (km_vazio >= 0),     -- retorno/deslocamento vazio
  pedagio_previsto numeric(10,2) not null default 0 check (pedagio_previsto >= 0),
  km_inicial int check (km_inicial >= 0),
  km_final int,
  criado_em timestamptz not null default now(),
  check (km_final is null or km_final > km_inicial),
  check (data_chegada is null or data_chegada >= data_saida)
);
create index on viagens (motorista_id, status);
create index on viagens (caminhao_id, data_saida);

create table viagem_fretes (
  viagem_id uuid primary key references viagens on delete cascade,
  valor numeric(12,2) not null check (valor >= 0)
);

-- id vem do aparelho: reenviar a fila offline nunca duplica o gasto
create table lancamentos (
  id uuid primary key default gen_random_uuid(),
  caminhao_id uuid not null references caminhoes,
  motorista_id uuid references motoristas,
  viagem_id uuid references viagens on delete set null,
  tipo tipo_lancamento not null,
  data date not null default current_date,
  valor numeric(12,2) not null check (valor > 0),
  litros numeric(8,2) check (litros > 0),
  km int check (km >= 0),
  tanque_cheio boolean not null default false,
  descricao text,
  comprovante text,
  criado_por uuid default auth.uid() references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  check (tipo <> 'combustivel' or litros is not null)
);
create index on lancamentos (caminhao_id, data);
create index on lancamentos (viagem_id);
create index on lancamentos (motorista_id, data);

create table parametros (
  id int primary key default 1 check (id = 1),
  dias_operacao_ano int not null default 264 check (dias_operacao_ano between 1 and 366),
  preco_diesel numeric(6,3) not null default 6.00 check (preco_diesel > 0),
  margem_alvo_pct numeric(5,2) not null default 15 check (margem_alvo_pct between 0 and 45)
);
insert into parametros default values;
