import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Plus,
  Repeat,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { AccountBalance, Category, Transaction } from '../types/database';
import {
  formatDateShortBR,
  formatMonthLabel,
  getBillUrgency,
  getTodayISO,
  toMonthKey,
} from '../utils/dates';
import { computeCategoryBreakdown, type MonthlySummary } from '../utils/finance';
import { formatBRL } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import type { TransactionModalPreset } from './TransactionModal';

export type AppTab = 'dashboard' | 'bills' | 'transactions' | 'categories';

interface DashboardViewProps {
  account: AccountBalance;
  categories: Category[];
  transactions: Transaction[];
  summary: MonthlySummary;
  monthKey: string;
  onNavigate: (tab: AppTab) => void;
  onOpenNewTransaction: (preset?: TransactionModalPreset) => void;
  onEditTransaction: (tx: Transaction) => void;
  onSettleBill: (bill: Transaction) => void;
  onOpenPayInvoice: () => void;
  onOpenAccountSettings: () => void;
}

export function DashboardView({
  account,
  categories,
  transactions,
  summary,
  monthKey,
  onNavigate,
  onOpenNewTransaction,
  onEditTransaction,
  onSettleBill,
  onOpenPayInvoice,
  onOpenAccountSettings,
}: DashboardViewProps) {
  const [breakdownFilter, setBreakdownFilter] = useState<'all' | 'fixed' | 'variable'>('all');
  const todayISO = getTodayISO();

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    for (const cat of categories) map.set(cat.id, cat);
    return map;
  }, [categories]);

  const breakdown = useMemo(
    () => computeCategoryBreakdown(transactions, categories, monthKey, breakdownFilter),
    [transactions, categories, monthKey, breakdownFilter],
  );

  // Próximas contas a pagar (pendentes do mês + vencidas anteriores), ordenadas pela mais urgente
  const urgentBills = useMemo(() => {
    return transactions
      .filter((tx) => {
        if (tx.type !== 'expense' || tx.status !== 'pending' || tx.is_invoice_payment) return false;
        const txMonth = toMonthKey(tx.date);
        return txMonth === monthKey || (txMonth < monthKey && tx.date < todayISO);
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5);
  }, [transactions, monthKey, todayISO]);

  // Últimos 6 lançamentos do mês selecionado
  const recentTransactions = useMemo(() => {
    return transactions
      .filter((tx) => toMonthKey(tx.date) === monthKey)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .slice(0, 6);
  }, [transactions, monthKey]);

  const progressColor =
    summary.creditUsagePercent >= 95
      ? 'bg-rose-400'
      : summary.creditUsagePercent >= 75
        ? 'bg-amber-400'
        : 'bg-indigo-400';

  const clampedProgress = Math.min(100, Math.max(0, summary.creditUsagePercent));
  const totalAlerts = summary.overdueCount + summary.dueTodayCount + summary.priorOverdueBillsCount;

  return (
    <div className="space-y-6">
      {/* Alerta se houver contas vencidas de meses anteriores */}
      {summary.priorOverdueBillsCount > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="text-sm">
              <p className="font-bold text-rose-900">
                Você tem {summary.priorOverdueBillsCount}{' '}
                {summary.priorOverdueBillsCount === 1
                  ? 'conta vencida de mês anterior'
                  : 'contas vencidas de meses anteriores'}
              </p>
              <p className="text-xs text-rose-700">
                Total em atraso anterior:{' '}
                <strong className="tabular-nums">{formatBRL(summary.priorOverdueBillsTotal)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('bills')}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
          >
            Resolver agora
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. RESUMO GERAL — 4 KPI Cards */}
      <section aria-label="Resumo geral" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Conta Corrente */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Conta Corrente
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`tabular-nums mt-3 text-2xl font-extrabold tracking-tight ${
              summary.checkingBalance < 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatBRL(summary.checkingBalance)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Saldo real disponível (PIX / Débito)</p>
        </article>

        {/* KPI 2: Crédito Utilizado */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Crédito Utilizado
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <CreditCard className="h-4 w-4" />
            </span>
          </div>
          <p className="tabular-nums mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
            {formatBRL(Math.max(0, summary.creditUsed))}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {summary.creditLimit > 0 ? (
              <>
                <span className="tabular-nums font-semibold text-indigo-600">
                  {summary.creditUsagePercent.toFixed(0)}%
                </span>{' '}
                do limite · livre{' '}
                <span className="tabular-nums font-medium text-slate-700">
                  {formatBRL(summary.creditAvailable)}
                </span>
              </>
            ) : (
              'Defina o limite do cartão para acompanhar'
            )}
          </p>
        </article>

        {/* KPI 3: Contas a Pagar no mês */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              A Pagar ({formatMonthLabel(monthKey, true)})
            </span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                summary.overdueCount > 0
                  ? 'bg-rose-50 text-rose-600'
                  : summary.dueTodayCount > 0
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-sky-50 text-sky-600'
              }`}
            >
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <p className="tabular-nums mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
            {formatBRL(summary.monthPendingBills)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            {summary.overdueCount > 0 && (
              <span className="rounded-md bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700">
                {summary.overdueCount} vencida{summary.overdueCount > 1 ? 's' : ''}
              </span>
            )}
            {summary.dueTodayCount > 0 && (
              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700">
                {summary.dueTodayCount} hoje
              </span>
            )}
            {summary.overdueCount === 0 && summary.dueTodayCount === 0 && (
              <span className="text-slate-500">
                {summary.upcomingCount > 0
                  ? `${summary.upcomingCount} conta${summary.upcomingCount > 1 ? 's' : ''} a vencer`
                  : 'Tudo quitado no mês'}
              </span>
            )}
          </div>
        </article>

        {/* KPI 4: Saldo Previsto */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Saldo Previsto
            </span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                summary.projectedBalance >= 0
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`tabular-nums mt-3 text-2xl font-extrabold tracking-tight ${
              summary.projectedBalance >= 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {formatBRL(summary.projectedBalance)}
          </p>
          <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
            Conta − A Pagar − Fatura
            {summary.monthPendingIncome > 0 && (
              <>
                {' · '}
                <span className="tabular-nums font-medium text-emerald-700">
                  +{formatBRL(summary.monthPendingIncome)} a receber
                </span>
              </>
            )}
          </p>
        </article>
      </section>

      {/* 2. GESTÃO DE CAIXA — Saldos Separados (Conta Corrente vs Cartão de Crédito) */}
      <section aria-label="Saldos separados" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Card Dinheiro / Conta Corrente */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6 lg:col-span-6">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
                  <Wallet className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Dinheiro / Conta Corrente</h2>
                  <p className="text-xs text-slate-500">
                    Entradas somam · Débito, PIX e dinheiro abatem na hora
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccountSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Ajustar
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-slate-500">Saldo disponível</span>
                <p
                  className={`tabular-nums text-3xl font-extrabold tracking-tight ${
                    summary.checkingBalance < 0 ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {formatBRL(summary.checkingBalance)}
                </p>
              </div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                Inicial: <span className="tabular-nums">{formatBRL(account.checking_initial_balance)}</span>
              </span>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-emerald-50/70 p-3 ring-1 ring-emerald-100">
                <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-800">
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  Entradas
                </span>
                <p className="tabular-nums mt-1 text-sm font-bold text-emerald-700 sm:text-base">
                  {formatBRL(summary.monthCheckingIncome)}
                </p>
              </div>

              <div className="rounded-2xl bg-rose-50/70 p-3 ring-1 ring-rose-100">
                <span className="flex items-center gap-1 text-[11px] font-medium text-rose-800">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Saídas
                </span>
                <p className="tabular-nums mt-1 text-sm font-bold text-rose-700 sm:text-base">
                  {formatBRL(summary.monthCheckingExpenses)}
                </p>
              </div>

              <div className="rounded-2xl bg-slate-100/80 p-3 ring-1 ring-slate-200/70">
                <span className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <CreditCard className="h-3.5 w-3.5" />
                  Faturas
                </span>
                <p className="tabular-nums mt-1 text-sm font-bold text-slate-800 sm:text-base">
                  {formatBRL(summary.monthInvoicePayments)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() =>
                onOpenNewTransaction({ type: 'income', payment_method: 'checking', status: 'paid' })
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Registrar Receita
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenNewTransaction({ type: 'expense', payment_method: 'checking', status: 'paid' })
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" />
              Saída Débito/PIX
            </button>
          </div>
        </div>

        {/* Card Crédito / Cartão */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-slate-900 p-5 text-white shadow-sm sm:p-6 lg:col-span-6">
          <div
            className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 left-10 h-48 w-48 rounded-full bg-emerald-500/10 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-indigo-300 ring-1 ring-white/15">
                  <CreditCard className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">Crédito / Cartão</h2>
                  <p className="text-xs text-slate-400">
                    Fecha dia {account.credit_closing_day} · Vence dia {account.credit_due_day}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccountSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Limite
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4">
              <div>
                <span className="text-xs font-medium text-slate-400">Fatura em aberto</span>
                <p className="tabular-nums mt-0.5 text-3xl font-extrabold tracking-tight text-white">
                  {formatBRL(Math.max(0, summary.creditUsed))}
                </p>
                {summary.creditUsed < 0 && (
                  <span className="mt-0.5 block text-[11px] text-emerald-400">
                    Crédito positivo de {formatBRL(Math.abs(summary.creditUsed))}
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="text-xs font-medium text-slate-400">Limite disponível</span>
                <p
                  className={`tabular-nums mt-0.5 text-xl font-bold sm:text-2xl ${
                    summary.creditAvailable < 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {formatBRL(summary.creditAvailable)}
                </p>
                <span className="tabular-nums text-[11px] text-slate-400">
                  de {formatBRL(summary.creditLimit)}
                </span>
              </div>
            </div>

            {/* Barra de progresso do limite */}
            <div className="mt-5 space-y-2">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${progressColor}`}
                  style={{ width: `${clampedProgress}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Compras no mês:{' '}
                  <strong className="tabular-nums text-slate-200">
                    {formatBRL(summary.monthCreditSpend)}
                  </strong>
                </span>
                <span className="tabular-nums font-semibold text-slate-200">
                  {summary.creditLimit > 0
                    ? `${summary.creditUsagePercent.toFixed(1)}% utilizado`
                    : 'Sem limite definido'}
                </span>
              </div>
            </div>
          </div>

          <div className="relative mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={onOpenPayInvoice}
              disabled={summary.creditUsed <= 0}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Pagar Fatura
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenNewTransaction({ type: 'expense', payment_method: 'credit', status: 'paid' })
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
              Compra no Crédito
            </button>
          </div>
        </div>
      </section>

      {/* 3. PRÓXIMAS CONTAS A PAGAR + GASTOS POR CATEGORIA */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Próximas Contas */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Próximas Contas a Pagar</h2>
                {totalAlerts > 0 && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                    {totalAlerts} urgente{totalAlerts > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Dê baixa escolhendo Conta Corrente ou Crédito
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 transition hover:text-slate-950"
            >
              Ver todas
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {urgentBills.length === 0 ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                Nenhuma conta pendente neste mês
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Você pode agendar contas fixas ou variáveis a qualquer momento.
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenNewTransaction({
                    type: 'expense',
                    status: 'pending',
                    bill_type: 'fixed',
                    is_recurring: true,
                  })
                }
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Agendar conta
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {urgentBills.map((bill) => {
                const cat = bill.category_id ? categoryMap.get(bill.category_id) : undefined;
                const urgency = getBillUrgency(bill.date, bill.status, todayISO);
                const badgeClass =
                  urgency.state === 'overdue'
                    ? 'bg-rose-50 text-rose-700 ring-rose-200'
                    : urgency.state === 'due_today'
                      ? 'bg-amber-50 text-amber-800 ring-amber-200'
                      : 'bg-sky-50 text-sky-700 ring-sky-200';

                return (
                  <li
                    key={bill.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: cat?.color ?? '#64748b' }}
                      >
                        <CategoryIcon name={cat?.icon} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {bill.description}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-semibold ring-1 ring-inset ${badgeClass}`}
                          >
                            {urgency.label}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">{formatDateShortBR(bill.date)}</span>
                          {bill.bill_type === 'fixed' && (
                            <span className="inline-flex items-center gap-0.5 text-indigo-600">
                              <Repeat className="h-3 w-3" />
                              Fixa
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="tabular-nums text-sm font-bold text-slate-900">
                        {formatBRL(bill.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSettleBill(bill)}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                      >
                        Pagar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Gastos por Categoria */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6 xl:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Despesas por Categoria</h2>
              <p className="text-xs text-slate-500">
                Pagas e pendentes em {formatMonthLabel(monthKey)}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px]">
              {(
                [
                  ['all', 'Todas'],
                  ['fixed', 'Fixas'],
                  ['variable', 'Variáveis'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setBreakdownFilter(value)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    breakdownFilter === value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {breakdown.length === 0 ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">Sem despesas neste filtro</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Os gráficos aparecem automaticamente conforme você registra gastos.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-3.5">
              {breakdown.slice(0, 6).map((item) => (
                <div key={item.categoryId ?? 'none'} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: item.color }}
                      >
                        <CategoryIcon name={item.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate font-semibold text-slate-800">{item.name}</span>
                      <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline">
                        {item.billType === 'fixed' ? 'Fixa' : 'Variável'}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-2">
                      <span className="tabular-nums font-bold text-slate-900">
                        {formatBRL(item.total)}
                      </span>
                      <span className="tabular-nums w-9 text-right text-[11px] font-medium text-slate-400">
                        {item.percentage.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(3, item.percentage)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
              {breakdown.length > 6 && (
                <p className="pt-1 text-center text-[11px] text-slate-400">
                  + {breakdown.length - 6} categoria{breakdown.length - 6 > 1 ? 's' : ''} no extrato
                  completo
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 4. MOVIMENTAÇÕES RECENTES */}
      <section className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Lançamentos Recentes</h2>
            <p className="text-xs text-slate-500">
              Movimentações mais recentes de {formatMonthLabel(monthKey)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 transition hover:text-slate-950"
          >
            Extrato completo
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <p className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center text-xs text-slate-500">
            Nenhum lançamento registrado em {formatMonthLabel(monthKey)}.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {recentTransactions.map((tx) => {
              const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
              const isIncome = tx.type === 'income';
              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-slate-50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{
                          backgroundColor: tx.is_invoice_payment
                            ? '#0f172a'
                            : (cat?.color ?? (isIncome ? '#059669' : '#64748b')),
                        }}
                      >
                        <CategoryIcon
                          name={tx.is_invoice_payment ? 'credit-card' : cat?.icon}
                          className="h-4 w-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {tx.description}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span>{formatDateShortBR(tx.date)}</span>
                          <span>·</span>
                          <span>
                            {tx.is_invoice_payment
                              ? 'Pagamento de fatura'
                              : (cat?.name ?? 'Sem categoria')}
                          </span>
                          <span>·</span>
                          <span
                            className={
                              tx.payment_method === 'credit'
                                ? 'font-medium text-indigo-600'
                                : 'text-slate-500'
                            }
                          >
                            {tx.payment_method === 'credit' ? 'Crédito' : 'Conta Corrente'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`tabular-nums text-sm font-bold ${
                          isIncome
                            ? 'text-emerald-600'
                            : tx.is_invoice_payment
                              ? 'text-indigo-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {isIncome ? '+' : '-'} {formatBRL(tx.amount)}
                      </p>
                      <span
                        className={`mt-0.5 inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          tx.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {tx.status === 'paid' ? (isIncome ? 'Recebido' : 'Pago') : 'Pendente'}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
