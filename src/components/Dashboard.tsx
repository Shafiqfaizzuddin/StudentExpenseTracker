import { useEffect, useMemo, useState } from 'react';
import { Plus, ScanLine } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  formatFriendlySaveError,
  isPermissionDeniedError,
} from '../lib/firestoreErrors';
import {
  createExpense,
  deleteExpense,
  subscribeToUserExpenses,
  updateExpense,
} from '../services/expenseService';
import type {
  DateFilterPeriod,
  ExpenseRecord,
  NormalizedExpensePayload,
} from '../types/expense';
import type { ReceiptDraft } from '../types/receipt';
import { getMalaysiaPeriodRange, getMalaysiaToday } from '../utils/dates';
import {
  filterExpensesByPeriod,
  sortExpensesNewestFirst,
  summarizeExpenses,
} from '../utils/expenses';
import { formatSenToMYR } from '../utils/money';
import { CategoryBreakdown } from './CategoryBreakdown';
import { ExpenseFormModal } from './ExpenseFormModal';
import { ExpenseList } from './ExpenseList';
import { ReceiptScannerModal } from './ReceiptScannerModal';
import { TopBar } from './TopBar';

interface DashboardProps {
  user: User;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
}

const PERIOD_OPTIONS: { id: DateFilterPeriod; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
];

