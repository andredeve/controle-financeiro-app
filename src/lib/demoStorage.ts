import { DEFAULT_CATEGORIES_SEED } from '../constants/categories';
import type {
  AccountBalance,
  AccountBalanceUpdate,
  Category,
  CategoryInput,
  SettleBillPayload,
  Transaction,
  TransactionInput,
} from '../types/database';
import { addDaysISO, addMonthsISO, getTodayISO, toMonthKey } from '../utils/dates';
import { computeBalances } from '../utils/finance';

const STORAGE_KEY = 'caixaclaro_demo_state_v1';
const DEMO_USER_ID = 'demo-local-user';

export interface DemoState {
  account: AccountBalance;
  categories: Category[];
  transactions: Transaction[];
  nextCategoryId: number;
  nextTransactionId: number;
}

function clampToMonth(isoDate: string, monthKey: string): string {
  if (isoDate.startsWith(monthKey)) return isoDate;
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  if (isoDate < `${monthKey}-01`) return `${monthKey}-01`;
  return `${monthKey}-${String(lastDay).padStart(2, '0')}`;
}

export function createInitialDemoState(): DemoState {
  const nowISO = new Date().toISOString();
  const today = getTodayISO();
  const monthKey = toMonthKey(today);
  const dayOfMonth = Number(today.slice(8, 10));

  const categories: Category[] = DEFAULT_CATEGORIES_SEED.map((c) => ({
    ...c,
    created_at: nowISO,
  }));

  const overdueDate = addDaysISO(today, -2);
  const earlyMonthPaid = `${monthKey}-01`;
  const salaryDate = dayOfMonth >= 5 ? `${monthKey}-05` : earlyMonthPaid;

  const transactions: Transaction[] = [
    {
      id: 1,
      user_id: DEMO_USER_ID,
      category_id: 12, // Salário
      description: 'Salário Mensal',
      amount: 6800.0,
      date: salaryDate,
      paid_at: salaryDate,
      type: 'income',
      payment_method: 'checking',
      bill_type: 'fixed',
      is_recurring: true,
      status: 'paid',
      is_invoice_payment: false,
      notes: 'Depósito em conta corrente',
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 2,
      user_id: DEMO_USER_ID,
      category_id: 2, // Internet
      description: 'Internet Fibra 600MB',
      amount: 119.9,
      date: earlyMonthPaid,
      paid_at: earlyMonthPaid,
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'fixed',
      is_recurring: true,
      status: 'paid',
      is_invoice_payment: false,
      notes: 'Débito automático / PIX',
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 3,
      user_id: DEMO_USER_ID,
      category_id: 6, // Mercado
      description: 'Supermercado — Compras da semana',
      amount: 742.8,
      date: clampToMonth(addDaysISO(today, -3), monthKey),
      paid_at: clampToMonth(addDaysISO(today, -3), monthKey),
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: false,
      notes: null,
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 4,
      user_id: DEMO_USER_ID,
      category_id: 7, // Alimentação/Delivery
      description: 'iFood — Jantar de sexta',
      amount: 128.5,
      date: clampToMonth(addDaysISO(today, -4), monthKey),
      paid_at: clampToMonth(addDaysISO(today, -4), monthKey),
      type: 'expense',
      payment_method: 'credit',
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: false,
      notes: 'Cartão principal',
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 5,
      user_id: DEMO_USER_ID,
      category_id: 8, // Transporte/Combustível
      description: 'Abastecimento — Gasolina',
      amount: 265.0,
      date: clampToMonth(addDaysISO(today, -2), monthKey),
      paid_at: clampToMonth(addDaysISO(today, -2), monthKey),
      type: 'expense',
      payment_method: 'credit',
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: false,
      notes: null,
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 6,
      user_id: DEMO_USER_ID,
      category_id: 9, // Lazer
      description: 'Cinema + Assinaturas Streaming',
      amount: 189.9,
      date: clampToMonth(addDaysISO(today, -1), monthKey),
      paid_at: clampToMonth(addDaysISO(today, -1), monthKey),
      type: 'expense',
      payment_method: 'credit',
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: false,
      notes: null,
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 7,
      user_id: DEMO_USER_ID,
      category_id: 10, // Farmácia
      description: 'Farmácia — Vitaminas e itens básicos',
      amount: 146.4,
      date: today,
      paid_at: today,
      type: 'expense',
      payment_method: 'credit',
      bill_type: 'variable',
      is_recurring: false,
      status: 'paid',
      is_invoice_payment: false,
      notes: null,
      created_at: nowISO,
      updated_at: nowISO,
    },
    // Contas a pagar — VENCIDA
    {
      id: 8,
      user_id: DEMO_USER_ID,
      category_id: 5, // Telefone
      description: 'Plano Celular Pós-pago',
      amount: 79.9,
      date: overdueDate,
      paid_at: null,
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'fixed',
      is_recurring: true,
      status: 'pending',
      is_invoice_payment: false,
      notes: 'Vencimento mensal',
      created_at: nowISO,
      updated_at: nowISO,
    },
    // Contas a pagar — VENCENDO HOJE
    {
      id: 9,
      user_id: DEMO_USER_ID,
      category_id: 3, // Energia Elétrica
      description: 'Conta de Energia Elétrica',
      amount: 234.6,
      date: today,
      paid_at: null,
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'fixed',
      is_recurring: true,
      status: 'pending',
      is_invoice_payment: false,
      notes: 'Pagar via código de barras PIX',
      created_at: nowISO,
      updated_at: nowISO,
    },
    // Contas a pagar — A VENCER
    {
      id: 10,
      user_id: DEMO_USER_ID,
      category_id: 1, // Aluguel
      description: 'Aluguel Apartamento',
      amount: 1850.0,
      date: clampToMonth(addDaysISO(today, 4), monthKey),
      paid_at: null,
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'fixed',
      is_recurring: true,
      status: 'pending',
      is_invoice_payment: false,
      notes: 'Transferência PIX para proprietário',
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 11,
      user_id: DEMO_USER_ID,
      category_id: 4, // Água
      description: 'Conta de Água / Saneamento',
      amount: 94.5,
      date: clampToMonth(addDaysISO(today, 9), monthKey),
      paid_at: null,
      type: 'expense',
      payment_method: 'checking',
      bill_type: 'fixed',
      is_recurring: true,
      status: 'pending',
      is_invoice_payment: false,
      notes: null,
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 12,
      user_id: DEMO_USER_ID,
      category_id: 6, // Mercado
      description: 'Reposição de Mercado (quinzena)',
      amount: 480.0,
      date: clampToMonth(addDaysISO(today, 12), monthKey),
      paid_at: null,
      type: 'expense',
      payment_method: 'credit',
      bill_type: 'variable',
      is_recurring: false,
      status: 'pending',
      is_invoice_payment: false,
      notes: 'Previsão de compra mensal',
      created_at: nowISO,
      updated_at: nowISO,
    },
    {
      id: 13,
      user_id: DEMO_USER_ID,
      category_id: 13, // Freelance
      description: 'Projeto Freelance — Landing Page',
      amount: 1250.0,
      date: clampToMonth(addDaysISO(today, 7), monthKey),
      paid_at: null,
      type: 'income',
      payment_method: 'checking',
      bill_type: 'variable',
      is_recurring: false,
      status: 'pending',
      is_invoice_payment: false,
      notes: 'Previsão de recebimento',
      created_at: nowISO,
      updated_at: nowISO,
    },
  ];

  const checkingInitial = 1450.0;
  const creditLimit = 4500.0;
  const computed = computeBalances(checkingInitial, creditLimit, transactions);

  const account: AccountBalance = {
    id: 1,
    user_id: DEMO_USER_ID,
    checking_initial_balance: checkingInitial,
    checking_balance: computed.checkingBalance,
    credit_limit: creditLimit,
    credit_used: computed.creditUsed,
    credit_closing_day: 25,
    credit_due_day: 5,
    created_at: nowISO,
    updated_at: nowISO,
  };

  return {
    account,
    categories,
    transactions,
    nextCategoryId: 100,
    nextTransactionId: 100,
  };
}

