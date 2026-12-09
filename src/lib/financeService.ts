import type {
  AccountBalance,
  AccountBalanceUpdate,
  Category,
  CategoryInput,
  SettleBillPayload,
  Transaction,
  TransactionInput,
} from '../types/database';
import { addMonthsISO, getTodayISO, toMonthKey } from '../utils/dates';
import {
  demoCreateCategory,
  demoCreateTransaction,
  demoDeleteCategory,
  demoDeleteTransaction,
  demoDuplicateRecurringBills,
  demoSettleBill,
  demoUpdateAccount,
  demoUpdateCategory,
  demoUpdateTransaction,
  loadDemoState,
  resetDemoState,
} from './demoStorage';
import { getSupabaseClient } from './supabase';

export type AppMode = 'supabase' | 'demo';

export interface FinanceSnapshot {
  account: AccountBalance;
  categories: Category[];
  transactions: Transaction[];
}

function normalizeAccount(row: AccountBalance): AccountBalance {
  return {
    ...row,
    id: Number(row.id),
    checking_initial_balance: Number(row.checking_initial_balance) || 0,
    checking_balance: Number(row.checking_balance) || 0,
    credit_limit: Number(row.credit_limit) || 0,
    credit_used: Number(row.credit_used) || 0,
    credit_closing_day: Number(row.credit_closing_day) || 25,
    credit_due_day: Number(row.credit_due_day) || 5,
  };
}

function normalizeCategory(row: Category): Category {
  return {
    ...row,
    id: Number(row.id),
  };
}

function normalizeTransaction(row: Transaction): Transaction {
  return {
    ...row,
    id: Number(row.id),
    category_id: row.category_id === null ? null : Number(row.category_id),
    amount: Number(row.amount) || 0,
  };
}

function mapSupabaseError(error: { code?: string; message: string }): Error {
  if (error.code === '23505') {
    return new Error('Já existe um registro duplicado com estes dados.');
  }
  if (error.code === '42501') {
    return new Error(
      'Permissão negada pelo RLS do Supabase. Verifique se o script supabase/schema.sql foi executado.',
    );
  }
  if (error.code === '42P01') {
    return new Error(
      'Tabelas não encontradas no Supabase. Execute o arquivo supabase/schema.sql no SQL Editor.',
    );
  }
  return new Error(error.message);
}

/** Garante que o registro accounts_balance existe para o usuário autenticado. */
async function ensureUserAccount(userId: string): Promise<AccountBalance> {
  const client = getSupabaseClient();

  const { data: existing, error: fetchError } = await client
    .from('accounts_balance')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) throw mapSupabaseError(fetchError);
  if (existing) return normalizeAccount(existing);

  const { data: created, error: insertError } = await client
    .from('accounts_balance')
    .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
    .select('*')
    .maybeSingle();

  if (insertError) throw mapSupabaseError(insertError);
  if (created) return normalizeAccount(created);

  const { data: retry, error: retryError } = await client
    .from('accounts_balance')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (retryError) throw mapSupabaseError(retryError);
  return normalizeAccount(retry);
}

export async function fetchFinanceSnapshot(
  mode: AppMode,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = loadDemoState();
    return {
      account: state.account,
      categories: state.categories,
      transactions: state.transactions,
    };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const [account, categoriesRes, transactionsRes] = await Promise.all([
    ensureUserAccount(userId),
    client
      .from('categories')
      .select('*')
      .order('is_default', { ascending: false })
      .order('name', { ascending: true }),
    client
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('id', { ascending: false }),
  ]);

  if (categoriesRes.error) throw mapSupabaseError(categoriesRes.error);
  if (transactionsRes.error) throw mapSupabaseError(transactionsRes.error);

  return {
    account,
    categories: (categoriesRes.data ?? []).map(normalizeCategory),
    transactions: (transactionsRes.data ?? []).map(normalizeTransaction),
  };
}