export function Dashboard({ user, onSignOut, signingOut }: DashboardProps) {
  const [period, setPeriod] = useState<DateFilterPeriod>('today');
  const [allExpenses, setAllExpenses] = useState<ExpenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fatalPermissionError, setFatalPermissionError] = useState<Error | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [expenseToEdit, setExpenseToEdit] = useState<ExpenseRecord | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft | null>(null);
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [receiptIsPdf, setReceiptIsPdf] = useState(false);
  const [scanModel, setScanModel] = useState<string | null>(null);

  const clearReceiptReview = () => {
    if (receiptImageUrl) URL.revokeObjectURL(receiptImageUrl);
    setReceiptImageUrl(null);
    setReceiptIsPdf(false);
    setReceiptDraft(null);
    setScanModel(null);
  };

  useEffect(() => {
    setLoading(true);
    setLoadError(null);

    const unsubscribe = subscribeToUserExpenses(
      user.uid,
      (records) => {
        setAllExpenses(records);
        setLoading(false);
        setLoadError(null);
      },
      (err) => {
        setLoading(false);
        if (isPermissionDeniedError(err)) {
          setFatalPermissionError(err);
        } else {
          setLoadError(formatFriendlySaveError(err));
        }
      }
    );

    return () => unsubscribe();
  }, [user.uid]);

  if (fatalPermissionError) {
    throw fatalPermissionError;
  }

  const malaysiaToday = getMalaysiaToday();
  const periodMeta = useMemo(
    () => getMalaysiaPeriodRange(period, malaysiaToday),
    [period, malaysiaToday]
  );

  const filteredExpenses = useMemo(() => {
    const filtered = filterExpensesByPeriod(allExpenses, period, malaysiaToday);
    return sortExpensesNewestFirst(filtered);
  }, [allExpenses, period, malaysiaToday]);

  const summary = useMemo(
    () => summarizeExpenses(filteredExpenses),
    [filteredExpenses]
  );

  const handleOpenAdd = () => {
    clearReceiptReview();
    setExpenseToEdit(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (expense: ExpenseRecord) => {
    clearReceiptReview();
    setExpenseToEdit(expense);
    setFormOpen(true);
  };

  const openReceiptReview = (draft: ReceiptDraft | null, file: File | null, model: string | null) => {
    clearReceiptReview();
    setReceiptDraft(draft);
    setReceiptImageUrl(file ? URL.createObjectURL(file) : null);
    setReceiptIsPdf(Boolean(file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))));
    setScanModel(model);
    setExpenseToEdit(null);
    setScannerOpen(false);
    setFormOpen(true);
  };

  const handleSaveExpense = async (
    payload: NormalizedExpensePayload,
    existingId?: string
  ) => {
    try {
      if (existingId) {
        await updateExpense(user.uid, existingId, payload);
      } else {
        await createExpense(user.uid, payload);
      }
    } catch (error) {
      throw new Error(formatFriendlySaveError(error));
    }
  };

  const handleDeleteExpense = async (expense: ExpenseRecord) => {
    try {
      await deleteExpense(user.uid, expense.id);
    } catch (error) {
      throw new Error(formatFriendlySaveError(error));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24 sm:pb-12">
      <TopBar
        user={user}
        onAddExpense={handleOpenAdd}
        onSignOut={onSignOut}
        signingOut={signingOut}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div
            role="group"
            aria-label="Date range filter"
            className="inline-flex p-1 bg-slate-200/75 rounded-xl w-full sm:w-auto"
          >
            {PERIOD_OPTIONS.map((option) => {
              const active = period === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(option.id)}
                  className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {periodMeta.label} · Asia/Kuala_Lumpur
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <section
              aria-labelledby="total-spending-heading"
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <h1
                  id="total-spending-heading"
                  className="text-xs font-semibold text-slate-500"
                >
                  {PERIOD_OPTIONS.find((p) => p.id === period)?.label} spending
                </h1>
                {loading ? (
                  <div className="h-10 w-44 bg-slate-100 rounded-lg animate-pulse" />
                ) : (
                  <p className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 font-mono tabular-nums">
                    {formatSenToMYR(summary.totalPersonalSen)}
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  {loading
                    ? 'Syncing ledger...'
                    : `${summary.count} ${summary.count === 1 ? 'expense' : 'expenses'} · Personal share total`}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setScannerOpen(true)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl border border-teal-700 bg-white text-teal-800 text-sm font-semibold hover:bg-teal-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer">
                  <ScanLine className="w-4 h-4" aria-hidden="true" />
                  <span>Scan receipt or slip</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add expense</span>
                </button>
              </div>
            </section>

            <ExpenseList
              expenses={filteredExpenses}
              period={period}
              loading={loading}
              loadError={loadError}
              onAddExpense={handleOpenAdd}
              onEditExpense={handleOpenEdit}
              onDeleteExpense={handleDeleteExpense}
            />
          </div>

          <aside className="lg:col-span-5 space-y-6">
            <CategoryBreakdown
              items={summary.byCategory}
              totalSen={summary.totalPersonalSen}
              loading={loading}
            />

            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-2">
              <h2 className="text-sm font-bold text-slate-900">How totals are counted</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Filters use your transaction calendar date in Malaysia time
                (Asia/Kuala_Lumpur) with weeks starting on Monday. Totals sum your
                personal share, which equals the full amount paid for unsplit entries.
              </p>
            </section>
          </aside>
        </div>
      </main>

      <ExpenseFormModal
        isOpen={formOpen}
        expenseToEdit={expenseToEdit}
        receiptDraft={receiptDraft}
        receiptImageUrl={receiptImageUrl}
        receiptIsPdf={receiptIsPdf}
        scanModel={scanModel}
        onClose={() => { setFormOpen(false); clearReceiptReview(); }}
        onSubmit={handleSaveExpense}
      />
      {scannerOpen && <ReceiptScannerModal
        onClose={() => setScannerOpen(false)}
        onUseDraft={(draft, file, model) => openReceiptReview(draft, file, model)}
        onManualEntry={(file, kind) => openReceiptReview(kind === 'transfer' ? {
          kind: 'transfer', merchant: null, transactionDate: null, finalTotalMyr: null,
          paymentMethod: null, lineItems: [],
          reviewFields: ['Recipient', 'Transaction date', 'Amount', 'Payment method', 'Purpose'],
        } : null, file, null)}
      />}
    </div>
  );
}