function syncAccount(state: DemoState): DemoState {
  const computed = computeBalances(
    state.account.checking_initial_balance,
    state.account.credit_limit,
    state.transactions,
  );
  return {
    ...state,
    account: {
      ...state.account,
      checking_balance: computed.checkingBalance,
      credit_used: computed.creditUsed,
      updated_at: new Date().toISOString(),
    },
  };
}

export function loadDemoState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed && parsed.account && Array.isArray(parsed.categories) && Array.isArray(parsed.transactions)) {
        return syncAccount(parsed);
      }
    }
  } catch {
    // fallback para seed inicial
  }
  const initial = createInitialDemoState();
  saveDemoState(initial);
  return initial;
}

export function saveDemoState(state: DemoState): DemoState {
  const synced = syncAccount(state);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
  return synced;
}

export function resetDemoState(): DemoState {
  const initial = createInitialDemoState();
  return saveDemoState(initial);
}

export function demoUpdateAccount(payload: AccountBalanceUpdate): DemoState {
  const state = loadDemoState();
  state.account = {
    ...state.account,
    checking_initial_balance: payload.checking_initial_balance,
    credit_limit: payload.credit_limit,
    credit_closing_day: payload.credit_closing_day,
    credit_due_day: payload.credit_due_day,
    updated_at: new Date().toISOString(),
  };
  return saveDemoState(state);
}

