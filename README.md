# Eletrofer Frota

PWA de gestão de frota. Responde a uma pergunta: **o frete pagou a viagem?**

- **Administrador:** painel, viagens, simulador de frete, caminhões, motoristas, oficinas e ajustes. Cada um escolhe seus painéis em Ajustes (padrão: Saldo e Decisões).
- **Motorista (celular):** iniciar e concluir viagem, ver as cargas e os adiantamentos, lançar gastos com foto (funciona sem sinal), comparar rotas.

React + TypeScript + Vite no GitHub Pages; Supabase para login, banco, fotos, notificações e a função de rotas.

## Rodar

    npm install
    npm run dev:demo   # demonstração, sem servidor
    npm test           # cálculo, permissões do banco (Postgres local) e fila offline

## Colocar no ar

1. **Banco: feito em 25/12/2026.** Para recriar em outro projeto, rode `supabase/instalar.sql` no SQL Editor (não rode de novo neste). Atualizações: rode só o arquivo novo de `supabase/migrations`.
2. **Administradores: feito.** Os demais são cadastrados pelo app.
3. **GitHub: feito.** Cada envio para `main` testa e publica em https://crisferazzo.github.io/eletrofer-frota/.
4. **Endereço do app: feito.** Está em *Authentication > URL Configuration > Site URL* do Supabase.
5. **Login Google.** No Google Cloud, crie um cliente OAuth do tipo *Web application*. Origem: o domínio do app. Redirecionamento: copie da tela *Authentication > Providers > Google* do Supabase. Cole lá o Client ID e o Secret.
6. **Código por e-mail.** O Supabase só libera esta edição depois do SMTP próprio (passo 7). Em *Authentication > Email Templates*, inclua `<p>Seu código: {{ .Token }}</p>` em **Magic link** e em **Confirm sign up** (usado no primeiro acesso).
7. **Envio de e-mails (obrigatório).** O serviço padrão do Supabase só envia 2 mensagens por hora e só para membros da organização. Configure um SMTP próprio em *Authentication > SMTP*.
8. **Rotas.** No Google Cloud, ative o faturamento e a *Routes API*, crie uma chave restrita a ela e defina uma cota diária. Depois:

       npx supabase login
       npx supabase link --project-ref djdxqinuxlapdsekjmps
       npx supabase secrets set GOOGLE_MAPS_API_KEY=sua-chave
       npx supabase functions deploy rotas

9. **Notificações.** **Feito em 25/12/2026.** Para refazer, rode as migrações 7 e 8 e publique a função: `npm run funcao` e `npx supabase functions deploy avisos`. Sem senha para copiar: a função cria as próprias chaves no primeiro uso. Em outro projeto, troque o endereço e a chave pública: `update avisos_config set url = 'https://SEU-PROJETO.supabase.co/functions/v1/avisos', chave_publica_projeto = 'sb_publishable_...'`.

## Como o custo é calculado

A regra está em `src/dominio/custos.ts`, usada por todas as telas.

| Grupo | Conta |
|---|---|
| Combustível | km rodados (com o vazio) ÷ média real do caminhão × preço dos últimos 5 abastecimentos |
| Pedágio e despesas | lançado pelo motorista; se faltar, o previsto, com aviso. O vale-pedágio abate só o pedágio |
| Motorista | (salário + encargos) × 12 ÷ dias de operação × dias da viagem + diária + comissão |
| Pneus e mecânica | reserva por km. As notas da oficina são comparadas com a reserva em Caminhões, sem somar duas vezes |
| IPVA, seguro e fixos | valor anual ÷ dias de operação × dias da viagem |
| Financiamento | parcela (valor total ÷ número de parcelas) × 12 ÷ dias de operação × dias da viagem, só enquanto houver parcelas |

## Ficha de viagem

Uma viagem pode ter vários fretes, cada um com peso, R$/t, vale-pedágio, forma de pagamento e quem recebeu. Com peso e R$/t, o total é a multiplicação.

