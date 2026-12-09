-- =============================================================================
-- CaixaClaro - Controle Financeiro Pessoal
-- Script SQL completo para o SQL Editor do Supabase (idempotente)
--
-- Tabelas criadas:
--   1. public.accounts_balance  -> Saldos separados (Conta Corrente e Crédito)
--   2. public.categories        -> Categorias padrão (seed) + personalizadas
--   3. public.transactions      -> Receitas, despesas, contas a pagar e faturas
--
-- Boas práticas aplicadas:
--   - PKs sequenciais (bigint generated always as identity)
--   - Valores monetários exatos com numeric(12, 2)
--   - RLS habilitado em todas as tabelas com (select auth.uid()) e TO authenticated
--   - Políticas de UPDATE com USING e WITH CHECK
--   - Índices em chaves estrangeiras, colunas de RLS e índice parcial de contas pendentes
--   - Triggers SECURITY INVOKER para recalcular saldos sem deriva (drift)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABELA: public.accounts_balance
-- -----------------------------------------------------------------------------
create table if not exists public.accounts_balance (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  checking_initial_balance numeric(12, 2) not null default 0.00,
  checking_balance numeric(12, 2) not null default 0.00,
  credit_limit numeric(12, 2) not null default 0.00 check (credit_limit >= 0),
  credit_used numeric(12, 2) not null default 0.00,
  credit_closing_day smallint not null default 25 check (credit_closing_day between 1 and 31),
  credit_due_day smallint not null default 5 check (credit_due_day between 1 and 31),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.accounts_balance is
  'Configuração e saldos consolidados por usuário (Conta Corrente e Cartão de Crédito).';

-- -----------------------------------------------------------------------------
-- 2. TABELA: public.categories
-- -----------------------------------------------------------------------------
create table if not exists public.categories (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  kind text not null check (kind in ('expense', 'income')),
  bill_type text not null default 'variable' check (bill_type in ('fixed', 'variable')),
  color text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null default 'tag',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  constraint categories_default_owner_chk check (
    (is_default = true and user_id is null)
    or (is_default = false and user_id is not null)
  )
);

comment on table public.categories is
  'Categorias pré-cadastradas (is_default = true, user_id = null) e categorias personalizadas do usuário.';

-- -----------------------------------------------------------------------------
-- 3. TABELA: public.transactions
-- -----------------------------------------------------------------------------
create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id bigint references public.categories(id) on delete set null,
  description text not null check (char_length(trim(description)) between 1 and 140),
  amount numeric(12, 2) not null check (amount > 0),
  date date not null,
  paid_at date,
  type text not null check (type in ('income', 'expense')),
  payment_method text not null check (payment_method in ('checking', 'credit')),
  bill_type text not null default 'variable' check (bill_type in ('fixed', 'variable')),
  is_recurring boolean not null default false,
  status text not null default 'pending' check (status in ('paid', 'pending')),
  is_invoice_payment boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_invoice_payment_chk check (
    not is_invoice_payment
    or (type = 'expense' and payment_method = 'checking')
  )
);

comment on table public.transactions is
  'Lançamentos financeiros (receitas, despesas, contas a pagar e pagamentos de fatura de crédito).';

-- -----------------------------------------------------------------------------
-- 4. ÍNDICES (Performance de RLS, Foreign Keys e Filtros)
-- -----------------------------------------------------------------------------
create index if not exists categories_user_id_idx
  on public.categories (user_id)
  where user_id is not null;

create unique index if not exists categories_default_unique_idx
  on public.categories (lower(name), kind)
  where is_default = true and user_id is null;

create unique index if not exists categories_user_unique_idx
  on public.categories (user_id, lower(name), kind)
  where user_id is not null;

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

create index if not exists transactions_category_id_idx
  on public.transactions (category_id)
  where category_id is not null;

create index if not exists transactions_pending_bills_idx
  on public.transactions (user_id, date asc)
  where type = 'expense' and status = 'pending';

create index if not exists transactions_paid_user_idx
  on public.transactions (user_id)
  where status = 'paid';

