import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CreditCard, Loader2, Wallet } from 'lucide-react';
import type { AccountBalance } from '../types/database';
import { formatMonthLabel, getCurrentMonthKey, getTodayISO } from '../utils/dates';
import { formatBRL, formatDecimalInput, parseBRLInput, roundMoney } from '../utils/format';
import { Modal } from './Modal';

interface PayInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  account: AccountBalance;
  activeMonthKey: string;
  onConfirm: (amount: number, date: string, description: string) => Promise<void>;
}

export function PayInvoiceModal({
  open,
  onClose,
  account,
  activeMonthKey,
  onConfirm,
}: PayInvoiceModalProps) {
  const openDebt = Math.max(0, roundMoney(account.credit_used));
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAmountText(openDebt > 0 ? formatDecimalInput(openDebt) : '');
    setDate(getTodayISO());
    setDescription(`Pagamento Fatura Cartão — ${formatMonthLabel(activeMonthKey || getCurrentMonthKey(), true)}`);
  }, [open, openDebt, activeMonthKey]);

  const parsed = parseBRLInput(amountText);
  const effective = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  const nextChecking = roundMoney(account.checking_balance - effective);
  const nextCreditUsed = roundMoney(account.credit_used - effective);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(parsed, date || getTodayISO(), description.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao pagar fatura.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pagar Fatura do Cartão"
      subtitle="Abate da Conta Corrente e libera o limite do Cartão de Crédito simultaneamente."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        {/* Simulação visual Conta -> Crédito */}
        <div className="grid grid-cols-1 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Wallet className="h-3.5 w-3.5 text-emerald-600" />
              Conta Corrente
            </div>
            <p className="tabular-nums mt-1 text-xs text-slate-400 line-through">
              {formatBRL(account.checking_balance)}
            </p>
            <p
              className={`tabular-nums text-sm font-bold ${
                nextChecking < 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {formatBRL(nextChecking)}
            </p>
          </div>

          <div className="flex justify-center">
            <span className="flex h-7 w-7 rotate-90 items-center justify-center rounded-full bg-slate-900 text-white sm:rotate-0">
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="rounded-xl bg-slate-900 p-3 text-white">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
              <CreditCard className="h-3.5 w-3.5 text-indigo-400" />
              Fatura em Aberto
            </div>
            <p className="tabular-nums mt-1 text-xs text-slate-400 line-through">
              {formatBRL(account.credit_used)}
            </p>
            <p className="tabular-nums text-sm font-bold text-emerald-400">
              {formatBRL(Math.max(0, nextCreditUsed))}
            </p>
          </div>
        </div>

        {/* Atalhos de valor */}
        {openDebt > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAmountText(formatDecimalInput(openDebt))}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              Total ({formatBRL(openDebt)})
            </button>
            <button
              type="button"
              onClick={() => setAmountText(formatDecimalInput(roundMoney(openDebt / 2)))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              50% ({formatBRL(roundMoney(openDebt / 2))})
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="inv-amount" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Valor a pagar (R$)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                R$
              </span>
              <input
                id="inv-amount"
                type="text"
                inputMode="decimal"
                required
                placeholder="0,00"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3.5 pl-10 text-base font-bold text-slate-900 outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
              />
            </div>
          </div>

          <div>
            <label htmlFor="inv-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Data do pagamento
            </label>
            <input
              id="inv-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
            />
          </div>
        </div>

        <div>
          <label htmlFor="inv-desc" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Descrição no extrato
          </label>
          <input
            id="inv-desc"
            type="text"
            maxLength={140}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white focus:ring-4 focus:ring-slate-900/5"
          />
        </div>

        {nextChecking < 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Atenção: este pagamento deixará sua Conta Corrente negativa em{' '}
            <strong className="tabular-nums">{formatBRL(Math.abs(nextChecking))}</strong>.
          </p>
        )}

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
            Confirmar pagamento
          </button>
        </div>
      </form>
    </Modal>
  );
}
