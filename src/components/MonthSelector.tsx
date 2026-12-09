import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from '../utils/dates';

interface MonthSelectorProps {
  monthKey: string;
  onChange: (nextMonthKey: string) => void;
  compact?: boolean;
}

export function MonthSelector({ monthKey, onChange, compact = false }: MonthSelectorProps) {
  const currentMonth = getCurrentMonthKey();
  const isCurrent = monthKey === currentMonth;

  return (
    <div className="inline-flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => onChange(shiftMonthKey(monthKey, -1))}
          className="rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          aria-label="Mês anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span
          className={`flex items-center justify-center gap-1.5 px-2 text-center font-semibold text-slate-800 select-none ${
            compact ? 'min-w-[96px] text-xs' : 'min-w-[146px] text-sm'
          }`}
        >
          {!compact && <Calendar className="h-3.5 w-3.5 text-slate-400" />}
          {formatMonthLabel(monthKey, compact)}
        </span>
        <button
          type="button"
          onClick={() => onChange(shiftMonthKey(monthKey, 1))}
          className="rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          aria-label="Próximo mês"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {!isCurrent && (
        <button
          type="button"
          onClick={() => onChange(currentMonth)}
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
        >
          Mês atual
        </button>
      )}
    </div>
  );
}
