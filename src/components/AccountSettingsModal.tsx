import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Loader2, Wallet } from 'lucide-react';
import type { AccountBalance, AccountBalanceUpdate } from '../types/database';
import { formatBRL, formatDecimalInput, parseBRLInput, roundMoney } from '../utils/format';
import { Modal } from './Modal';

interface AccountSettingsModalProps {
  open: boolean;
  onClose: () => void;
  account: AccountBalance;
  onSave: (payload: AccountBalanceUpdate) => Promise<void>;
}

export function AccountSettingsModal({
  open,
  onClose,
  account,
  onSave,
}: AccountSettingsModalProps) {
  const [balanceInputMode, setBalanceInputMode] = useState<'current' | 'initial'>('current');
  const [checkingText, setCheckingText] = useState('');
  const [creditLimitText, setCreditLimitText] = useState('');
  const [closingDay, setClosingDay] = useState(25);
  const [dueDay, setDueDay] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Delta acumulado de todos os lançamentos pagos na conta corrente
  const checkingDelta = roundMoney(account.checking_balance - account.checking_initial_balance);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBalanceInputMode('current');
    setCheckingText(formatDecimalInput(account.checking_balance));
    setCreditLimitText(formatDecimalInput(account.credit_limit));
    setClosingDay(account.credit_closing_day);
    setDueDay(account.credit_due_day);
  }, [open, account]);

  function handleSwitchBalanceMode(nextMode: 'current' | 'initial') {
    setBalanceInputMode(nextMode);
    if (nextMode === 'current') {
      setCheckingText(formatDecimalInput(account.checking_balance));
    } else {
      setCheckingText(formatDecimalInput(account.checking_initial_balance));
    }
  }

  const parsedChecking = parseBRLInput(checkingText);
  const previewInitial =
    Number.isFinite(parsedChecking)
      ? balanceInputMode === 'current'
        ? roundMoney(parsedChecking - checkingDelta)
        : parsedChecking
      : account.checking_initial_balance;
  const previewCurrent = roundMoney(previewInitial + checkingDelta);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsedLimit = parseBRLInput(creditLimitText);
    if (!Number.isFinite(parsedChecking)) {
      setError('Informe um saldo válido para a Conta Corrente.');
      return;
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
      setError('Informe um limite de crédito válido (zero ou maior).');
      return;
    }

    const clampedClosing = Math.max(1, Math.min(31, Math.round(closingDay)));
    const clampedDue = Math.max(1, Math.min(31, Math.round(dueDay)));

    setSubmitting(true);
    try {
      await onSave({
        checking_initial_balance: previewInitial,
        credit_limit: parsedLimit,
        credit_closing_day: clampedClosing,
        credit_due_day: clampedDue,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar configurações.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configurar Saldos e Limite"
      subtitle="Ajuste seu saldo da Conta Corrente e o limite do Cartão de Crédito."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        {/* Conta Corrente */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Wallet className="h-4 w-4" />
              </span>
              <h3 className="text-sm font-bold text-slate-900">Conta Corrente / Dinheiro</h3>
            </div>
            <div className="inline-flex rounded-lg bg-white p-0.5 text-[11px] ring-1 ring-slate-200">
              <button
                type="button"
                onClick={() => handleSwitchBalanceMode('current')}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  balanceInputMode === 'current'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Saldo atual
              </button>
              <button
                type="button"
                onClick={() => handleSwitchBalanceMode('initial')}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  balanceInputMode === 'initial'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Saldo inicial
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="cfg-checking" className="mb-1.5 block text-xs font-semibold text-slate-700">
              {balanceInputMode === 'current'
                ? 'Quanto você tem disponível hoje no banco/carteira?'
                : 'Saldo inicial antes dos lançamentos registrados'}
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                R$
              </span>
              <input
                id="cfg-checking"
                type="text"
                inputMode="decimal"
                required
                value={checkingText}
                onChange={(e) => setCheckingText(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-base font-bold text-slate-900 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Saldo inicial base:{' '}
              <strong className="tabular-nums text-slate-700">{formatBRL(previewInitial)}</strong>
            </span>
            <span>
              Movimentações pagas:{' '}
              <strong className="tabular-nums text-slate-700">
                {checkingDelta >= 0 ? '+' : ''}
                {formatBRL(checkingDelta)}
              </strong>
            </span>
            <span>
              Saldo final:{' '}
              <strong className="tabular-nums text-emerald-700">{formatBRL(previewCurrent)}</strong>
            </span>
          </div>
        </section>

        {/* Cartão de Crédito */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-indigo-300">
              <CreditCard className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-slate-900">Cartão de Crédito</h3>
          </div>

          <div>
            <label htmlFor="cfg-limit" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Limite total do cartão (R$)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                R$
              </span>
              <input
                id="cfg-limit"
                type="text"
                inputMode="decimal"
                required
                value={creditLimitText}
                onChange={(e) => setCreditLimitText(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3.5 pl-10 text-base font-bold text-slate-900 outline-none focus:border-indigo-600 focus:ring-4 focus:ring-indigo-600/10"
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Fatura atual em aberto:{' '}
              <strong className="tabular-nums text-slate-700">
                {formatBRL(account.credit_used)}
              </strong>{' '}
              (calculada automaticamente pelos gastos pagos no crédito).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cfg-closing" className="mb-1 block text-xs font-semibold text-slate-700">
                Dia de fechamento
              </label>
              <input
                id="cfg-closing"
                type="number"
                min={1}
                max={31}
                required
                value={closingDay}
                onChange={(e) => setClosingDay(Number(e.target.value))}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-600 focus:ring-4 focus:ring-indigo-600/10"
              />
            </div>
            <div>
              <label htmlFor="cfg-due" className="mb-1 block text-xs font-semibold text-slate-700">
                Dia de vencimento
              </label>
              <input
                id="cfg-due"
                type="number"
                min={1}
                max={31}
                required
                value={dueDay}
                onChange={(e) => setDueDay(Number(e.target.value))}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-600 focus:ring-4 focus:ring-indigo-600/10"
              />
            </div>
          </div>
        </section>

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
            Salvar configurações
          </button>
        </div>
      </form>
    </Modal>
  );
}
