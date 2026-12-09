import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Category, Transaction } from '../types/database';
import { formatDateBR, formatMonthLabel, toMonthKey } from '../utils/dates';
import { downloadCSV, formatBRL, roundMoney } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';
import type { TransactionModalPreset } from './TransactionModal';

interface TransactionsViewProps {
  categories: Category[];
  transactions: Transaction[];
  monthKey: string;
  onOpenNewTransaction: (preset?: TransactionModalPreset) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: number) => Promise<void>;
  onSettleBill: (tx: Transaction) => void;
}

export function TransactionsView({
  categories,
  transactions,
  monthKey,
  onOpenNewTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onSettleBill,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'checking' | 'credit'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (toMonthKey(tx.date) !== monthKey) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (methodFilter !== 'all' && tx.payment_method !== methodFilter) return false;
        if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
        if (categoryFilter !== 'all') {
          if (categoryFilter === 'invoice' && !tx.is_invoice_payment) return false;
          if (categoryFilter !== 'invoice' && String(tx.category_id ?? '') !== categoryFilter) {
            return false;
          }
        }
        if (q) {
          const catName = tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? '') : '';
          const text = `${tx.description} ${catName} ${tx.notes ?? ''}`.toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }, [
    transactions,
    monthKey,
    typeFilter,
    methodFilter,
    statusFilter,
    categoryFilter,
    search,
    categoryMap,
  ]);

  const totals = useMemo(() => {
    let income = 0;
    let expenses = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') {
        income += tx.amount;
      } else if (!tx.is_invoice_payment) {
        expenses += tx.amount;
      }
    }
    return {
      income: roundMoney(income),
      expenses: roundMoney(expenses),
      net: roundMoney(income - expenses),
    };
  }, [filtered]);

  function handleExportCSV() {
    const headers = [
      'Data',
      'Descrição',
      'Categoria',
      'Tipo',
      'Classificação',
      'Método',
      'Status',
      'Valor (R$)',
      'Pago em',
      'Observações',
    ];
    const rows = filtered.map((tx) => {
      const catName = tx.is_invoice_payment
        ? 'Pagamento de Fatura'
        : (tx.category_id ? categoryMap.get(tx.category_id)?.name : null) ?? 'Sem categoria';
      return [
        formatDateBR(tx.date),
        tx.description,
        catName,
        tx.type === 'income' ? 'Receita' : 'Despesa',
        tx.bill_type === 'fixed' ? 'Fixa' : 'Variável',
        tx.payment_method === 'credit' ? 'Crédito' : 'Conta Corrente',
        tx.status === 'paid' ? 'Pago' : 'Pendente',
        (tx.type === 'income' ? tx.amount : -tx.amount).toFixed(2).replace('.', ','),
        tx.paid_at ? formatDateBR(tx.paid_at) : '',
        tx.notes ?? '',
      ];
    });
    downloadCSV(`caixaclaro-extrato-${monthKey}.csv`, headers, rows);
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
            Lançamentos / Extrato
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Todas as receitas, despesas e pagamentos de fatura em {formatMonthLabel(monthKey)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTransaction()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Novo Lançamento
          </button>
        </div>
      </div>

      {/* Faixa de totais */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-xs">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Entradas filtradas
            </p>
            <p className="tabular-nums mt-1 text-lg font-extrabold text-emerald-700">
              {formatBRL(totals.income)}
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ArrowDownLeft className="h-4 w-4" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-xs">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Saídas filtradas
            </p>
            <p className="tabular-nums mt-1 text-lg font-extrabold text-rose-700">
              {formatBRL(totals.expenses)}
            </p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <ArrowUpRight className="h-4 w-4" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-xs">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Resultado do período
            </p>
            <p
              className={`tabular-nums mt-1 text-lg font-extrabold ${
                totals.net >= 0 ? 'text-slate-900' : 'text-rose-600'
              }`}
            >
              {totals.net >= 0 ? '+' : ''}
              {formatBRL(totals.net)}
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            {filtered.length} {filtered.length === 1 ? 'item' : 'itens'}
          </span>
        </div>
      </div>

      {/* Filtros */}
      <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-9 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
          />
        </div>

        <select
          aria-label="Filtrar por tipo"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | 'income' | 'expense')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-slate-900 focus:bg-white"
        >
          <option value="all">Tipo: Todos</option>
          <option value="income">Receitas</option>
          <option value="expense">Despesas</option>
        </select>

        <select
          aria-label="Filtrar por método"
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value as 'all' | 'checking' | 'credit')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-slate-900 focus:bg-white"
        >
          <option value="all">Método: Todos</option>
          <option value="checking">Conta Corrente / PIX</option>
          <option value="credit">Cartão de Crédito</option>
        </select>

        <select
          aria-label="Filtrar por status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'pending')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-slate-900 focus:bg-white"
        >
          <option value="all">Status: Todos</option>
          <option value="paid">Pago / Recebido</option>
          <option value="pending">Pendente</option>
        </select>

        <select
          aria-label="Filtrar por categoria"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-slate-900 focus:bg-white"
        >
          <option value="all">Categoria: Todas</option>
          <option value="invoice">Pagamentos de Fatura</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Tabela (desktop) / Cards (mobile) */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-bold text-slate-800">Nenhum lançamento encontrado</p>
          <p className="mt-1 text-xs text-slate-500">
            Ajuste os filtros ou registre uma nova movimentação neste mês.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="px-5 py-3.5">Lançamento</th>
                  <th className="px-4 py-3.5">Data</th>
                  <th className="px-4 py-3.5">Método</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Valor</th>
                  <th className="px-5 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tx) => {
                  const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
                  const isIncome = tx.type === 'income';
                  return (
                    <tr key={tx.id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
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
                            <p className="max-w-[260px] truncate font-semibold text-slate-900">
                              {tx.description}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {tx.is_invoice_payment
                                ? 'Quitação de Fatura (não duplica despesa)'
                                : `${cat?.name ?? 'Sem categoria'} · ${tx.bill_type === 'fixed' ? 'Fixa' : 'Variável'}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-xs font-medium text-slate-600">
                        {formatDateBR(tx.date)}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium ${
                            tx.payment_method === 'credit'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {tx.payment_method === 'credit' ? (
                            <CreditCard className="h-3.5 w-3.5" />
                          ) : (
                            <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                          {tx.payment_method === 'credit' ? 'Crédito' : 'Conta Corrente'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            tx.status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 ring-inset'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80 ring-inset'
                          }`}
                        >
                          {tx.status === 'paid' ? (isIncome ? 'Recebido' : 'Pago') : 'Pendente'}
                        </span>
                      </td>
                      <td
                        className={`tabular-nums px-4 py-3.5 text-right text-sm font-bold ${
                          isIncome
                            ? 'text-emerald-600'
                            : tx.is_invoice_payment
                              ? 'text-indigo-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {isIncome ? '+' : '-'} {formatBRL(tx.amount)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          {tx.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => onSettleBill(tx)}
                              title={isIncome ? 'Confirmar recebimento' : 'Dar baixa / pagar'}
                              className="rounded-lg p-1.5 text-emerald-600 transition hover:bg-emerald-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            title="Editar"
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {confirmDeleteId === tx.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                setConfirmDeleteId(null);
                                await onDeleteTransaction(tx.id);
                              }}
                              onBlur={() => setConfirmDeleteId(null)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                            >
                              Excluir
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              title="Excluir"
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {filtered.map((tx) => {
              const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
              const isIncome = tx.type === 'income';
              return (
                <li key={tx.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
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
                        <p className="truncate text-sm font-bold text-slate-900">{tx.description}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateBR(tx.date)} ·{' '}
                          {tx.payment_method === 'credit' ? 'Crédito' : 'Conta Corrente'}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`tabular-nums text-sm font-extrabold ${
                          isIncome ? 'text-emerald-600' : 'text-slate-900'
                        }`}
                      >
                        {isIncome ? '+' : '-'} {formatBRL(tx.amount)}
                      </p>
                      <span
                        className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          tx.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {tx.status === 'paid' ? (isIncome ? 'Recebido' : 'Pago') : 'Pendente'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-slate-500">
                      {tx.is_invoice_payment
                        ? 'Pagamento de fatura'
                        : (cat?.name ?? 'Sem categoria')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {tx.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => onSettleBill(tx)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          {isIncome ? 'Receber' : 'Pagar'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600"
                      >
                        Editar
                      </button>
                      {confirmDeleteId === tx.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmDeleteId(null);
                            await onDeleteTransaction(tx.id);
                          }}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white"
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tx.id)}
                          className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                          aria-label={`Excluir ${tx.description}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
