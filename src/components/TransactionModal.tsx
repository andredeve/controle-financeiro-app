import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Repeat,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type {
  BillType,
  Category,
  PaymentMethod,
  Transaction,
  TransactionInput,
  TransactionStatus,
  TransactionType,
} from '../types/database';
import { defaultDateForMonth, getTodayISO } from '../utils/dates';
import { formatDecimalInput, parseBRLInput } from '../utils/format';
import { Modal } from './Modal';

export interface TransactionModalPreset {
  type?: TransactionType;
  status?: TransactionStatus;
  payment_method?: PaymentMethod;
  bill_type?: BillType;
  is_recurring?: boolean;
}

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  activeMonthKey: string;
  editingTransaction: Transaction | null;
  preset?: TransactionModalPreset | null;
  onSubmit: (payload: TransactionInput, editingId?: number) => Promise<void>;
  onOpenScanner?: () => void;
}

export function TransactionModal({
  open,
  onClose,
  categories,
  activeMonthKey,
  editingTransaction,
  preset,
  onSubmit,
  onOpenScanner,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('checking');
  const [categoryId, setCategoryId] = useState<string>('');
  const [billType, setBillType] = useState<BillType>('variable');
  const [isRecurring, setIsRecurring] = useState(false);
  const [status, setStatus] = useState<TransactionStatus>('paid');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingTransaction) {
      setType(editingTransaction.type);
      setDescription(editingTransaction.description);
      setAmountText(formatDecimalInput(editingTransaction.amount));
      setDate(editingTransaction.date);
      setPaymentMethod(editingTransaction.payment_method);
      setCategoryId(editingTransaction.category_id ? String(editingTransaction.category_id) : '');
      setBillType(editingTransaction.bill_type);
      setIsRecurring(editingTransaction.is_recurring);
      setStatus(editingTransaction.status);
      setNotes(editingTransaction.notes ?? '');
      return;
    }

    const nextType = preset?.type ?? 'expense';
    const nextBillType = preset?.bill_type ?? 'variable';
    setType(nextType);
    setDescription('');
    setAmountText('');
    setDate(defaultDateForMonth(activeMonthKey));
    setPaymentMethod(preset?.payment_method ?? 'checking');
    setBillType(nextBillType);
    setIsRecurring(preset?.is_recurring ?? nextBillType === 'fixed');
    setStatus(preset?.status ?? 'paid');
    setNotes('');

    const defaultCat = categories.find(
      (c) => c.kind === nextType && (nextType === 'income' || c.bill_type === nextBillType),
    );
    setCategoryId(defaultCat ? String(defaultCat.id) : '');
  }, [open, editingTransaction, preset, activeMonthKey, categories]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.kind === type),
    [categories, type],
  );

  const fixedExpenseCats = useMemo(
    () => filteredCategories.filter((c) => c.bill_type === 'fixed'),
    [filteredCategories],
  );

  const variableExpenseCats = useMemo(
    () => filteredCategories.filter((c) => c.bill_type === 'variable'),
    [filteredCategories],
  );

  function handleTypeChange(nextType: TransactionType) {
    setType(nextType);
    if (nextType === 'income') {
      setPaymentMethod('checking');
    }
    const matching = categories.find((c) => c.kind === nextType);
    setCategoryId(matching ? String(matching.id) : '');
    if (matching) {
      setBillType(matching.bill_type);
      setIsRecurring(matching.bill_type === 'fixed');
    }
  }

  function handleCategoryChange(nextId: string) {
    setCategoryId(nextId);
    const chosen = categories.find((c) => String(c.id) === nextId);
    if (chosen && type === 'expense') {
      setBillType(chosen.bill_type);
      setIsRecurring(chosen.bill_type === 'fixed');
    }
  }

  function handleBillTypeChange(nextBillType: BillType) {
    setBillType(nextBillType);
    setIsRecurring(nextBillType === 'fixed');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsedAmount = parseBRLInput(amountText);
    if (!description.trim()) {
      setError('Informe uma descrição para o lançamento.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }
    if (!date) {
      setError('Selecione uma data válida.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          category_id: categoryId ? Number(categoryId) : null,
          description: description.trim(),
          amount: parsedAmount,
          date,
          paid_at: status === 'paid' ? (editingTransaction?.paid_at ?? getTodayISO()) : null,
          type,
          payment_method: editingTransaction?.is_invoice_payment ? 'checking' : paymentMethod,
          bill_type: billType,
          is_recurring: billType === 'fixed' ? isRecurring : false,
          status,
          is_invoice_payment: editingTransaction?.is_invoice_payment ?? false,
          notes: notes.trim() || null,
        },
        editingTransaction?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
    } finally {
      setSubmitting(false);
    }
  }

  const isEditingInvoice = Boolean(editingTransaction?.is_invoice_payment);

  const modalTitle = editingTransaction
    ? isEditingInvoice
      ? 'Editar Pagamento de Fatura'
      : 'Editar Lançamento'
    : preset?.status === 'pending' && preset?.type === 'expense'
      ? 'Nova Conta a Pagar'
      : 'Novo Lançamento';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={
        isEditingInvoice
          ? 'Alterar este valor recalcula automaticamente a conta corrente e a fatura.'
          : 'Preencha os detalhes para atualizar seu fluxo de caixa.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        {/* Atalho para escanear nota fiscal / comprovante com IA */}
        {!editingTransaction && onOpenScanner && (
          <button
            type="button"
            onClick={onOpenScanner}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-left transition hover:border-emerald-300 hover:bg-emerald-50"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                <Camera className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-emerald-950">
                  Escanear nota fiscal ou comprovante
                </span>
                <span className="block truncate text-[11px] text-emerald-700">
                  Tire foto, envie PDF ou cole print de PIX com IA
                </span>
              </span>
            </span>
            <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
          </button>
        )}

        {/* Tipo: Despesa vs Receita */}
        {!isEditingInvoice && (
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
                type === 'expense'
                  ? 'bg-white text-rose-600 shadow-xs ring-1 ring-rose-100'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
              Despesa
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
                type === 'income'
                  ? 'bg-white text-emerald-600 shadow-xs ring-1 ring-emerald-100'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="h-4 w-4" />
              Receita
            </button>
          </div>
        )}

        {/* Valor + Data */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="tx-amount" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Valor (R$)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                R$
              </span>
              <input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                required
                autoFocus
                placeholder="0,00"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3.5 pl-10 text-base font-bold text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tx-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
              {status === 'pending' ? 'Data de vencimento' : 'Data'}
            </label>
            <input
              id="tx-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
            />
          </div>
        </div>

        {/* Descrição */}
        <div>
          <label htmlFor="tx-description" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Descrição
          </label>
          <input
            id="tx-description"
            type="text"
            required
            maxLength={140}
            placeholder={
              type === 'expense'
                ? 'Ex: Aluguel, Supermercado, Conta de luz...'
                : 'Ex: Salário mensal, Projeto freelance...'
            }
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
          />
        </div>

        {/* Categoria */}
        {!isEditingInvoice && (
          <div>
            <label htmlFor="tx-category" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Categoria
            </label>
            <select
              id="tx-category"
              value={categoryId}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
            >
              <option value="">Sem categoria</option>
              {type === 'expense' ? (
                <>
                  {fixedExpenseCats.length > 0 && (
                    <optgroup label="Contas Fixas">
                      {fixedExpenseCats.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {variableExpenseCats.length > 0 && (
                    <optgroup label="Contas Variáveis">
                      {variableExpenseCats.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              ) : (
                filteredCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Método de Pagamento */}
        {!isEditingInvoice && (
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              {type === 'expense' ? 'Método de pagamento' : 'Destino do recurso'}
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('checking')}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                  paymentMethod === 'checking'
                    ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/15'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    paymentMethod === 'checking'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Wallet className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900">Conta Corrente</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    PIX / Débito / Dinheiro
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('credit')}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                  paymentMethod === 'credit'
                    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    paymentMethod === 'credit'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <CreditCard className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900">Cartão de Crédito</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {type === 'expense' ? 'Acumula na fatura' : 'Estorno / reembolso'}
                  </span>
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Classificação Fixa vs Variável (Despesas) */}
        {type === 'expense' && !isEditingInvoice && (
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Tipo da conta</span>
              <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                <button
                  type="button"
                  onClick={() => handleBillTypeChange('fixed')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    billType === 'fixed'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Fixa
                </button>
                <button
                  type="button"
                  onClick={() => handleBillTypeChange('variable')}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    billType === 'variable'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Variável
                </button>
              </div>
            </div>

            {billType === 'fixed' && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-600 select-none">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <Repeat className="h-3.5 w-3.5 text-indigo-600" />
                <span>Recorrente mensalmente (facilita gerar o próximo mês)</span>
              </label>
            )}
          </div>
        )}

        {/* Status: Pago vs Pendente */}
        {!isEditingInvoice && (
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Status</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStatus('paid')}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
                  status === 'paid'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/15'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {type === 'income' ? 'Recebido' : 'Pago'}
              </button>
              <button
                type="button"
                onClick={() => setStatus('pending')}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
                  status === 'pending'
                    ? 'border-amber-500 bg-amber-50 text-amber-800 ring-2 ring-amber-500/15'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Clock className="h-4 w-4" />
                Pendente
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {status === 'paid'
                ? paymentMethod === 'checking'
                  ? type === 'income'
                    ? 'Soma imediatamente ao saldo da Conta Corrente.'
                    : 'Abate imediatamente do saldo da Conta Corrente.'
                  : type === 'expense'
                    ? 'Adiciona à fatura em aberto sem abater da Conta Corrente.'
                    : 'Abate da fatura em aberto do cartão (estorno).'
                : type === 'expense'
                  ? 'Fica listada em Contas a Pagar até você dar baixa.'
                  : 'Entra apenas como previsão de recebimento até ser confirmada.'}
            </p>
          </div>
        )}

        {/* Observações opcionais */}
        <div>
          <label htmlFor="tx-notes" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Observações <span className="font-normal text-slate-400">(opcional)</span>
          </label>
          <input
            id="tx-notes"
            type="text"
            maxLength={240}
            placeholder="Ex: Parcela 2/3, chave PIX, comprovante..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 transition outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingTransaction ? 'Salvar alterações' : 'Registrar lançamento'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