-- -----------------------------------------------------------------------------
-- 5. FUNÇÕES E TRIGGERS (Recálculo automático de saldos sem drift)
-- -----------------------------------------------------------------------------

-- Normaliza datas e updated_at ao inserir/atualizar lançamentos
create or replace function public.normalize_transaction_row()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.description := trim(new.description);
  new.updated_at := now();

  if new.status = 'paid' and new.paid_at is null then
    new.paid_at := current_date;
  elsif new.status = 'pending' then
    new.paid_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_transactions_normalize on public.transactions;
create trigger trg_transactions_normalize
  before insert or update on public.transactions
  for each row
  execute function public.normalize_transaction_row();

-- Recalcula checking_balance e credit_used quando accounts_balance é criado
-- ou quando o usuário altera checking_initial_balance
create or replace function public.compute_balances_on_account_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_checking_delta numeric(12, 2);
  v_credit_delta numeric(12, 2);
begin
  select
    coalesce(sum(
      case
        when payment_method = 'checking' and type = 'income' then amount
        when payment_method = 'checking' and type = 'expense' then -amount
        else 0
      end
    ), 0),
    coalesce(sum(
      case
        when payment_method = 'credit' and type = 'expense' then amount
        when payment_method = 'credit' and type = 'income' then -amount
        when is_invoice_payment = true and payment_method = 'checking' and type = 'expense' then -amount
        else 0
      end
    ), 0)
  into v_checking_delta, v_credit_delta
  from public.transactions
  where user_id = new.user_id
    and status = 'paid';

  new.checking_balance := new.checking_initial_balance + v_checking_delta;
  new.credit_used := v_credit_delta;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_accounts_balance_compute on public.accounts_balance;
create trigger trg_accounts_balance_compute
  before insert or update of checking_initial_balance on public.accounts_balance
  for each row
  execute function public.compute_balances_on_account_write();

-- Atualiza updated_at quando apenas limite/datas do cartão são alterados
create or replace function public.touch_accounts_balance_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_accounts_balance_touch on public.accounts_balance;
create trigger trg_accounts_balance_touch
  before update of credit_limit, credit_closing_day, credit_due_day on public.accounts_balance
  for each row
  execute function public.touch_accounts_balance_updated_at();

-- Recalcula saldos em accounts_balance após INSERT / UPDATE / DELETE em transactions
create or replace function public.sync_balances_on_transaction_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_checking_delta numeric(12, 2);
  v_credit_delta numeric(12, 2);
begin
  v_user_id := coalesce(new.user_id, old.user_id);

  -- Evita erro de FK caso a exclusão venha de ON DELETE CASCADE em auth.users
  if tg_op <> 'DELETE' then
    insert into public.accounts_balance (user_id)
    values (v_user_id)
    on conflict (user_id) do nothing;
  end if;

  select
    coalesce(sum(
      case
        when payment_method = 'checking' and type = 'income' then amount
        when payment_method = 'checking' and type = 'expense' then -amount
        else 0
      end
    ), 0),
    coalesce(sum(
      case
        when payment_method = 'credit' and type = 'expense' then amount
        when payment_method = 'credit' and type = 'income' then -amount
        when is_invoice_payment = true and payment_method = 'checking' and type = 'expense' then -amount
        else 0
      end
    ), 0)
  into v_checking_delta, v_credit_delta
  from public.transactions
  where user_id = v_user_id
    and status = 'paid';

  update public.accounts_balance
  set
    checking_balance = checking_initial_balance + v_checking_delta,
    credit_used = v_credit_delta,
    updated_at = now()
  where user_id = v_user_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_transactions_sync_balance on public.transactions;
create trigger trg_transactions_sync_balance
  after insert or update or delete on public.transactions
  for each row
  execute function public.sync_balances_on_transaction_change();

