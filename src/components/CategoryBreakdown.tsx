import type { CategoryBreakdownItem, ExpenseCategory } from '../types/expense';
import { formatSenToMYR } from '../utils/money';

interface CategoryBreakdownProps {
  items: CategoryBreakdownItem[];
  totalSen: number;
  loading: boolean;
}

const CATEGORY_BAR_COLOR: Record<ExpenseCategory, string> = {
  Food: 'bg-teal-700',
  Transport: 'bg-sky-700',
  Study: 'bg-amber-600',
  Shopping: 'bg-indigo-600',
  Other: 'bg-slate-600',
};

export function CategoryBreakdown({ items, totalSen, loading }: CategoryBreakdownProps) {
  return (
    <section
      aria-labelledby="category-breakdown-heading"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-2 mb-4">
        <h2
          id="category-breakdown-heading"
          className="text-base font-bold text-slate-900"
        >
          Category breakdown
        </h2>
        <span className="text-xs text-slate-500">Personal share</span>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="space-y-2">
              <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-2 w-full bg-slate-100 rounded-full animate-pulse" />
            </div>
          ))}
        </div>
      ) : totalSen === 0 ? (
        <p className="text-sm text-slate-500 py-4">
          No category spending recorded in this period yet.
        </p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => {
            const barWidth = item.totalSen > 0 ? Math.max(4, item.percentage) : 0;
            return (
              <li key={item.category} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-medium text-slate-900">{item.category}</span>
                    <span className="text-xs text-slate-500">
                      {item.count} {item.count === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                    <span className="text-xs text-slate-500">{item.percentage}%</span>
                    <span className="font-semibold text-slate-900">
                      {formatSenToMYR(item.totalSen)}
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${CATEGORY_BAR_COLOR[item.category]}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
