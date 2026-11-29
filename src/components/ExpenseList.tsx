import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bus,
  Pencil,
  Plus,
  ReceiptText,
  ShoppingBag,
  Trash2,
  Utensils,
} from 'lucide-react';
import type { DateFilterPeriod, ExpenseCategory, ExpenseRecord } from '../types/expense';
import { formatDisplayDate } from '../utils/dates';
import { formatSenToMYR } from '../utils/money';

interface ExpenseListProps {
  expenses: ExpenseRecord[];
  period: DateFilterPeriod;
  loading: boolean;
  loadError: string | null;
  onAddExpense: () => void;
  onEditExpense: (expense: ExpenseRecord) => void;
  onDeleteExpense: (expense: ExpenseRecord) => Promise<void>;
}

function CategoryIcon({ category }: { category: ExpenseCategory }) {
  const iconClass = 'w-4 h-4 text-slate-700';
  switch (category) {
    case 'Food':
      return <Utensils className={iconClass} aria-hidden="true" />;
    case 'Transport':
      return <Bus className={iconClass} aria-hidden="true" />;
    case 'Study':
      return <BookOpen className={iconClass} aria-hidden="true" />;
    case 'Shopping':
      return <ShoppingBag className={iconClass} aria-hidden="true" />;
    default:
      return <ReceiptText className={iconClass} aria-hidden="true" />;
  }
}

const PERIOD_EMPTY_LABEL: Record<DateFilterPeriod, string> = {
  today: 'today',
  week: 'this week',
  month: 'this month',
};

export function ExpenseList({
  expenses,
  period,
  loading,
  loadError,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}: ExpenseListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmDelete = async (expense: ExpenseRecord) => {
    setDeleteError(null);
    setDeletingId(expense.id);
    try {
      await onDeleteExpense(expense);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to delete this expense.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-labelledby="expense-list-heading"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
        <h2 id="expense-list-heading" className="text-base font-bold text-slate-900">
          Expenses
        </h2>
        <span className="text-xs text-slate-500 font-mono tabular-nums">
          {loading ? 'Loading...' : `${expenses.length} ${expenses.length === 1 ? 'item' : 'items'}`}
        </span>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="mx-5 sm:mx-6 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{deleteError}</span>
        </div>
      )}

      {loading ? (
        <div className="divide-y divide-slate-100">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-lg bg-slate-100 animate-pulse shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
                  <div className="h-3 w-56 bg-slate-100 rounded animate-pulse" />
                </div>
              </div>
              <div className="h-5 w-20 bg-slate-100 rounded animate-pulse shrink-0" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div role="alert" className="p-6 text-center space-y-2">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-rose-50 text-rose-700">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">Could not load expenses</h3>
          <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
            {loadError}
          </p>
        </div>
      ) : expenses.length === 0 ? (
        <div className="px-6 py-10 text-center space-y-4">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-slate-100 text-slate-600">
            <ReceiptText className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">
              No expenses for {PERIOD_EMPTY_LABEL[period]}
            </h3>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Log a meal, bus ride, or study purchase to see your MYR total and category breakdown.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddExpense}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add first expense</span>
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {expenses.map((expense) => {
            const primaryTitle = expense.merchant || expense.description;
            const secondaryNote =
              expense.merchant && expense.description ? expense.description : null;
            const isConfirming = confirmDeleteId === expense.id;
            const isDeleting = deletingId === expense.id;

            return (
              <li
                key={expense.id}
                className="px-5 sm:px-6 py-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                      <CategoryIcon category={expense.category} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {primaryTitle}
                      </p>
                      {secondaryNote && (
                        <p className="text-xs text-slate-600 truncate">{secondaryNote}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        <span>{expense.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{expense.paymentMethod}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDisplayDate(expense.transactionDate)}
                        </span>
                        {expense.lineItems.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {expense.lineItems.length}{' '}
                              {expense.lineItems.length === 1 ? 'item' : 'items'}
                            </span>
                          </>
                        )}
                        {expense.isSplit && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {expense.splitCount ? `Shared by ${expense.splitCount} · ` : ''}
                              Your share of {formatSenToMYR(expense.totalPaidSen)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="text-sm sm:text-base font-semibold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                      {formatSenToMYR(expense.personalAmountSen)}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditExpense(expense)}
                        aria-label={`Edit ${primaryTitle}`}
                        className="min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] px-2 rounded-lg text-xs font-medium text-slate-600 hover:text-teal-800 hover:bg-teal-50 transition-colors inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>

                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(expense.id)}
                          aria-label={`Delete ${primaryTitle}`}
                          className="min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] px-2 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(expense)}
                            disabled={isDeleting}
                            className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting ? '...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={isDeleting}
                            className="min-h-[32px] px-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
