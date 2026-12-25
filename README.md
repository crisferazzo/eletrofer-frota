# Eletrofer Frota

PWA de gestão de frota. Responde a uma pergunta: **o frete pagou a viagem?**

- **Administrador:** painel, viagens, simulador de frete, caminhões, motoristas, oficinas e ajustes. Cada um escolhe seus painéis em Ajustes (padrão: Saldo e Decisões).
- **Motorista (celular):** iniciar e concluir viagem, lançar gastos com foto (funciona sem sinal), comparar rotas.

React + TypeScript + Vite no GitHub Pages; Supabase para login, banco, fotos e a função de rotas.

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

## Como o custo é calculado

A regra está em `src/dominio/custos.ts`, usada por todas as telas.

| Grupo | Conta |
|---|---|
| Combustível | km rodados (com o vazio) ÷ média real do caminhão × preço dos últimos 5 abastecimentos |
| Pedágio e despesas | lançado pelo motorista; se faltar, o previsto, com aviso |
| Motorista | (salário + encargos) × 12 ÷ dias de operação × dias da viagem + diária + comissão |
| Pneus e mecânica | reserva por km. As notas da oficina são comparadas com a reserva em Caminhões, sem somar duas vezes |
| IPVA, seguro e fixos | valor anual ÷ dias de operação × dias da viagem |
| Financiamento | parcela (valor total ÷ número de parcelas) × 12 ÷ dias de operação × dias da viagem, só enquanto houver parcelas |

## Retorno de oficina

A regra está em `src/dominio/oficina.ts`. Se o mesmo caminhão precisa do mesmo serviço antes do prazo cadastrado, conta como retorno para quem fez o serviço **anterior**. O alerta usa o histórico da frota toda. Serviços de rotina (óleo, revisão) não têm prazo e não geram alerta. O motorista vê o histórico sem valores (`historico_oficina`).

## Decisões

- Só entra quem o administrador cadastrou. O vínculo usa o e-mail verificado.
- O motorista não vê frete, margem, salário nem custos fixos: ficam em tabelas que só o administrador lê.
- O código numérico é o caminho principal do e-mail: no iPhone, o link abre no Safari, fora do app instalado.
- Parcelas do financiamento: o app conta uma como paga a cada vencimento. O administrador corrige editando o caminhão.
- O login usa código de 6 números. Se mudar o tamanho no Supabase, ajuste `src/telas/login.tsx`.
- Pedágio é estimado como tarifa de carro × eixos. O Google documenta passes de pedágio brasileiros, mas não garante cobertura nem preço de caminhão.
- Rotas em modo caminhão exigem altura, largura, comprimento e peso cadastrados. As outras aparecem com aviso.
