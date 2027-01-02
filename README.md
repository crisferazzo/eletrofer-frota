# Eletrofer Frota

PWA de gestão de frota. Responde a uma pergunta: **o frete pagou a viagem?**

- **Administrador:** painel, viagens, dinheiro (receber, pagar, acertos, previsão, clientes), simulador que vira proposta, caminhões, motoristas, oficinas, postos e ajustes. Cada um escolhe seus painéis em Ajustes (padrão: Saldo e Decisões).
- **Atendimento:** capta fretes (abre em Captar: caminhões voltando vazios ou parados, clientes para procurar, cotação com o piso da ANTT) e tem tudo do administrador que não é financeiro: viagens, obras, clientes, caminhões, máquinas, equipe, depósitos, troca de óleo, oficinas e postos. Vê o valor dos fretes, mas não custos, lucro, comissão, recebimentos, gastos, adiantamentos, acertos, ajustes nem auditoria. O administrador inclui em Ajustes, onde também pode tornar a pessoa administradora ou desfazer isso. Regras no banco (migrações 14 e 19, `tests/atendimento.test.ts`): lê fretes por `atendimento_fretes()`, sem o que já foi recebido, e grava por `atendimento_salvar_viagem()`, que não aceita mudar viagem concluída, trocar motorista depois da saída nem alterar frete com pagamento.
- **Motorista (celular):** iniciar e concluir viagem, ver as cargas e os adiantamentos, lançar gastos com foto (funciona sem sinal) e corrigi-los em até 24 horas, conferir o acerto, ver a rota no mapa e onde abastecer mais barato.
- No computador (janela de 960 px ou mais), o administrador usa a versão web: menu lateral com todas as telas, busca com Ctrl K, indicadores, tabelas que ordenam e filtram, e formulários em uma gaveta à direita. O código fica em `src/web.tsx` e `src/web.css`, que só vale a partir dessa largura. No celular e para o motorista nada muda.
- Janelas: cada uma nasce do item tocado e volta para ele (`src/movimento.ts`). Toda animação dura menos de 1/3 de segundo; quem desativa animações no aparelho não as vê.
- Mensagens flutuantes (`src/flutuante.tsx`): verde salta e brilha (feito), amarela balança (falta algo, como enviar quando houver sinal), vermelha treme (não foi feito). Aparecem por cima das janelas.
- Modo de demonstração: no menu do avatar, troca a tela inteira por dados fictícios (`src/dados/demo.ts`), que não falam com o Supabase. Fica ligado ao reabrir o app, com uma faixa laranja no topo, até a pessoa desligar.
- Nova viagem: as cidades são sugeridas ao digitar (`src/dados/cidades.ts`, IBGE). Com saída e destino, o app copia km, pedágio e dias da última viagem igual ou calcula pela rota mais barata.
- No primeiro acesso, um guia explica o app. Depois ele fica no menu do avatar, em Como usar o app. Os ícones (i) explicam os termos (`src/ajuda.tsx`).

React + TypeScript + Vite no Cloudflare; Supabase para login, banco, fotos, notificações e a função de rotas.

## Rodar

    npm install
    npm run dev:demo   # demonstração, sem servidor (precisa de VITE_DEMO=1 em .env.demo.local)
    npm test           # cálculo, permissões do banco (Postgres local) e fila offline

## Colocar no ar

