import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, CreditCard, Loader2, Repeat, Wallet } from 'lucide-react';
import type {
  AccountBalance,
  PaymentMethod,
  SettleBillPayload,
  Transaction,
} from '../types/database';
import { addMonthsISO, formatDateBR, getTodayISO } from '../utils/dates';
import { formatBRL, formatDecimalInput, parseBRLInput, roundMoney } from '../utils/format';
import { Modal } from './Modal';

interface SettleBillModalProps {
  bill: Transaction | null;
  account: AccountBalance;
  onClose: () => void;
  onConfirm: (bill: Transaction, payload: SettleBillPayload) => Promise<void>;
}

export function SettleBillModal({ bill, account, onClose, onConfirm }: SettleBillModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('checking');
  const [paidAt, setPaidAt] = useState(getTodayISO());
  const [amountText, setAmountText] = useState('');
  const [scheduleNext, setScheduleNext] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bill) return;
    setError(null);
    setMethod(bill.payment_method);
    setPaidAt(getTodayISO());
    setAmountText(formatDecimalInput(bill.amount));
    setScheduleNext(bill.bill_type === 'fixed' && bill.is_recurring);
  }, [bill]);

  if (!bill) return null;

  const parsedAmount = parseBRLInput(amountText);
  const effectiveAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;

  const isIncome = bill.type === 'income';
  const nextCheckingBalance = isIncome
    ? roundMoney(account.checking_balance + effectiveAmount)
    : roundMoney(account.checking_balance - effectiveAmount);
  const nextCreditUsed = isIncome
    ? roundMoney(account.credit_used - effectiveAmount)
    : roundMoney(account.credit_used + effectiveAmount);
  const nextCreditAvailable = roundMoney(account.credit_limit - nextCreditUsed);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!bill) return;
    setError(null);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Informe um valor pago válido maior que zero.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm(bill, {
        payment_method: isIncome ? 'checking' : method,
        paid_at: paidAt || getTodayISO(),
        amount: parsedAmount,
        schedule_next_month: scheduleNext,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao dar baixa na conta.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(bill)}
      onClose={onClose}
      title={isIncome ? 'Confirmar Recebimento' : 'Dar Baixa / Pagar Conta'}
      subtitle={`${bill.description} · Venc. ${formatDateBR(bill.date)}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        {/* Escolha do recurso (para despesas) */}
        {!isIncome && (
          <div>
            <span className="mb-2 block text-xs font-semibold text-slate-700">
              Com qual recurso você pagou esta conta?
            </span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMethod('checking')}
                className={`flex flex-col gap-2 rounded-2xl border p-3.5 text-left transition ${
                  method === 'checking'
                    ? 'border-emerald-500 bg-emerald-50/75 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      method === 'checking'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                  </span>
                  {method === 'checking' && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">Conta Corrente</p>
                  <p className="text-[11px] text-slate-500">PIX, débito ou dinheiro</p>
                </div>
                <div className="border-t border-slate-200/70 pt-2 text-[11px]">
                  <span className="text-slate-500">Saldo após baixa: </span>
                  <strong
                    className={`tabular-nums font-bold ${
                      nextCheckingBalance < 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatBRL(nextCheckingBalance)}
                  </strong>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMethod('credit')}
                className={`flex flex-col gap-2 rounded-2xl border p-3.5 text-left transition ${
                  method === 'credit'
                    ? 'border-indigo-500 bg-indigo-50/75 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      method === 'credit'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <CreditCard className="h-4 w-4" />
                  </span>
                  {method === 'credit' && (
                    <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">Crédito / Cartão</p>
                  <p className="text-[11px] text-slate-500">Soma na fatura em aberto</p>
                </div>
                <div className="border-t border-slate-200/70 pt-2 text-[11px]">
                  <span className="text-slate-500">Limite livre: </span>
                  <strong
                    className={`tabular-nums font-bold ${
                      nextCreditAvailable < 0 ? 'text-rose-600' : 'text-indigo-700'
                    }`}
                  >
                    {formatBRL(nextCreditAvailable)}
                  </strong>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Valor efetivo e data do pagamento */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="settle-amount" className="mb-1.5 block text-xs font-semibold text-slate-700">
              {isIncome ? 'Valor recebido (R$)' : 'Valor pago (R$)'}
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                R$
              </span>
              <input
                id="settle-amount"
                type="text"
                inputMode="decimal"
                required
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3.5 pl-10 text-base font-bold text-slate-900 outline-none focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="settle-date" className="mb-1.5 block text-xs font-semibold text-slate-700">
              {isIncome ? 'Data do recebimento' : 'Data do pagamento'}
            </label>
            <input
              id="settle-date"
              type="date"
              required
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10"
            />
          </div>
        </div>

        {/* Agendar próximo mês para contas fixas recorrentes */}
        {bill.bill_type === 'fixed' && bill.is_recurring && (
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-indigo-200/70 bg-indigo-50/50 p-3.5 text-xs text-slate-700 select-none">
            <input
              type="checkbox"
              checked={scheduleNext}
              onChange={(e) => setScheduleNext(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              <strong className="inline-flex items-center gap-1 font-semibold text-indigo-950">
                <Repeat className="h-3.5 w-3.5 text-indigo-600" />
                Já agendar recorrência do próximo mês
              </strong>
              <span className="mt-0.5 block text-slate-600">
                Cria automaticamente a conta pendente para{' '}
                <strong>{formatDateBR(addMonthsISO(bill.date, 1))}</strong> (se ainda não existir).
              </span>
            </span>
          </label>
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
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition disabled:opacity-60 ${
              !isIncome && method === 'credit'
                ? 'bg-indigo-600 hover:bg-indigo-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {isIncome
              ? 'Confirmar recebimento'
              : method === 'credit'
                ? 'Pagar no Crédito'
                : 'Pagar com Conta Corrente'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
