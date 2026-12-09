# CaixaClaro · Controle Financeiro Pessoal

Aplicativo web full-stack de controle financeiro pessoal construído com **React + Vite + TypeScript + Tailwind CSS + Lucide-React + Supabase**, pronto para versionamento no **GitHub** e deploy contínuo na **Netlify**.

## Funcionalidades Principais

- **Gestão de Caixa com Saldos Separados**
  - **Dinheiro / Conta Corrente:** saldo real disponível (entradas somam; despesas pagas em débito, PIX ou dinheiro e faturas pagas subtraem).
  - **Crédito / Cartão:** acompanha limite total, fatura em aberto (`credit_used`) e limite disponível sem abater da Conta Corrente até você clicar em **Pagar Fatura**.
  - **Resumo Geral:** Conta Corrente, Crédito Utilizado, Contas a Pagar no mês e **Saldo Previsto** (`Conta − A Pagar − Fatura`).
- **Categorias Pré-cadastradas + Personalizadas**
  - **Contas Fixas:** Aluguel, Internet, Energia Elétrica, Água, Telefone.
  - **Contas Variáveis:** Mercado, Alimentação/Delivery, Transporte/Combustível, Lazer, Farmácia, Outros.
  - **Receitas:** Salário, Freelance / Extra, Investimentos, Outras Receitas.
  - Criação, edição e exclusão de categorias próprias (cor e ícone customizáveis).
- **Lançamentos / Extrato**
  - Modal rápido de cadastro/edição com busca, filtros combinados e exportação em CSV (compatível com Excel PT-BR).
- **Contas a Pagar (Fixas e Variáveis)**
  - Filtros por mês, tipo (`Fixas` / `Variáveis`), status e busca.
  - Indicadores visuais: **Vencidas**, **Vencendo hoje**, **A vencer** e **Pagas**, além de alerta para atrasos de meses anteriores.
  - Ação rápida **Dar Baixa / Pagar** escolhendo **Conta Corrente** ou **Cartão de Crédito**, com opção de agendar automaticamente o próximo mês para contas fixas recorrentes (e botão em lote **Repetir fixas p/ próximo mês**).
- **Modo Demo Local**
  - Funciona imediatamente sem configurar o Supabase usando `localStorage` e dados realistas de exemplo.

## Rodando Localmente

```bash
npm install
cp .env.example .env
# Preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env (opcional para Modo Demo)
npm run dev
```

## Configuração do Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra **SQL Editor → New query**, cole o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql) e clique em **Run**.
3. Em **Authentication → Providers → Email**, mantenha o provedor de e-mail ativo (para testes rápidos, você pode desativar temporariamente *Confirm email*).
4. Em **Project Settings → API**, copie a **Project URL** e a chave pública (`anon` / `publishable`). **Nunca use `service_role` em variáveis `VITE_*`.**

## Deploy Rápido (GitHub + Netlify)

1. Suba o repositório para o GitHub:
   ```bash
   git init
   git add .
   git commit -m "feat: estrutura inicial do CaixaClaro"
   git branch -M main
   git remote add origin https://github.com/andredeve/controle-financeiro-app.git
   git push -u origin main
   ```
2. Acesse [app.netlify.com](https://app.netlify.com) → **Add new project → Import an existing project → GitHub** e selecione o repositório.
3. A Netlify detectará automaticamente pelo `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
4. Em **Project configuration → Environment variables**, adicione:
   - `VITE_SUPABASE_URL` = URL do seu projeto Supabase
   - `VITE_SUPABASE_ANON_KEY` = chave pública `anon` / `publishable` do Supabase
   > **Importante:** não marque `VITE_*` como *secret* — o Vite incorpora variáveis `VITE_*` no bundle do navegador. Se o *Secrets Scanning* da Netlify acusar a chave pública, adicione `SECRETS_SCAN_OMIT_KEYS` com valor `VITE_SUPABASE_ANON_KEY,VITE_SUPABASE_URL` (em vez de desativar o scanner).
5. Clique em **Deploy site**. O fallback SPA (`/* /index.html 200`) já está configurado em `netlify.toml` e `public/_redirects`.
6. No Supabase, vá em **Authentication → URL Configuration** e adicione a URL final da Netlify (`https://seu-site.netlify.app`) em **Site URL** e **Redirect URLs**.