Acerto do motorista = comissão + diárias + gastos que ele pagou - adiantamentos - fretes que ele recebeu. A comissão é sobre o frete **bruto**, sem o vale-pedágio (regra presumida, a confirmar com o administrador; muda em `acertar` e `calcular`, em `src/dominio/custos.ts`).

O valor de cada frete nasce oculto do motorista. O administrador libera um a um. A regra está no banco (`minhas_cargas`): sem liberação, o valor nem chega ao aparelho.

## Notificações

Regras e textos ficam em `src/dominio/avisos.ts`. O banco anota o que aconteceu (`eventos`), a função `avisos` escreve e envia, e o celular mostra mesmo com o app fechado (`public/avisos-sw.js`). Tudo também fica na lista do sino.

| Quando | Administradores | Motorista |
|---|---|---|
| Na hora | viagem iniciada; viagem concluída, dizendo se o frete pagou os custos; gasto que levou a viagem ao prejuízo; conserto, pneus e outros gastos; mesmo serviço de novo antes do prazo; tanque com consumo 20% pior que o esperado | nova viagem; viagem alterada, cancelada ou passada a outro; troca de caminhão; adiantamento; valor de frete liberado |
| Às 8h | conta a prazo e parcela (3 dias antes e no dia); CNH (30 e 7 dias antes e vencida); viagem que não saiu, passou do prazo ou está sem frete; resumo da semana, às segundas | viagem amanhã e hoje; iniciar ou concluir viagem esquecida; 2 dias sem lançar gastos; a própria CNH |

- Diesel e pedágio normais não avisam. Quem fez a alteração não recebe o aviso dela.
- Das 21h às 6h só toca o que é urgente para o motorista; o resto chega às 6h. Vários avisos juntos viram uma notificação só.
- Lucro e valor de frete nunca aparecem no texto, porque ele fica visível na tela bloqueada.
- Sem internet, o serviço guarda o aviso e entrega quando a conexão volta, enquanto ele fizer sentido (20 h a 3 dias). No Android, se houver registros parados no celular, ele lembra de abrir o app quando o sinal volta.
- No iPhone, só com o app instalado (iOS 16.4 ou mais novo).
- O app não guarda se a conta foi paga, nem as datas de IPVA e seguro. Por isso não avisa atraso de conta nem esses vencimentos.

## Retorno de oficina

A regra está em `src/dominio/oficina.ts`. Se o mesmo caminhão precisa do mesmo serviço antes do prazo cadastrado, conta como retorno para quem fez o serviço **anterior**. O alerta usa o histórico da frota toda. Serviços de rotina (óleo, revisão) não têm prazo e não geram alerta. O motorista vê o histórico sem valores (`historico_oficina`).

## Decisões

- Só entra quem o administrador cadastrou. O vínculo usa o e-mail verificado.
- O motorista não vê frete (salvo os liberados), margem, salário nem custos fixos: ficam em tabelas que só o administrador lê.
- Quem abre pelo navegador do celular vê um convite para instalar o app (`src/instalar.tsx`): botão no Android, passo a passo no iPhone. "Agora não" vale por 7 dias. Não aparece no app instalado, no computador nem na demonstração.
- O código numérico é o caminho principal do e-mail: no iPhone, o link abre no Safari, fora do app instalado.
- Parcelas do financiamento: o app conta uma como paga a cada vencimento. O administrador corrige editando o caminhão.
- O login usa código de 6 números. Se mudar o tamanho no Supabase, ajuste `src/telas/login.tsx`.
- Pedágio é estimado como tarifa de carro × eixos. O Google documenta passes de pedágio brasileiros, mas não garante cobertura nem preço de caminhão.
- Rotas em modo caminhão exigem altura, largura, comprimento e peso cadastrados. As outras aparecem com aviso.