export function demoCreateCategory(payload: CategoryInput): DemoState {
  const state = loadDemoState();
  const normalizedName = payload.name.trim();
  const duplicate = state.categories.some(
    (c) => c.kind === payload.kind && c.name.toLowerCase() === normalizedName.toLowerCase(),
  );
  if (duplicate) {
    throw new Error('Já existe uma categoria com este nome neste grupo.');
  }

  const created: Category = {
    id: state.nextCategoryId++,
    user_id: DEMO_USER_ID,
    name: normalizedName,
    kind: payload.kind,
    bill_type: payload.bill_type,
    color: payload.color,
    icon: payload.icon,
    is_default: false,
    created_at: new Date().toISOString(),
  };
  state.categories.push(created);
  return saveDemoState(state);
}

export function demoUpdateCategory(id: number, payload: CategoryInput): DemoState {
  const state = loadDemoState();
  const idx = state.categories.findIndex((c) => c.id === id);
  if (idx === -1 || state.categories[idx].is_default) {
    throw new Error('Apenas categorias personalizadas podem ser editadas.');
  }
  const normalizedName = payload.name.trim();
  const duplicate = state.categories.some(
    (c) =>
      c.id !== id &&
      c.kind === payload.kind &&
      c.name.toLowerCase() === normalizedName.toLowerCase(),
  );
  if (duplicate) {
    throw new Error('Já existe uma categoria com este nome neste grupo.');
  }

  state.categories[idx] = {
    ...state.categories[idx],
    name: normalizedName,
    kind: payload.kind,
    bill_type: payload.bill_type,
    color: payload.color,
    icon: payload.icon,
  };
  return saveDemoState(state);
}

export function demoDeleteCategory(id: number): DemoState {
  const state = loadDemoState();
  const target = state.categories.find((c) => c.id === id);
  if (!target || target.is_default) {
    throw new Error('Categorias padrão não podem ser removidas.');
  }
  state.categories = state.categories.filter((c) => c.id !== id);
  state.transactions = state.transactions.map((t) =>
    t.category_id === id ? { ...t, category_id: null } : t,
  );
  return saveDemoState(state);
}

export function demoCreateTransaction(payload: TransactionInput): DemoState {
  const state = loadDemoState();
  const nowISO = new Date().toISOString();
  const created: Transaction = {
    id: state.nextTransactionId++,
    user_id: DEMO_USER_ID,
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
    created_at: nowISO,
    updated_at: nowISO,
  };
  state.transactions.unshift(created);
  return saveDemoState(state);
}