1. **Banco: feito em 25/12/2026.** Para recriar em outro projeto, rode `supabase/instalar.sql` no SQL Editor (não rode de novo neste). Atualizações: rode só o arquivo novo de `supabase/migrations`. **Migrações 22, 23 e 24 rodadas em 29/12/2026** (faixas plausíveis, propostas guardadas, pagamentos e notas fiscais), com a função `avisos` publicada junto. Migração 25 (multas) rodada em 30/12/2026, com a função `avisos` publicada junto. Migração 26 (gasto sem caminhão nem máquina) rodada em 02/01/2027, com a função `avisos` publicada junto. Migração 27 (cópia de segurança) rodada em 02/01/2027, com a função `copia` publicada junto. O teste `tests/instalar.test.ts` confere que o arquivo tem todas as migrações.
2. **Administradores: feito.** Os demais são cadastrados pelo app.
3. **Publicação: feito em 02/01/2027.** Cada envio para `main` testa e publica em https://frota.grupoeletrofer.com (Cloudflare, Worker `eletrofer-frota`, só arquivos estáticos; `wrangler.jsonc`). No Cloudflare: build `npm test && npm run build`, publicação `npx wrangler deploy`, e "Sempre usar HTTPS" ligado no domínio. Os valores públicos do build ficam em `.env.production`. O GitHub Actions só testa; o endereço antigo no GitHub Pages foi desligado.
4. **Endereço do app: feito.** Está em *Authentication > URL Configuration > Site URL* do Supabase.
5. **Login Google.** No Google Cloud, crie um cliente OAuth do tipo *Web application*. Origem: o domínio do app. Redirecionamento: copie da tela *Authentication > Providers > Google* do Supabase. Cole lá o Client ID e o Secret.
6. **Código por e-mail.** O Supabase só libera esta edição depois do SMTP próprio (passo 7). Em *Authentication > Email Templates*, inclua `<p>Seu código: {{ .Token }}</p>` em **Magic link** e em **Confirm sign up** (usado no primeiro acesso).
7. **Envio de e-mails (obrigatório).** O serviço padrão do Supabase só envia 2 mensagens por hora e só para membros da organização. Configure um SMTP próprio em *Authentication > SMTP*.
8. **Rotas e postos.** Crie uma conta gratuita em https://account.heigit.org/signup (openrouteservice), copie a chave e salve em *Edge Functions > Secrets* com o nome `ORS_API_KEY`. Nada mais: a função `rotas` já está publicada. Para refazer: `npm run funcao` e `npx supabase functions deploy rotas`.
   **Alertas de trânsito (opcional).** Desligados até existir o segredo `TOMTOM_API_KEY`. Antes, peça à TomTom a confirmação por escrito de que o plano gratuito vale para o uso interno da empresa. A resposta dela não pode ser guardada: só passa pela função até a tela.

9. **Notificações.** **Feito em 25/12/2026.** Para refazer, rode as migrações 7 e 8 e publique a função: `npm run funcao` e `npx supabase functions deploy avisos`. Sem senha para copiar: a função cria as próprias chaves no primeiro uso. Em outro projeto, troque o endereço e a chave pública: `update avisos_config set url = 'https://SEU-PROJETO.supabase.co/functions/v1/avisos', chave_publica_projeto = 'sb_publishable_...'`.

10. **Segurança (migração 13).** **Feito em 25/12/2026:** migração, funções `avisos` e `rotas` e o gancho *Authentication > Hooks > Before User Created* com `public.so_cadastrados`, que só cria conta para quem o administrador cadastrou. Em outro projeto, rode a migração antes de publicar as funções e mantenha a confirmação de e-mail ligada em *Authentication > Sign In / Providers > Email*.

Os cabeçalhos de segurança e de cache ficam em `public/_headers`, e a página de endereço inexistente, em `public/404.html`.

## Página de ajuda

https://frota.grupoeletrofer.com/suporte, na pasta `public/suporte` desde 02/01/2027 (antes, no repositório `eletrofer-frota-suporte`). Sai junto com o app, a cada envio para `main`, e fica fora do modo sem sinal (`vite.config.ts`).

- `index.html`: os textos, uma página por perfil. Para mudar um texto, edite aqui.
- `cenas.js` e `img/`: as fotos das animações, tiradas do app com dados fictícios.
- `app.js` e `estilo.css`: animações e aparência.

## Cópia de segurança

Todo dia, às 3h17, o GitHub Actions (`.github/workflows/copia.yml`) copia o banco e os arquivos do Supabase para o Cloudflare R2. O código fica em `copia/`. Continua valendo se o Supabase passar para o plano pago, que não copia os arquivos.

