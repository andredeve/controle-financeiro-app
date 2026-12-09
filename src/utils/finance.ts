import type { AccountBalance, Category, Transaction } from '../types/database';
import { getBillUrgency, getTodayISO, toMonthKey } from './dates';
import { roundMoney } from './format';

export interface AccountDeltas {
  checkingDelta: number;
  creditUsed: number;
  checkingBalance: number;
  creditAvailable: number;
  creditUsagePercent: number;
}

/**
 * Recalcula saldos reais com a MESMA fórmula dos triggers do Postgres,
 * garantindo paridade 1:1 entre Supabase e Modo Demo.
 */
export function computeBalances(
  checkingInitialBalance: number,
  creditLimit: number,
  transactions: Transaction[],
): AccountDeltas {
  let checkingDelta = 0;
  let creditUsed = 0;

  for (const tx of transactions) {
    if (tx.status !== 'paid') continue;
    const amount = Number(tx.amount) || 0;

    if (tx.payment_method === 'checking') {
      if (tx.type === 'income') {
        checkingDelta += amount;
      } else {
        checkingDelta -= amount;
        if (tx.is_invoice_payment) {
          creditUsed -= amount;
        }
      }
    } else if (tx.payment_method === 'credit') {
      if (tx.type === 'expense') {
        creditUsed += amount;
      } else {
        creditUsed -= amount;
      }
    }
  }

  const normalizedCheckingDelta = roundMoney(checkingDelta);
  const normalizedChecking = roundMoney(checkingInitialBalance + normalizedCheckingDelta);
  const normalizedCreditUsed = roundMoney(creditUsed);
  const creditAvailable = roundMoney(creditLimit - normalizedCreditUsed);
  const creditUsagePercent =
    creditLimit > 0 ? Math.max(0, Math.min(100, (normalizedCreditUsed / creditLimit) * 100)) : 0;

  return {
    checkingDelta: normalizedCheckingDelta,
    creditUsed: normalizedCreditUsed,
    checkingBalance: normalizedChecking,
    creditAvailable,
    creditUsagePercent,
  };
}

export interface MonthlySummary {
  /** Saldo real atual em Conta Corrente / Dinheiro */
  checkingBalance: number;
  /** Fatura em aberto / limite utilizado no Crédito */
  creditUsed: number;
  /** Limite total configurado */
  creditLimit: number;
  /** Limite disponível (creditLimit - creditUsed) */
  creditAvailable: number;
  /** Percentual de uso do cartão (0 a 100+) */
  creditUsagePercent: number;
  /** Entradas pagas na Conta Corrente no mês */
  monthCheckingIncome: number;
  /** Saídas pagas na Conta Corrente no mês (excluindo pagamento de fatura) */
  monthCheckingExpenses: number;
  /** Pagamentos de fatura realizados no mês */
  monthInvoicePayments: number;
  /** Compras pagas no Crédito no mês */
  monthCreditSpend: number;
  /** Total de despesas no mês (pagas + pendentes, excluindo pagamento de fatura p/ não duplicar) */
  monthTotalExpenses: number;
  /** Total de receitas pendentes no mês */
  monthPendingIncome: number;
  /** Total de contas a pagar (despesas pendentes) no mês selecionado */
  monthPendingBills: number;
  /** Contas a pagar pendentes vencidas de meses ANTERIORES */
  priorOverdueBillsTotal: number;
  priorOverdueBillsCount: number;
  /** Contagens de urgência dentro do mês selecionado */
  overdueCount: number;
  overdueTotal: number;
  dueTodayCount: number;
  dueTodayTotal: number;
  upcomingCount: number;
  upcomingTotal: number;
  paidBillsCount: number;
  paidBillsTotal: number;
  /**
   * Saldo previsto após pagar contas do mês + fatura em aberto do crédito.
   * Invariante: dar baixa em uma conta (por conta ou crédito) ou pagar a fatura
   * preserva exatamente este valor!
   */
  projectedBalance: number;
  /** Saldo previsto incluindo também receitas pendentes do mês */
  projectedBalanceWithIncome: number;
}