export function demoUpdateTransaction(id: number, payload: TransactionInput): DemoState {
  const state = loadDemoState();
  const idx = state.transactions.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error('Lançamento não encontrado.');

  state.transactions[idx] = {
    ...state.transactions[idx],
    category_id: payload.category_id,
    description: payload.description.trim(),
    amount: payload.amount,
    date: payload.date,
    paid_at: payload.status === 'paid' ? (payload.paid_at ?? state.transactions[idx].paid_at ?? getTodayISO()) : null,
    type: payload.type,
    payment_method: payload.payment_method,
    bill_type: payload.bill_type,
    is_recurring: payload.is_recurring,
    status: payload.status,
    is_invoice_payment: Boolean(payload.is_invoice_payment),
    notes: payload.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  return saveDemoState(state);
}

export function demoDeleteTransaction(id: number): DemoState {
  const state = loadDemoState();
  state.transactions = state.transactions.filter((t) => t.id !== id);
  return saveDemoState(state);
}

export function demoSettleBill(tx: Transaction, payload: SettleBillPayload): DemoState {
  const state = loadDemoState();
  const nowISO = new Date().toISOString();
  const idx = state.transactions.findIndex((t) => t.id === tx.id);
  if (idx === -1) throw new Error('Conta não encontrada.');

  state.transactions[idx] = {
    ...state.transactions[idx],
    status: 'paid',
    payment_method: payload.payment_method,
    paid_at: payload.paid_at,
    amount: payload.amount,
    updated_at: nowISO,
  };

  if (payload.schedule_next_month && tx.bill_type === 'fixed' && tx.is_recurring) {
    const nextDate = addMonthsISO(tx.date, 1);
    const nextMonth = toMonthKey(nextDate);
    const alreadyExists = state.transactions.some(
      (item) =>
        item.type === tx.type &&
        item.bill_type === 'fixed' &&
        toMonthKey(item.date) === nextMonth &&
        item.description.toLowerCase() === tx.description.toLowerCase(),
    );

    if (!alreadyExists) {
      state.transactions.push({
        id: state.nextTransactionId++,
        user_id: DEMO_USER_ID,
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
        created_at: nowISO,
        updated_at: nowISO,
      });
    }
  }

  return saveDemoState(state);
}

export function demoDuplicateRecurringBills(sourceMonthKey: string): {
  state: DemoState;
  createdCount: number;
} {
  const state = loadDemoState();
  const nowISO = new Date().toISOString();
  const sourceRecurring = state.transactions.filter(
    (t) =>
      t.type === 'expense' &&
      !t.is_invoice_payment &&
      t.bill_type === 'fixed' &&
      t.is_recurring &&
      toMonthKey(t.date) === sourceMonthKey,
  );

  let createdCount = 0;
  for (const bill of sourceRecurring) {
    const nextDate = addMonthsISO(bill.date, 1);
    const nextMonth = toMonthKey(nextDate);
    const exists = state.transactions.some(
      (t) =>
        t.type === 'expense' &&
        t.bill_type === 'fixed' &&
        toMonthKey(t.date) === nextMonth &&
        t.description.toLowerCase() === bill.description.toLowerCase(),
    );
    if (!exists) {
      state.transactions.push({
        id: state.nextTransactionId++,
        user_id: DEMO_USER_ID,
        category_id: bill.category_id,
        description: bill.description,
        amount: bill.amount,
        date: nextDate,
        paid_at: null,
        type: 'expense',
        payment_method: bill.payment_method,
        bill_type: 'fixed',
        is_recurring: true,
        status: 'pending',
        is_invoice_payment: false,
        notes: bill.notes,
        created_at: nowISO,
        updated_at: nowISO,
      });
      createdCount += 1;
    }
  }

  return { state: saveDemoState(state), createdCount };
}