-- Inicializa accounts_balance automaticamente quando um novo usuário se cadastra
-- (mantida em schema privado, não exposto pela Data API)
create schema if not exists private;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.accounts_balance (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on schema private from public, anon, authenticated;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- 6. PERMISSÕES (DATA API) E ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------
revoke all on public.accounts_balance, public.categories, public.transactions from anon;
grant select, insert, update, delete on public.accounts_balance, public.categories, public.transactions to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.accounts_balance enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;

-- Políticas: accounts_balance
drop policy if exists "accounts_balance_select_own" on public.accounts_balance;
create policy "accounts_balance_select_own"
  on public.accounts_balance for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "accounts_balance_insert_own" on public.accounts_balance;
create policy "accounts_balance_insert_own"
  on public.accounts_balance for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "accounts_balance_update_own" on public.accounts_balance;
create policy "accounts_balance_update_own"
  on public.accounts_balance for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Políticas: categories (padrões são somente leitura; customizadas pertencem ao usuário)
drop policy if exists "categories_select_default_or_own" on public.categories;
create policy "categories_select_default_or_own"
  on public.categories for select
  to authenticated
  using (
    (is_default = true and user_id is null)
    or (select auth.uid()) = user_id
  );

drop policy if exists "categories_insert_own" on public.categories;
create policy "categories_insert_own"
  on public.categories for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and is_default = false
  );

drop policy if exists "categories_update_own" on public.categories;
create policy "categories_update_own"
  on public.categories for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and is_default = false
  )
  with check (
    (select auth.uid()) = user_id
    and is_default = false
  );

drop policy if exists "categories_delete_own" on public.categories;
create policy "categories_delete_own"
  on public.categories for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and is_default = false
  );

-- Políticas: transactions (também impede referenciar categoria privada de outro usuário)
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own"
  on public.transactions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own"
  on public.transactions for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      category_id is null
      or exists (
        select 1
        from public.categories c
        where c.id = category_id
          and (
            (c.is_default = true and c.user_id is null)
            or c.user_id = (select auth.uid())
          )
      )
    )
  );

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own"
  on public.transactions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      category_id is null
      or exists (
        select 1
        from public.categories c
        where c.id = category_id
          and (
            (c.is_default = true and c.user_id is null)
            or c.user_id = (select auth.uid())
          )
      )
    )
  );

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own"
  on public.transactions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 7. SEED: CATEGORIAS PRÉ-CADASTRADAS (Idempotente)
-- -----------------------------------------------------------------------------
insert into public.categories (user_id, name, kind, bill_type, color, icon, is_default)
values
  -- Contas Fixas (Despesas)
  (null, 'Aluguel',                 'expense', 'fixed',    '#4f46e5', 'home',          true),
  (null, 'Internet',                'expense', 'fixed',    '#0284c7', 'wifi',          true),
  (null, 'Energia Elétrica',        'expense', 'fixed',    '#d97706', 'zap',           true),
  (null, 'Água',                    'expense', 'fixed',    '#0891b2', 'droplets',      true),
  (null, 'Telefone',                'expense', 'fixed',    '#7c3aed', 'smartphone',    true),

  -- Contas Variáveis (Despesas)
  (null, 'Mercado',                 'expense', 'variable', '#059669', 'shopping-cart', true),
  (null, 'Alimentação/Delivery',    'expense', 'variable', '#ea580c', 'utensils',      true),
  (null, 'Transporte/Combustível',  'expense', 'variable', '#2563eb', 'car',           true),
  (null, 'Lazer',                   'expense', 'variable', '#db2777', 'gamepad-2',     true),
  (null, 'Farmácia',                'expense', 'variable', '#e11d48', 'pill',          true),
  (null, 'Outros',                  'expense', 'variable', '#64748b', 'tag',           true),

  -- Receitas padrão
  (null, 'Salário',                 'income',  'fixed',    '#059669', 'briefcase',     true),
  (null, 'Freelance / Extra',       'income',  'variable', '#0d9488', 'laptop',        true),
  (null, 'Investimentos',           'income',  'variable', '#16a34a', 'trending-up',   true),
  (null, 'Outras Receitas',         'income',  'variable', '#10b981', 'wallet',        true)
on conflict (lower(name), kind) where is_default = true and user_id is null
do nothing;