export async function updateAccountSettings(
  mode: AppMode,
  payload: AccountBalanceUpdate,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoUpdateAccount(payload);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client
    .from('accounts_balance')
    .update({
      checking_initial_balance: payload.checking_initial_balance,
      credit_limit: payload.credit_limit,
      credit_closing_day: payload.credit_closing_day,
      credit_due_day: payload.credit_due_day,
    })
    .eq('user_id', userId);

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function createTransaction(
  mode: AppMode,
  payload: TransactionInput,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoCreateTransaction(payload);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client.from('transactions').insert({
    user_id: userId,
    category_id: payload.category_id,
    description: payload.description.trim(),
    amount: payload.amount,
    date: payload.date,
    paid_at: payload.status === 'paid' ? (payload.paid_at ?? getTodayISO()) : null,
    type: payload.type,
    payment_method: payload.payment_method,
    bill_type: payload.bill_type,
    is_recurring: payload.is_recurring,
    status: payload.status,
    is_invoice_payment: Boolean(payload.is_invoice_payment),
    notes: payload.notes?.trim() || null,
  });

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function createTransactionsBatch(
  mode: AppMode,
  payloads: TransactionInput[],
  userId?: string,
): Promise<FinanceSnapshot> {
  if (payloads.length === 0) {
    return fetchFinanceSnapshot(mode, userId);
  }
  if (payloads.length === 1) {
    return createTransaction(mode, payloads[0], userId);
  }

  if (mode === 'demo') {
    let state = loadDemoState();
    for (const payload of payloads) {
      state = demoCreateTransaction(payload);
    }
    return {
      account: state.account,
      categories: state.categories,
      transactions: state.transactions,
    };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const rows = payloads.map((payload) => ({
    user_id: userId,
    category_id: payload.category_id,
    description: payload.description.trim(),
    amount: payload.amount,
    date: payload.date,
    paid_at: payload.status === 'paid' ? (payload.paid_at ?? getTodayISO()) : null,
    type: payload.type,
    payment_method: payload.payment_method,
    bill_type: payload.bill_type,
    is_recurring: payload.is_recurring,
    status: payload.status,
    is_invoice_payment: Boolean(payload.is_invoice_payment),
    notes: payload.notes?.trim() || null,
  }));

  const { error } = await client.from('transactions').insert(rows);
  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function updateTransaction(
  mode: AppMode,
  id: number,
  payload: TransactionInput,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoUpdateTransaction(id, payload);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client
    .from('transactions')
    .update({
      category_id: payload.category_id,
      description: payload.description.trim(),
      amount: payload.amount,
      date: payload.date,
      paid_at: payload.status === 'paid' ? (payload.paid_at ?? getTodayISO()) : null,
      type: payload.type,
      payment_method: payload.payment_method,
      bill_type: payload.bill_type,
      is_recurring: payload.is_recurring,
      status: payload.status,
      is_invoice_payment: Boolean(payload.is_invoice_payment),
      notes: payload.notes?.trim() || null,
    })
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function deleteTransaction(
  mode: AppMode,
  id: number,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoDeleteTransaction(id);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client
    .from('transactions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function settleBill(
  mode: AppMode,
  tx: Transaction,
  payload: SettleBillPayload,
  existingTransactions: Transaction[],
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoSettleBill(tx, payload);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error: updateError } = await client
    .from('transactions')
    .update({
      status: 'paid',
      payment_method: payload.payment_method,
      paid_at: payload.paid_at,
      amount: payload.amount,
    })
    .eq('id', tx.id)
    .eq('user_id', userId);

  if (updateError) throw mapSupabaseError(updateError);

  if (payload.schedule_next_month && tx.bill_type === 'fixed' && tx.is_recurring) {
    const nextDate = addMonthsISO(tx.date, 1);
    const nextMonth = toMonthKey(nextDate);
    const alreadyExists = existingTransactions.some(
      (item) =>
        item.type === tx.type &&
        item.bill_type === 'fixed' &&
        toMonthKey(item.date) === nextMonth &&
        item.description.toLowerCase() === tx.description.toLowerCase(),
    );

    if (!alreadyExists) {
      const { error: nextError } = await client.from('transactions').insert({
        user_id: userId,
        category_id: tx.category_id,
        description: tx.description,
        amount: tx.amount,
        date: nextDate,
        paid_at: null,
        type: tx.type,
        payment_method: tx.payment_method,
        bill_type: 'fixed',
        is_recurring: true,
        status: 'pending',
        is_invoice_payment: false,
        notes: tx.notes,
      });
      if (nextError) throw mapSupabaseError(nextError);
    }
  }

  return fetchFinanceSnapshot(mode, userId);
}

export async function duplicateRecurringBillsToNextMonth(
  mode: AppMode,
  sourceMonthKey: string,
  existingTransactions: Transaction[],
  userId?: string,
): Promise<{ snapshot: FinanceSnapshot; createdCount: number }> {
  if (mode === 'demo') {
    const { state, createdCount } = demoDuplicateRecurringBills(sourceMonthKey);
    return {
      snapshot: {
        account: state.account,
        categories: state.categories,
        transactions: state.transactions,
      },
      createdCount,
    };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const sourceRecurring = existingTransactions.filter(
    (t) =>
      t.type === 'expense' &&
      !t.is_invoice_payment &&
      t.bill_type === 'fixed' &&
      t.is_recurring &&
      toMonthKey(t.date) === sourceMonthKey,
  );

  const toInsert = sourceRecurring
    .map((bill) => {
      const nextDate = addMonthsISO(bill.date, 1);
      const nextMonth = toMonthKey(nextDate);
      const exists = existingTransactions.some(
        (t) =>
          t.type === 'expense' &&
          t.bill_type === 'fixed' &&
          toMonthKey(t.date) === nextMonth &&
          t.description.toLowerCase() === bill.description.toLowerCase(),
      );
      if (exists) return null;
      return {
        user_id: userId,
        category_id: bill.category_id,
        description: bill.description,
        amount: bill.amount,
        date: nextDate,
        paid_at: null,
        type: 'expense' as const,
        payment_method: bill.payment_method,
        bill_type: 'fixed' as const,
        is_recurring: true,
        status: 'pending' as const,
        is_invoice_payment: false,
        notes: bill.notes,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (toInsert.length > 0) {
    const { error } = await client.from('transactions').insert(toInsert);
    if (error) throw mapSupabaseError(error);
  }

  const snapshot = await fetchFinanceSnapshot(mode, userId);
  return { snapshot, createdCount: toInsert.length };
}

export async function payCreditInvoice(
  mode: AppMode,
  amount: number,
  date: string,
  description: string,
  userId?: string,
): Promise<FinanceSnapshot> {
  return createTransaction(
    mode,
    {
      category_id: null,
      description: description.trim() || 'Pagamento de Fatura do Cartão',
      amount,
      date,
      paid_at: date,
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: true,
      notes: 'Quitação parcial ou total do limite utilizado no crédito',
    },
    userId,
  );
}

export async function createCategory(
  mode: AppMode,
  payload: CategoryInput,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoCreateCategory(payload);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client.from('categories').insert({
    user_id: userId,
    name: payload.name.trim(),
    kind: payload.kind,
    bill_type: payload.bill_type,
    color: payload.color,
    icon: payload.icon,
    is_default: false,
  });

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function updateCategory(
  mode: AppMode,
  id: number,
  payload: CategoryInput,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoUpdateCategory(id, payload);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client
    .from('categories')
    .update({
      name: payload.name.trim(),
      kind: payload.kind,
      bill_type: payload.bill_type,
      color: payload.color,
      icon: payload.icon,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .eq('is_default', false);

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export async function deleteCategory(
  mode: AppMode,
  id: number,
  userId?: string,
): Promise<FinanceSnapshot> {
  if (mode === 'demo') {
    const state = demoDeleteCategory(id);
    return { account: state.account, categories: state.categories, transactions: state.transactions };
  }

  if (!userId) throw new Error('Usuário não autenticado.');
  const client = getSupabaseClient();

  const { error } = await client
    .from('categories')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .eq('is_default', false);

  if (error) throw mapSupabaseError(error);
  return fetchFinanceSnapshot(mode, userId);
}

export function resetDemoData(): FinanceSnapshot {
  const state = resetDemoState();
  return { account: state.account, categories: state.categories, transactions: state.transactions };
}
