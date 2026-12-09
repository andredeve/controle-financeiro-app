import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  CopyPlus,
  CreditCard,
  Loader2,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Category, Transaction } from '../types/database';
import {
  formatDateBR,
  formatMonthLabel,
  getBillUrgency,
  getTodayISO,
  shiftMonthKey,
  toMonthKey,
  type BillUrgency,
} from '../utils/dates';
import type { MonthlySummary } from '../utils/finance';
import { formatBRL, roundMoney } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import type { TransactionModalPreset } from './TransactionModal';

interface BillsViewProps {
  categories: Category[];
  transactions: Transaction[];
  summary: MonthlySummary;
  monthKey: string;
  onOpenNewTransaction: (preset?: TransactionModalPreset) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: number) => Promise<void>;
  onSettleBill: (bill: Transaction) => void;
  onReopenBill: (bill: Transaction) => Promise<void>;
  onDuplicateRecurring: (sourceMonthKey: string) => Promise<void>;
}

export function BillsView({
  categories,
  transactions,
  summary,
  monthKey,
  onOpenNewTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onSettleBill,
  onReopenBill,
  onDuplicateRecurring,
}: BillsViewProps) {
  const [billTypeFilter, setBillTypeFilter] = useState<'all' | 'fixed' | 'variable'>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<'pending_all' | 'all' | BillUrgency>(
    'pending_all',
  );
  const [includePriorOverdue, setIncludePriorOverdue] = useState(true);
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [duplicating, setDuplicating] = useState(false);

  const todayISO = getTodayISO();

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const hasRecurringInMonth = useMemo(
    () =>
      transactions.some(
        (t) =>
          t.type === 'expense' &&
          !t.is_invoice_payment &&
          t.bill_type === 'fixed' &&
          t.is_recurring &&
          toMonthKey(t.date) === monthKey,
      ),
    [transactions, monthKey],
  );

  const filteredBills = useMemo(() => {
    const query = search.trim().toLowerCase();

    return transactions
      .filter((tx) => {
        if (tx.type !== 'expense' || tx.is_invoice_payment) return false;
        const txMonth = toMonthKey(tx.date);
        const isPriorOverdue =
          includePriorOverdue && tx.status === 'pending' && txMonth < monthKey && tx.date < todayISO;
        if (txMonth !== monthKey && !isPriorOverdue) return false;

        if (billTypeFilter !== 'all' && tx.bill_type !== billTypeFilter) return false;

        const urgency = getBillUrgency(tx.date, tx.status, todayISO);
        if (urgencyFilter === 'pending_all' && tx.status !== 'pending') return false;
        if (
          urgencyFilter !== 'pending_all' &&
          urgencyFilter !== 'all' &&
          urgency.state !== urgencyFilter
        ) {
          return false;
        }

        if (query) {
          const catName = tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? '') : '';
          const haystack = `${tx.description} ${catName} ${tx.notes ?? ''}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Pendentes sempre primeiro, ordenadas por vencimento mais antigo -> mais novo
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return a.date.localeCompare(b.date) || a.id - b.id;
      });
  }, [
    transactions,
    monthKey,
    todayISO,
    includePriorOverdue,
    billTypeFilter,
    urgencyFilter,
    search,
    categoryMap,
  ]);

  const filteredTotal = useMemo(
    () => roundMoney(filteredBills.reduce((acc, item) => acc + item.amount, 0)),
    [filteredBills],
  );

  const overdueTotalCombined = roundMoney(
    summary.overdueTotal + (includePriorOverdue ? summary.priorOverdueBillsTotal : 0),
  );
  const overdueCountCombined =
    summary.overdueCount + (includePriorOverdue ? summary.priorOverdueBillsCount : 0);

  async function handleDuplicate() {
    setDuplicating(true);
    try {
      await onDuplicateRecurring(monthKey);
    } finally {
      setDuplicating(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e ações */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
            Contas a Pagar
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Gerencie contas fixas e variáveis de {formatMonthLabel(monthKey)} e dê baixa no caixa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasRecurringInMonth && (
            <button
              type="button"
              onClick={handleDuplicate}
              disabled={duplicating}
              title={`Copia contas fixas recorrentes para ${formatMonthLabel(shiftMonthKey(monthKey, 1))}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60"
            >
              {duplicating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CopyPlus className="h-3.5 w-3.5 text-indigo-600" />
              )}
              Repetir fixas p/ {formatMonthLabel(shiftMonthKey(monthKey, 1), true)}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onOpenNewTransaction({
                type: 'expense',
                status: 'pending',
                bill_type: billTypeFilter === 'variable' ? 'variable' : 'fixed',
                is_recurring: billTypeFilter !== 'variable',
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Nova Conta
          </button>
        </div>
      </div>

      {/* Cards clicáveis de indicadores visuais (Vencidas / Hoje / A vencer / Pagas) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setUrgencyFilter(urgencyFilter === 'overdue' ? 'pending_all' : 'overdue')}
          className={`flex flex-col rounded-2xl border p-4 text-left transition ${
            urgencyFilter === 'overdue'
              ? 'border-rose-500 bg-rose-50 ring-2 ring-rose-500/20'
              : 'border-slate-200/90 bg-white hover:border-rose-200 hover:bg-rose-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700">Vencidas</span>
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-rose-100 px-1.5 text-[11px] font-bold text-rose-700">
              {overdueCountCombined}
            </span>
          </div>
          <p className="tabular-nums mt-2 text-lg font-extrabold text-rose-700 sm:text-xl">
            {formatBRL(overdueTotalCombined)}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setUrgencyFilter(urgencyFilter === 'due_today' ? 'pending_all' : 'due_today')
          }
          className={`flex flex-col rounded-2xl border p-4 text-left transition ${
            urgencyFilter === 'due_today'
              ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-500/20'
              : 'border-slate-200/90 bg-white hover:border-amber-200 hover:bg-amber-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800">Vencendo hoje</span>
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-bold text-amber-800">
              {summary.dueTodayCount}
            </span>
          </div>
          <p className="tabular-nums mt-2 text-lg font-extrabold text-amber-800 sm:text-xl">
            {formatBRL(summary.dueTodayTotal)}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setUrgencyFilter(urgencyFilter === 'upcoming' ? 'pending_all' : 'upcoming')
          }
          className={`flex flex-col rounded-2xl border p-4 text-left transition ${
            urgencyFilter === 'upcoming'
              ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-500/20'
              : 'border-slate-200/90 bg-white hover:border-sky-200 hover:bg-sky-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-700">A vencer</span>
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-100 px-1.5 text-[11px] font-bold text-sky-700">
              {summary.upcomingCount}
            </span>
          </div>
          <p className="tabular-nums mt-2 text-lg font-extrabold text-slate-900 sm:text-xl">
            {formatBRL(summary.upcomingTotal)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setUrgencyFilter(urgencyFilter === 'paid' ? 'pending_all' : 'paid')}
          className={`flex flex-col rounded-2xl border p-4 text-left transition ${
            urgencyFilter === 'paid'
              ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20'
              : 'border-slate-200/90 bg-white hover:border-emerald-200 hover:bg-emerald-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700">Pagas no mês</span>
            <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-emerald-100 px-1.5 text-[11px] font-bold text-emerald-700">
              {summary.paidBillsCount}
            </span>
          </div>
          <p className="tabular-nums mt-2 text-lg font-extrabold text-emerald-700 sm:text-xl">
            {formatBRL(summary.paidBillsTotal)}
          </p>
        </button>
      </div>

      {/* Barra de filtros */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {/* Filtro Tipo: Todas / Fixas / Variáveis */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
            {(
              [
                ['all', 'Todas'],
                ['fixed', 'Fixas'],
                ['variable', 'Variáveis'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setBillTypeFilter(val)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  billTypeFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Filtro Status */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
            {(
              [
                ['pending_all', 'Pendentes'],
                ['paid', 'Pagas'],
                ['all', 'Tudo'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setUrgencyFilter(val)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  urgencyFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {summary.priorOverdueBillsCount > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 select-none">
              <input
                type="checkbox"
                checked={includePriorOverdue}
                onChange={(e) => setIncludePriorOverdue(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
              />
              Incluir atrasadas anteriores ({summary.priorOverdueBillsCount})
            </label>
          )}
        </div>

        {/* Busca */}
        <div className="relative w-full lg:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            placeholder="Buscar conta ou categoria..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
          />
        </div>
      </div>

      {/* Lista de contas */}
      {filteredBills.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <CalendarCheck2 className="h-10 w-10 text-emerald-500" />
          <p className="mt-3 text-sm font-bold text-slate-800">
            Nenhuma conta encontrada com estes filtros
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            Altere o filtro acima ou cadastre uma nova conta fixa/variável para{' '}
            {formatMonthLabel(monthKey)}.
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
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Cadastrar conta a pagar
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredBills.map((bill) => {
            const cat = bill.category_id ? categoryMap.get(bill.category_id) : undefined;
            const urgency = getBillUrgency(bill.date, bill.status, todayISO);
            const isPriorMonth = toMonthKey(bill.date) < monthKey;

            const leftStripe =
              urgency.state === 'overdue'
                ? 'bg-rose-500'
                : urgency.state === 'due_today'
                  ? 'bg-amber-500'
                  : urgency.state === 'upcoming'
                    ? 'bg-sky-500'
                    : 'bg-emerald-500';

            const badgeStyle =
              urgency.state === 'overdue'
                ? 'bg-rose-50 text-rose-700 ring-rose-200'
                : urgency.state === 'due_today'
                  ? 'bg-amber-50 text-amber-800 ring-amber-200'
                  : urgency.state === 'upcoming'
                    ? 'bg-sky-50 text-sky-700 ring-sky-200'
                    : 'bg-emerald-50 text-emerald-700 ring-emerald-200';

            const UrgencyIcon =
              urgency.state === 'overdue'
                ? AlertTriangle
                : urgency.state === 'paid'
                  ? CheckCircle2
                  : CalendarClock;

            return (
              <article
                key={bill.id}
                className={`relative overflow-hidden rounded-2xl border bg-white p-4 pl-5 shadow-xs transition ${
                  bill.status === 'paid'
                    ? 'border-slate-200/70 opacity-90'
                    : urgency.state === 'overdue'
                      ? 'border-rose-200/90 hover:border-rose-300'
                      : urgency.state === 'due_today'
                        ? 'border-amber-200/90 hover:border-amber-300'
                        : 'border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <span className={`absolute inset-y-0 left-0 w-1.5 ${leftStripe}`} aria-hidden="true" />

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: cat?.color ?? '#64748b' }}
                    >
                      <CategoryIcon name={cat?.icon} className="h-4.5 w-4.5" />
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-bold text-slate-900">
                          {bill.description}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeStyle}`}
                        >
                          <UrgencyIcon className="h-3 w-3" />
                          {urgency.label}
                        </span>
                        {isPriorMonth && (
                          <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Mês anterior
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                        <span className="font-medium text-slate-600">
                          {cat?.name ?? 'Sem categoria'}
                        </span>
                        <span>·</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            bill.bill_type === 'fixed'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {bill.is_recurring && <Repeat className="h-3 w-3" />}
                          {bill.bill_type === 'fixed' ? 'Fixa' : 'Variável'}
                        </span>
                        <span>·</span>
                        <span>Venc. {formatDateBR(bill.date)}</span>
                        {bill.status === 'paid' && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              {bill.payment_method === 'credit' ? (
                                <>
                                  <CreditCard className="h-3 w-3 text-indigo-600" />
                                  Pago no Crédito
                                </>
                              ) : (
                                <>
                                  <Wallet className="h-3 w-3 text-emerald-600" />
                                  Pago em Conta
                                </>
                              )}
                              {bill.paid_at ? ` em ${formatDateBR(bill.paid_at)}` : ''}
                            </span>
                          </>
                        )}
                      </div>

                      {bill.notes && (
                        <p className="mt-1 text-[11px] text-slate-400">{bill.notes}</p>
                      )}
                    </div>
                  </div>

                  {/* Valor + Ações */}
                  <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0">
                    <span className="tabular-nums text-base font-extrabold text-slate-900">
                      {formatBRL(bill.amount)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {bill.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => onSettleBill(bill)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Dar Baixa / Pagar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onReopenBill(bill)}
                          title="Voltar para pendente"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reabrir
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onEditTransaction(bill)}
                        className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label={`Editar ${bill.description}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>

                      {confirmDeleteId === bill.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmDeleteId(null);
                            await onDeleteTransaction(bill.id);
                          }}
                          onBlur={() => setConfirmDeleteId(null)}
                          className="rounded-xl bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-rose-700"
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(bill.id)}
                          className="rounded-xl p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Excluir ${bill.description}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}

          {/* Rodapé com soma filtrada */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <span className="font-medium text-slate-600">
              Exibindo <strong>{filteredBills.length}</strong>{' '}
              {filteredBills.length === 1 ? 'conta' : 'contas'}
            </span>
            <span className="font-semibold text-slate-700">
              Total listado:{' '}
              <strong className="tabular-nums text-sm font-extrabold text-slate-900">
                {formatBRL(filteredTotal)}
              </strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
