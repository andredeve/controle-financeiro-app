import type { TransactionStatus } from '../types/database';

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const SHORT_MONTH_NAMES_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Retorna a data local de hoje no formato YYYY-MM-DD (sem deslocamento UTC). */
export function getTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** Retorna o mês atual no formato YYYY-MM. */
export function getCurrentMonthKey(): string {
  return getTodayISO().slice(0, 7);
}

/** Extrai YYYY-MM de uma data YYYY-MM-DD. */
export function toMonthKey(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** Soma/subtrai meses de um mês YYYY-MM. */
export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
}

/** Soma/subtrai meses de uma data YYYY-MM-DD preservando fim de mês (ex: 31/01 -> 28/02). */
export function addMonthsISO(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetFirst = new Date(y, m - 1 + delta, 1);
  const lastDay = new Date(
    targetFirst.getFullYear(),
    targetFirst.getMonth() + 1,
    0,
  ).getDate();
  const clampedDay = Math.min(d, lastDay);
  return `${targetFirst.getFullYear()}-${pad2(targetFirst.getMonth() + 1)}-${pad2(clampedDay)}`;
}

/** Soma/subtrai dias de uma data local YYYY-MM-DD. */
export function addDaysISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

/** Diferença em dias inteiros: `targetISO - baseISO`. */
export function diffDaysISO(targetISO: string, baseISO: string): number {
  const [ty, tm, td] = targetISO.split('-').map(Number);
  const [by, bm, bd] = baseISO.split('-').map(Number);
  const targetUTC = Date.UTC(ty, tm - 1, td);
  const baseUTC = Date.UTC(by, bm - 1, bd);
  return Math.round((targetUTC - baseUTC) / 86_400_000);
}

/** Formata YYYY-MM como "Dezembro 2026". */
export function formatMonthLabel(monthKey: string, short = false): string {
  const [y, m] = monthKey.split('-').map(Number);
  const names = short ? SHORT_MONTH_NAMES_PT : MONTH_NAMES_PT;
  return `${names[(m - 1) % 12] ?? ''} ${y}`;
}

/** Formata YYYY-MM-DD como "08/12/2026". */
export function formatDateBR(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

/** Formata YYYY-MM-DD como "08 Dez". */
export function formatDateShortBR(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  const monthIdx = Number(m) - 1;
  return `${d} ${SHORT_MONTH_NAMES_PT[monthIdx] ?? m}`;
}

/** Retorna uma data padrão dentro do mês selecionado (hoje se for o mês atual, senão dia 05). */
export function defaultDateForMonth(monthKey: string): string {
  const today = getTodayISO();
  if (today.startsWith(monthKey)) return today;
  return `${monthKey}-05`;
}

export type BillUrgency = 'overdue' | 'due_today' | 'upcoming' | 'paid';

export interface BillUrgencyInfo {
  state: BillUrgency;
  diffDays: number;
  label: string;
}

/** Calcula o indicador visual de vencimento de uma conta a pagar. */
export function getBillUrgency(
  dueDateISO: string,
  status: TransactionStatus,
  todayISO: string = getTodayISO(),
): BillUrgencyInfo {
  if (status === 'paid') {
    return { state: 'paid', diffDays: 0, label: 'Paga' };
  }

  const diff = diffDaysISO(dueDateISO, todayISO);
  if (diff < 0) {
    const abs = Math.abs(diff);
    return {
      state: 'overdue',
      diffDays: diff,
      label: abs === 1 ? 'Vencida há 1 dia' : `Vencida há ${abs} dias`,
    };
  }
  if (diff === 0) {
    return { state: 'due_today', diffDays: 0, label: 'Vence hoje' };
  }
  if (diff === 1) {
    return { state: 'upcoming', diffDays: 1, label: 'Vence amanhã' };
  }
  return { state: 'upcoming', diffDays: diff, label: `Vence em ${diff} dias` };
}