export function computeMonthlySummary(
  account: AccountBalance,
  transactions: Transaction[],
  monthKey: string,
  todayISO: string = getTodayISO(),
): MonthlySummary {
  const checkingBalance = roundMoney(Number(account.checking_balance) || 0);
  const creditUsed = roundMoney(Number(account.credit_used) || 0);
  const creditLimit = roundMoney(Number(account.credit_limit) || 0);
  const creditAvailable = roundMoney(creditLimit - creditUsed);
  const creditUsagePercent =
    creditLimit > 0 ? Math.max(0, (creditUsed / creditLimit) * 100) : 0;

  let monthCheckingIncome = 0;
  let monthCheckingExpenses = 0;
  let monthInvoicePayments = 0;
  let monthCreditSpend = 0;
  let monthTotalExpenses = 0;
  let monthPendingIncome = 0;
  let monthPendingBills = 0;

  let priorOverdueBillsTotal = 0;
  let priorOverdueBillsCount = 0;

  let overdueCount = 0;
  let overdueTotal = 0;
  let dueTodayCount = 0;
  let dueTodayTotal = 0;
  let upcomingCount = 0;
  let upcomingTotal = 0;
  let paidBillsCount = 0;
  let paidBillsTotal = 0;

  for (const tx of transactions) {
    const amount = Number(tx.amount) || 0;
    const txMonth = toMonthKey(tx.date);

    // Contas atrasadas de meses anteriores ao mês visualizado
    if (
      tx.type === 'expense' &&
      tx.status === 'pending' &&
      !tx.is_invoice_payment &&
      txMonth < monthKey &&
      tx.date < todayISO
    ) {
      priorOverdueBillsTotal += amount;
      priorOverdueBillsCount += 1;
    }

    if (txMonth !== monthKey) continue;

    if (tx.type === 'income') {
      if (tx.status === 'paid' && tx.payment_method === 'checking') {
        monthCheckingIncome += amount;
      } else if (tx.status === 'pending') {
        monthPendingIncome += amount;
      }
      continue;
    }

    // Despesas
    if (tx.is_invoice_payment) {
      if (tx.status === 'paid') {
        monthInvoicePayments += amount;
      }
      continue;
    }

    monthTotalExpenses += amount;

    if (tx.status === 'paid') {
      paidBillsCount += 1;
      paidBillsTotal += amount;
      if (tx.payment_method === 'checking') {
        monthCheckingExpenses += amount;
      } else {
        monthCreditSpend += amount;
      }
    } else {
      monthPendingBills += amount;
      const urgency = getBillUrgency(tx.date, tx.status, todayISO);
      if (urgency.state === 'overdue') {
        overdueCount += 1;
        overdueTotal += amount;
      } else if (urgency.state === 'due_today') {
        dueTodayCount += 1;
        dueTodayTotal += amount;
      } else {
        upcomingCount += 1;
        upcomingTotal += amount;
      }
    }
  }

  const openCreditDebt = Math.max(0, creditUsed);
  const projectedBalance = roundMoney(checkingBalance - monthPendingBills - openCreditDebt);
  const projectedBalanceWithIncome = roundMoney(projectedBalance + monthPendingIncome);

  return {
    checkingBalance,
    creditUsed,
    creditLimit,
    creditAvailable,
    creditUsagePercent,
    monthCheckingIncome: roundMoney(monthCheckingIncome),
    monthCheckingExpenses: roundMoney(monthCheckingExpenses),
    monthInvoicePayments: roundMoney(monthInvoicePayments),
    monthCreditSpend: roundMoney(monthCreditSpend),
    monthTotalExpenses: roundMoney(monthTotalExpenses),
    monthPendingIncome: roundMoney(monthPendingIncome),
    monthPendingBills: roundMoney(monthPendingBills),
    priorOverdueBillsTotal: roundMoney(priorOverdueBillsTotal),
    priorOverdueBillsCount,
    overdueCount,
    overdueTotal: roundMoney(overdueTotal),
    dueTodayCount,
    dueTodayTotal: roundMoney(dueTodayTotal),
    upcomingCount,
    upcomingTotal: roundMoney(upcomingTotal),
    paidBillsCount,
    paidBillsTotal: roundMoney(paidBillsTotal),
    projectedBalance,
    projectedBalanceWithIncome,
  };
}

export interface CategoryBreakdownItem {
  categoryId: number | null;
  name: string;
  color: string;
  icon: string;
  billType: 'fixed' | 'variable';
  total: number;
  paid: number;
  pending: number;
  count: number;
  percentage: number;
}

export function computeCategoryBreakdown(
  transactions: Transaction[],
  categories: Category[],
  monthKey: string,
  filterBillType: 'all' | 'fixed' | 'variable' = 'all',
): CategoryBreakdownItem[] {
  const catMap = new Map<number, Category>();
  for (const cat of categories) {
    catMap.set(cat.id, cat);
  }

  const grouped = new Map<string, CategoryBreakdownItem>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.is_invoice_payment) continue;
    if (toMonthKey(tx.date) !== monthKey) continue;
    if (filterBillType !== 'all' && tx.bill_type !== filterBillType) continue;

    const amount = Number(tx.amount) || 0;
    grandTotal += amount;

    const cat = tx.category_id !== null ? catMap.get(tx.category_id) : undefined;
    const key = cat ? String(cat.id) : 'uncategorized';

    const existing = grouped.get(key) ?? {
      categoryId: cat?.id ?? null,
      name: cat?.name ?? 'Sem categoria',
      color: cat?.color ?? '#94a3b8',
      icon: cat?.icon ?? 'tag',
      billType: cat?.bill_type ?? tx.bill_type,
      total: 0,
      paid: 0,
      pending: 0,
      count: 0,
      percentage: 0,
    };

    existing.total = roundMoney(existing.total + amount);
    if (tx.status === 'paid') {
      existing.paid = roundMoney(existing.paid + amount);
    } else {
      existing.pending = roundMoney(existing.pending + amount);
    }
    existing.count += 1;
    grouped.set(key, existing);
  }

  const items = Array.from(grouped.values()).sort((a, b) => b.total - a.total);
  for (const item of items) {
    item.percentage = grandTotal > 0 ? (item.total / grandTotal) * 100 : 0;
  }
  return items;
}