- **Banco:** 30 cópias diárias (`diarias/`) e 12 mensais (`mensais/`). Vão os dados do app, a auditoria e as contas de acesso. Sessões abertas não vão.
- **Arquivos** (comprovantes, notas, selfies): só os novos a cada dia, para não gastar o tráfego do Supabase. O que for apagado no app sai da cópia 365 dias depois.
- **Criptografia:** tudo é fechado antes de sair do GitHub, no formato [age](https://age-encryption.org). O GitHub tem só a chave pública, que fecha e não abre. **Sem a chave privada, as cópias não abrem.**
- **Acesso:** a rotina usa um usuário do banco que só lê (`copia`, migração 27) e a função `copia`, que só dá endereço de leitura. O repositório é público, então o registro da rotina não mostra nome, quantidade nem dado.
- **Se falhar:** o GitHub manda e-mail para quem alterou o horário por último. Depois de 48 horas sem cópia completa, os administradores recebem um aviso no app, mesmo que a rotina nem tenha rodado. O GitHub desliga a rotina após 60 dias sem atividade no repositório; para religar, *Actions > Cópia de segurança > Enable workflow*.
- **Limite grátis do R2:** 10 GB. Perto de 9 GB, a rotina copia, mas termina com falha para alguém olhar.

### Ligar (uma vez)

Feito em 02/01/2027; refaça em um projeto novo. Nenhum valor abaixo vai para o código, para mensagem ou para print.

1. **Chave.** Em `copia/`: `npm ci` e `npm run chave`. O arquivo `chave-copia-eletrofer.txt` fica na sua pasta de usuário: guarde em dois lugares seguros, como um cofre de senhas e um pen drive.
2. **R2.** No Cloudflare, em *R2 Object Storage*, ative a assinatura (até 10 GB é grátis; acima disso, cobra) e crie o balde `eletrofer-copias`, sem acesso público. Nas configurações do balde:

   | Pasta (prefixo) | Apagar depois de (*Object lifecycle rules*) | Travar por (*Bucket lock rules*) |
   |---|---|---|
   | `diarias/` | 30 dias | 30 dias |
   | `mensais/` | 365 dias | 365 dias |
   | `arquivos/` | não criar regra | 365 dias |

   Em *Manage API Tokens*, crie um token *Object Read & Write* só para esse balde.
3. **Supabase.** Rode a migração 27 no SQL Editor e publique a função: `npx supabase functions deploy copia`. Copie o endereço em *Connect > Session pooler* e rode, em `copia/`, `npm run senha -- "ENDEREÇO"`. O endereço com a senha nova fica em `senha-copia-eletrofer.txt`, na sua pasta de usuário. Cole no SQL Editor o comando que aparece na tela e confira com `npm run senha -- conferir`. Não escreva a senha no SQL Editor: o banco grava esses comandos nos registros, e por isso o programa manda só a versão embaralhada.
4. **GitHub.** Em *Settings > Environments*, crie `copia` e, em *Deployment branches*, libere só a `main`. Cadastre nele:

   | Nome | Tipo | Valor |
   |---|---|---|
   | `COPIA_BANCO_URL` | segredo | a linha que começa com `postgresql://` no arquivo do passo 3 |
   | `R2_CONTA` | segredo | ID da conta do Cloudflare |
   | `R2_CHAVE_ID` e `R2_CHAVE_SECRETA` | segredos | as do token do passo 2 |
   | `COPIA_CHAVE_PUBLICA` | variável | a que começa com `age1`, do passo 1 |
5. **Primeira cópia.** Depois do envio para a `main`: *Actions > Cópia de segurança > Run workflow*. O aviso de 48 horas passa a valer a partir dela.

### Restaurar

Precisa de Node, PostgreSQL 18, a chave privada e um token do R2 (*Object Read only* basta). Em `copia/`, rode `npm ci`. O programa pede os valores que faltarem, sem mostrar na tela.

**Recuperar algo apagado por engano**

1. `npm run restaurar -- listar` e depois `npm run restaurar -- baixar diarias/AAAA-MM-DDTHHhMM`. Sem nome, baixa a mais nova. A cópia aberta fica em `copia-eletrofer`, na sua pasta de usuário.
2. Veja uma tabela: `pg_restore --data-only --schema=public --table=viagens --file=viagens.txt ARQUIVO.dump`. Lance de novo pelo app, para a auditoria registrar.
3. Arquivos: `npm run restaurar -- arquivos ARQUIVO.dump C:\pasta` grava todos em uma pasta fora do repositório.

**Voltar tudo em um projeto novo** (o banco se perdeu ou o projeto foi apagado)

1. Baixe a cópia, como acima.
2. Crie um projeto vazio no Supabase, na mesma região. Não rode `instalar.sql`: a cópia já traz tabelas, regras e funções.
3. `npm run restaurar -- banco ARQUIVO.dump`, com o endereço *Session pooler* do projeto **novo** (usuário `postgres`). É tudo ou nada, e recusa um banco que não esteja vazio.
4. `npm run restaurar -- arquivos ARQUIVO.dump`, com o endereço e a chave secreta do projeto novo.
5. Publique as funções `avisos`, `rotas` e `copia` (com o novo `project_id` em `supabase/config.toml`) e cadastre de novo `ORS_API_KEY`.
6. Religue os avisos: `update avisos_config set url = 'https://PROJETO.supabase.co/functions/v1/avisos', chave_publica_projeto = 'sb_publishable_...'`.
7. Refaça no painel o que não fica no banco: Site URL, Google, modelos de e-mail, SMTP e o gancho `public.so_cadastrados` (passos 4 a 7 e 10 de *Colocar no ar*).
8. Troque o endereço e a chave pública em `.env.production` e em `.github/workflows/publicar.yml`, e publique.
9. Crie outra senha para o usuário `copia` e atualize `COPIA_BANCO_URL`.
10. Confira no app: últimas viagens, um comprovante, uma nota e a Auditoria, que precisa aparecer sem quebra.

Ao terminar, apague a pasta `copia-eletrofer`: ali os dados pessoais estão abertos.

**Ensaio.** Em `copia/`, `npm test` cria um Postgres temporário com dados fictícios, copia, criptografa, restaura em outro banco e compara tabelas, permissões, gatilhos e auditoria. Passou em 02/01/2027. Falta ensaiar com um projeto do Supabase de verdade.

## Segurança

O aplicativo é público e a chave também: quem protege os dados é o banco. Toda regra importante precisa existir lá, porque um motorista pode chamar a API sem passar pelas telas. `tests/seguranca.test.ts` repete os ataques já conhecidos.

- **Quem é quem:** só vale sessão aberta por código ou Google. Sessão com senha não enxerga nada, e trocar o e-mail da conta derruba o acesso.
- **Limites por pessoa e por dia** (`privado.usos`): 80 cálculos de rota, 80 buscas de postos, 200 consultas de trânsito, 60 cadastros (postos, oficinas e serviços, só motorista) e 200 gastos (só motorista). Para mudar, edite `usar_rotas`, `limita_cadastro` e `guarda_lancamento` em uma nova migração.
- **Política de conteúdo** (`vite.config.ts`): a página só fala com os endereços listados ali. Um serviço novo precisa entrar na lista.
- **Versões travadas:** as Actions usam o código do commit, e as funções usam a versão do `package-lock.json`. `overrides`, no `package.json`, corrige alertas de ferramentas de build; remova quando `vite-plugin-pwa` e `potrace` se atualizarem.

## Como o custo é calculado

A regra está em `src/dominio/custos.ts`, usada por todas as telas.

| Grupo | Conta |
|---|---|
| Combustível | km rodados (com o vazio) ÷ média real do caminhão × preço dos últimos 5 abastecimentos |
| Pedágio e despesas | lançado pelo motorista; se faltar, o previsto pelo app (rota ou o que a frota já pagou no caminho), com aviso. Ninguém digita a previsão, só no Simulador. O vale-pedágio abate só o pedágio |
| Motorista | CLT: (salário + encargos); PJ: valor do contrato, sem encargos. × 12 ÷ dias de operação × dias da viagem + diária + comissão |
| Pneus e mecânica | reserva por km. As notas da oficina são comparadas com a reserva em Caminhões, sem somar duas vezes |
| IPVA, seguro e fixos | valor anual ÷ dias de operação × dias da viagem |
| Financiamento | parcela (valor total ÷ número de parcelas) × 12 ÷ dias de operação × dias da viagem, só enquanto houver parcelas |

## Hora-máquina

Em Serviços ficam os dois tipos de trabalho: **Fretes** (caminhão, km) e **Obras** (máquina, horímetro). Uma obra tem cliente, local e uma ou mais máquinas, cada uma com operador, valor da hora, mínimo de horas e transporte.

- **Operador** é a mesma ficha do motorista, com a marca do que a pessoa faz (`dirige`, `opera`). Quem faz as duas coisas usa um acesso só. Ele vê as próprias obras, nunca os valores (`obra_valores`, `maquina_valores`).
- **Dia:** o operador lê o horímetro ao começar e ao encerrar (`comecar_dia`, `encerrar_dia`), com ou sem sinal. Só o administrador corrige.
- **A cobrar** = o maior entre horas trabalhadas e mínimo combinado × valor da hora + transporte. Espera do cliente só entra se a obra estiver marcada assim; chuva e quebra nunca. A conta está em `src/dominio/obras.ts`.
- **Ficha assinada:** ao encerrar o dia, o cliente confere as horas e assina o termo em uma tela cheia, só com a linha de apoio (que não é gravada) (`assinar_dias`, também sem sinal). A selfie de quem assina é obrigatória: o banco recusa a assinatura sem a foto, que só o escritório e o operador do dia veem. Guarda o nome, o desenho e as horas que a pessoa viu; se o dia for corrigido depois, o app pede outra assinatura. O texto do termo tem versão, em `src/dominio/ficha.ts`: para mudar, crie uma nova.
- **Cliente e conclusão:** a obra só é criada com cliente e CPF ou CNPJ, e só é concluída com a assinatura e a selfie dele em todos os dias. A regra está no banco (`guarda_obra_cliente`) e em `impedeConcluir`. Uma assinatura cobre todos os dias pendentes do operador na obra.
- **Medição:** junta os dias ainda não cobrados e vira PDF (`fechar_medicao`). O dia medido fica travado; `reabrir_medicao` desfaz só a última, sem recebimento. O mínimo cobrado antes é abatido das horas seguintes.
- **Nota promissória:** sai em PDF para assinar à caneta. Precisa do nome e do CNPJ da empresa, em Ajustes.
- **Resultado da obra** = cobrado − diesel − operador − reserva de manutenção por hora − outros gastos (`src/dominio/medicao.ts`). Entra no Painel e em Dinheiro.
- **Rascunhos:** frete e obra em preenchimento são guardados sozinhos (`src/rascunho.tsx`, tabela `rascunhos`), e cada um vê só os seus. Máquina marcada como `rascunho` tem só o nome e não entra em obra até alguém completar.

## Motoristas e caminhões

Cada viagem tem o seu motorista e o seu caminhão. "Quem costuma dirigir", no cadastro do caminhão, é só a sugestão da próxima viagem: uma pessoa pode ter vários caminhões. O motorista vê os caminhões dele e os das viagens programadas.

Em Motoristas, segurar o dedo em uma linha abre Bloquear, WhatsApp e Ligar em volta do dedo; deslizar e soltar escolhe (`src/segurar.tsx`). No computador, botão direito.

## Ficha de viagem

Uma viagem pode ter vários fretes, cada um com peso, R$/t, vale-pedágio, forma de pagamento e quem recebeu. Com peso e R$/t, o total é a multiplicação.

Acerto do motorista = comissão + diárias + gastos que ele pagou - adiantamentos - fretes que ele recebeu. A comissão é sobre o frete **bruto**, sem o vale-pedágio (confirmado pela empresa; a conta está em `acertar` e `calcular`, em `src/dominio/custos.ts`).

O valor de cada frete nasce oculto do motorista. O administrador libera um a um. A regra está no banco (`minhas_cargas`): sem liberação, o valor nem chega ao aparelho.

## Dinheiro

As contas estão em `src/dominio/dinheiro.ts`.

- **A receber:** cada frete tem cliente e vencimento. Sem data, vale a chegada mais o prazo do cliente.
- **Gastos** (`src/telas/lancar.tsx`): o administrador lança, corrige e apaga qualquer gasto de caminhão ou de máquina, inclusive seguro, IPVA e multa. Seguro e IPVA entram nas contas, mas não no custo por viagem, que já usa o valor anual do cadastro.
- **Forma de pagamento:** obrigatória em todo gasto novo (boleto, PIX, cheque, transferência, dinheiro, cartão ou tag). Os antigos aparecem como "Falta a forma".
- **Nota fiscal:** foto, PDF ou XML em qualquer gasto, só para administradores (tabela `notas_fiscais`, bucket privado `notas`, até 10 MB). O XML é lido no aparelho (`src/dominio/nota.ts`): número, chave e valor, com aviso se o valor for outro.
- **A pagar** (`src/dominio/pagar.ts`): contas a prazo e parcelas de financiamento, por período e por forma, com PDF e planilha.
- **Fim de semana e feriado:** "Hoje" vai até a véspera do próximo dia útil. Os feriados nacionais, o Carnaval e Corpus Christi são calculados (`src/dominio/feriados.ts`); os da cidade ficam em Ajustes.
- **Compras a prazo:** com baixa. Gastos fora do padrão aparecem para conferir: repetido, acima do tanque ou diesel com preço distante do normal.
- **Acerto:** ao fechar, os valores ficam congelados. O motorista confirma ou discorda pelo app, e o recibo sai em PDF. Enquanto o acerto está fechado, os gastos e fretes da viagem não mudam; para corrigir, reabra.
- **Previsão de 30 dias:** saldo informado + fretes a vencer - contas, parcelas, salários e viagens planejadas. Frete atrasado fica de fora.
- **Perguntas em português** (`src/dominio/perguntas.ts`): regras próprias, no aparelho. Sem custo por uso e sem enviar dados para fora.

## Piso da ANTT

Fica em `src/dominio/piso.ts`: Portaria SUROC 22/2026, em vigor desde 30/09/2026, com a conta da Resolução 5.867/2020 (km × CCD + CC, Tabela A). O pedágio vai por fora. **A tabela muda pelo menos duas vezes por ano e quando o diesel varia mais de 5%: confira em anttlegis.antt.gov.br e atualize o arquivo.**

## Notificações

Regras e textos ficam em `src/dominio/avisos.ts`; o ícone e o botão de ação de cada tipo, em `src/dominio/acoes.ts`. O banco anota o que aconteceu (`eventos`), a função `avisos` escreve e envia, e o celular mostra mesmo com o app fechado (`public/avisos-sw.js`). Tudo também fica na lista do sino.

| Quando | Administradores | Motorista |
|---|---|---|
| Na hora | viagem iniciada; viagem concluída, dizendo se o frete pagou os custos; gasto que levou a viagem ao prejuízo; conserto, pneus e outros gastos; mesmo serviço de novo antes do prazo; tanque com consumo 20% pior que o esperado; gasto fora do padrão; motorista confirmou ou não concordou com o acerto; bomba do depósito não confere; depósito no mínimo | nova viagem; viagem alterada, cancelada ou passada a outro; troca de caminhão; adiantamento; valor de frete liberado; acerto fechado e acerto pago |
| Às 8h | conta a prazo e parcela (3 dias antes); conta vencida; frete não recebido (1, 7, 15 e 30 dias); licenciamento, seguro, IPVA e tacógrafo; exame toxicológico; revisão por km; CNH (30 e 7 dias antes e vencida); viagem que não saiu, passou do prazo ou está sem frete; comprar diesel para o depósito; troca de óleo; resumo da semana, às segundas | viagem amanhã e hoje; iniciar ou concluir viagem esquecida; 2 dias sem lançar gastos; a própria CNH |
| Na hora escolhida em Ajustes (padrão 7h30) | o que pagar no dia, por forma de pagamento, com o que vence no fim de semana ou feriado seguinte e o que está atrasado | |
| À tarde | | viagem em andamento sem gasto lançado no dia; dia de máquina sem encerrar |

- Diesel: ao iniciar a viagem, ao abastecer e às 8h da véspera e do dia, o motorista sabe em qual posto parar, se o tanque não der para a viagem.
- Diesel e pedágio normais não avisam o administrador. Quem fez a alteração não recebe o aviso dela.
- Das 21h às 6h só toca o que é urgente para o motorista; o resto chega às 6h. Vários avisos juntos viram uma notificação só.
- Lucro e valor de frete nunca aparecem no texto, porque ele fica visível na tela bloqueada.
- Sem internet, o serviço guarda o aviso e entrega quando a conexão volta, enquanto ele fizer sentido (20 h a 3 dias). No Android, se houver registros parados no celular, ele lembra de abrir o app quando o sinal volta.
- No iPhone, só com o app instalado (iOS 16.4 ou mais novo).

## Retorno de oficina

A regra está em `src/dominio/oficina.ts`. Se o mesmo caminhão precisa do mesmo serviço antes do prazo cadastrado, conta como retorno para quem fez o serviço **anterior**. O alerta usa o histórico da frota toda. Serviços de rotina (óleo, revisão) não têm prazo e não geram alerta. O motorista vê o histórico sem valores (`historico_oficina`).

## Onde abastecer

As contas estão em `src/dominio/diesel.ts`.

- **Preço:** o último que a frota pagou em cada posto, por até 45 dias. O motorista recebe o preço, nunca quem abasteceu.
- **Diesel no tanque:** último tanque cheio menos km ÷ média real, mais o que entrou depois. Precisa do tamanho do tanque no cadastro. O motorista corrige pelo marcador do painel.
- **Posto indicado:** o mais barato que o diesel alcança com 12% de reserva. Se houver um mais barato adiante, sugere colocar só o bastante para chegar nele.
- **Aviso ao administrador:** quando um abastecimento saiu caro e havia posto mais barato ao alcance.

## Desenho dos caminhões

`src/caminhao3d.ts` monta cada caminhão em 3D (three.js) a partir de cor, carroceria, eixos e cabine. A cabine sai do nome do modelo (`src/dominio/veiculo.ts`) e pode ser trocada no cadastro. Lembra o modelo, sem logotipo de montadora. A foto é feita uma vez por aparelho e guardada; ao mudar o desenho, troque o número de `COFRE` em `src/veiculo.tsx`.

## Depósitos de diesel

Tabelas na migração 20, contas em `src/dominio/deposito.ts`.

- **Saldo:** o que havia na medição inicial, mais entradas, menos abastecimentos, mais acertos de saldo (só administrador).
- **Bomba:** o número embaixo da bomba só cresce. Se ele andou mais que os litros registrados, a diferença aparece no depósito e avisa os administradores. O motorista não vê saldo, diferença nem a leitura anterior.
- **Compra:** avisa quando chega ao mínimo ou quando faltam até 5 dias, pelo consumo recente.
- **Custo:** o litro vale a média do que está no tanque. O abastecimento entra no custo da viagem ou da obra; a compra do diesel entra em A pagar, sem contar duas vezes.

## Troca de óleo

`src/dominio/oleo.ts`: motor, caixa e diferencial, por km no caminhão e por hora na máquina. Vale a troca mais nova, do cadastro ou lançada como mecânica.

## Auditoria

Migração 21, `tests/auditoria.test.ts`. Gatilhos no banco gravam quem, quando, o antes e o depois de cada mudança, mesmo as feitas fora do app. O registro não aceita alteração nem exclusão, e cada linha leva um resumo criptográfico da anterior: mexer em uma quebra as seguintes. O aparelho do administrador guarda o último selo e acusa registro reescrito ou encurtado. **Limite:** quem é dono do projeto no Supabase consegue desligar proteções do próprio banco; a conferência mostra que isso aconteceu, mas não impede.

## Decisões

- Só entra quem o administrador cadastrou. O vínculo usa o e-mail verificado.
- O motorista não vê frete (salvo os liberados), margem, salário nem custos fixos: ficam em tabelas que só o administrador lê.
- Quem abre pelo navegador do celular vê um convite para instalar o app (`src/instalar.tsx`): botão no Android, passo a passo no iPhone. "Agora não" vale por 7 dias. Não aparece no app instalado, no computador nem na demonstração.
- O código numérico é o caminho principal do e-mail: no iPhone, o link abre no Safari, fora do app instalado.
- Parcelas do financiamento: o app conta uma como paga a cada vencimento. O administrador corrige editando o caminhão.
- O login usa código de 6 números. Se mudar o tamanho no Supabase, ajuste `src/telas/login.tsx`.
- Rotas: openrouteservice, em modo caminhão, com as medidas do cadastro (`servidor/rotas.ts`). O mapa é o OpenStreetMap, colaborativo: pode faltar restrição, e o app diz para seguir as placas. Trocar de fornecedor é trocar esse arquivo.
- Pedágio da rota: média do que a frota já pagou no mesmo destino, por eixo. Sem histórico, o app diz que falta o valor.
- O navegador para de receber a posição com a tela apagada. Por isso o mapa mantém a tela ligada e os avisos com o app fechado saem no início da viagem, no abastecimento e às 8h.

## Créditos dos ícones

[Solar](https://github.com/480-Design/Solar-Icon-Set) por 480 Design (CC BY 4.0, traço ajustado), [Hugeicons](https://hugeicons.com), [Iconoir](https://iconoir.com), [Phosphor](https://phosphoricons.com) e [Lucide](https://lucide.dev).
