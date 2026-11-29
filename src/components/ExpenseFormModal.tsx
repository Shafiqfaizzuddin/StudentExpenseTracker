import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseFormValues,
  type ExpenseRecord,
  type ExpenseValidationErrors,
  type LineItemFormValue,
  type NormalizedExpensePayload,
} from '../types/expense';
import { getMalaysiaToday } from '../utils/dates';
import { estimatePersonalShareSen, parseSplitCount, validateExpenseForm } from '../utils/expenses';
import { formatSenToInputValue, formatSenToMYR, parseRinggitToSen } from '../utils/money';
import type { ReceiptDraft } from '../types/receipt';

interface ExpenseFormModalProps {
  isOpen: boolean;
  expenseToEdit: ExpenseRecord | null;
  receiptDraft?: ReceiptDraft | null;
  receiptImageUrl?: string | null;
  receiptIsPdf?: boolean;
  scanModel?: string | null;
  onClose: () => void;
  onSubmit: (payload: NormalizedExpensePayload, existingId?: string) => Promise<void>;
}

function buildInitialValues(expense: ExpenseRecord | null, draft?: ReceiptDraft | null): ExpenseFormValues {
  if (draft && !expense) {
    return {
      sourceKind: draft.kind,
      merchant: draft.merchant ?? '',
      transactionDate: draft.transactionDate ?? '',
      description: '',
      category: '',
      paymentMethod: draft.paymentMethod ?? 'Unknown',
      totalPaidRm: draft.finalTotalMyr ?? '',
      isSplit: false,
      splitCount: '',
      personalAmountRm: '',
      shareMode: 'estimate',
      shareConfirmed: false,
      shareNeedsReview: false,
      lineItems: draft.lineItems.map((item) => ({
        description: item.description,
        quantity: item.quantity === null ? '' : String(item.quantity),
        unitPriceRm: item.unitPriceMyr ?? '',
      })),
    };
  }
  if (!expense) {
    return {
      sourceKind: 'manual',
      merchant: '',
      transactionDate: getMalaysiaToday(),
      description: '',
      category: 'Food',
      paymentMethod: 'Unknown',
      totalPaidRm: '',
      isSplit: false,
      splitCount: '',
      personalAmountRm: '',
      shareMode: 'estimate',
      shareConfirmed: false,
      shareNeedsReview: false,
      lineItems: [],
    };
  }

  return {
    sourceKind: 'manual',
    merchant: expense.merchant,
    transactionDate: expense.transactionDate,
    description: expense.description,
    category: expense.category,
    paymentMethod: expense.paymentMethod || 'Unknown',
    totalPaidRm: formatSenToInputValue(expense.totalPaidSen),
    isSplit: expense.isSplit,
    splitCount: expense.splitCount ? String(expense.splitCount) : '',
    personalAmountRm: formatSenToInputValue(expense.personalAmountSen),
    shareMode: 'manual',
    shareConfirmed: expense.isSplit,
    shareNeedsReview: false,
    lineItems: expense.lineItems.map((item) => ({
      description: item.description,
      quantity: String(item.quantity),
      unitPriceRm: formatSenToInputValue(item.unitPriceSen),
    })),
  };
}

export function ExpenseFormModal({
  isOpen,
  expenseToEdit,
  receiptDraft,
  receiptImageUrl,
  receiptIsPdf,
  scanModel,
  onClose,
  onSubmit,
}: ExpenseFormModalProps) {
  const [values, setValues] = useState<ExpenseFormValues>(() =>
    buildInitialValues(expenseToEdit, receiptDraft)
  );
  const [errors, setErrors] = useState<ExpenseValidationErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftConfirmed, setDraftConfirmed] = useState(false);
  const [outgoingConfirmed, setOutgoingConfirmed] = useState(false);
  const [showLineItems, setShowLineItems] = useState(
    Boolean((expenseToEdit && expenseToEdit.lineItems.length > 0) || receiptDraft?.lineItems.length)
  );

  useEffect(() => {
    if (isOpen) {
      setValues(buildInitialValues(expenseToEdit, receiptDraft));
      setErrors({});
      setSaveError(null);
      setDraftConfirmed(false);
      setOutgoingConfirmed(false);
      setShowLineItems(Boolean((expenseToEdit && expenseToEdit.lineItems.length > 0) || receiptDraft?.lineItems.length));
    }
  }, [isOpen, expenseToEdit, receiptDraft]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) {
    return null;
  }

  const isEditing = Boolean(expenseToEdit);
  const receiptTotalSen = parseRinggitToSen(values.totalPaidRm);
  const myShareSen = values.isSplit
    ? parseRinggitToSen(values.personalAmountRm)
    : receiptTotalSen;

  const handleAddLineItem = () => {
    setShowLineItems(true);
    setValues((prev) => ({
      ...prev,
      lineItems: [
        ...prev.lineItems,
        { description: '', quantity: '1', unitPriceRm: '' },
      ],
    }));
  };

  const handleUpdateLineItem = (
    index: number,
    field: keyof LineItemFormValue,
    val: string
  ) => {
    setValues((prev) => {
      const next = [...prev.lineItems];
      next[index] = { ...next[index], [field]: val };
      return { ...prev, lineItems: next };
    });
  };

  const handleRemoveLineItem = (index: number) => {
    setValues((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((_, idx) => idx !== index),
    }));
  };

  const computeLineItemsSumSen = (): number => {
    let sum = 0;
    for (const row of values.lineItems) {
      const qty = row.quantity.trim() === '' ? 1 : Number(row.quantity);
      const priceSen = parseRinggitToSen(row.unitPriceRm);
      if (Number.isFinite(qty) && qty > 0 && priceSen !== null) {
        sum += Math.round(qty * priceSen);
      }
    }
    return sum;
  };

  const lineItemsSumSen = computeLineItemsSumSen();

  const changeReceiptTotal = (totalPaidRm: string) => {
    setValues((prev) => {
      if (!prev.isSplit) return { ...prev, totalPaidRm };
      if (prev.shareMode === 'manual') {
        return { ...prev, totalPaidRm, shareConfirmed: false, shareNeedsReview: true };
      }
      const estimate = estimatePersonalShareSen(totalPaidRm, prev.splitCount);
      return {
        ...prev,
        totalPaidRm,
        personalAmountRm: estimate === null ? '' : formatSenToInputValue(estimate),
        shareConfirmed: false,
      };
    });
    setErrors((prev) => ({ ...prev, totalPaidRm: undefined, personalAmountRm: undefined, shareConfirmed: undefined }));
  };

  const changeSplitCount = (splitCount: string) => {
    setValues((prev) => {
      if (prev.shareMode === 'manual') {
        return { ...prev, splitCount, shareConfirmed: false, shareNeedsReview: true };
      }
      const estimate = estimatePersonalShareSen(prev.totalPaidRm, splitCount);
      return {
        ...prev,
        splitCount,
        personalAmountRm: estimate === null ? '' : formatSenToInputValue(estimate),
        shareConfirmed: false,
      };
    });
    setErrors((prev) => ({ ...prev, splitCount: undefined, personalAmountRm: undefined, shareConfirmed: undefined }));
  };

  const handleApplyLineItemsTotal = () => {
    if (lineItemsSumSen > 0) {
      changeReceiptTotal(formatSenToInputValue(lineItemsSumSen));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (receiptImageUrl && !draftConfirmed) {
      setSaveError('Review the receipt details and confirm them before saving.');
      return;
    }
    if (values.sourceKind === 'transfer' && !outgoingConfirmed) {
      setSaveError('Confirm that this transfer was your outgoing expense before saving.');
      return;
    }

    const validation = validateExpenseForm(values);
    if (!validation.ok) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await onSubmit(validation.data, expenseToEdit?.id);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Failed to save expense. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs p-0 sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-form-title"
        className={`w-full ${receiptImageUrl ? 'lg:max-w-5xl' : 'sm:max-w-lg'} bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col overflow-hidden`}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="expense-form-title" className="text-lg font-bold text-slate-900">
              {isEditing ? 'Edit expense' : 'Add expense'}
            </h2>
            <p className="text-xs text-slate-500">
              Amounts are saved in MYR (sen) using Malaysia calendar dates.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close expense form"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden">
        {receiptImageUrl && (
          <aside className="lg:w-2/5 shrink-0 max-h-72 lg:max-h-none lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-100 p-3">
            {receiptIsPdf
              ? <object data={receiptImageUrl} type="application/pdf" aria-label="PDF being reviewed" className="w-full h-64 lg:h-[70vh]">
                  <a href={receiptImageUrl} target="_blank" rel="noreferrer">Open PDF to review</a>
                </object>
              : <img src={receiptImageUrl} alt="Receipt being reviewed" className="w-full h-full lg:h-auto object-contain" />}
          </aside>
        )}
        <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
          <div className="px-5 sm:px-6 py-5 space-y-4 overflow-y-auto flex-1">
            {(receiptImageUrl || values.sourceKind === 'transfer') && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">{values.sourceKind === 'transfer' ? 'Check this outgoing transfer' : 'Check the receipt details before saving'}</p>
                {scanModel && <p>Scanned with {scanModel}. The uploaded file stays on this screen only.</p>}
                {receiptDraft?.reviewFields.length ? <p>Review: {receiptDraft.reviewFields.join(', ')}.</p> : null}
                <p>{values.sourceKind === 'transfer'
                  ? 'Enter what the payment was for and select a category. Do not enter account numbers or transfer references. If RM 12.00 was already your own share, leave Split this receipt off.'
                  : 'Confirm the printed final total separately from line items; taxes and discounts may differ.'}</p>
              </div>
            )}
            {saveError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{saveError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="expense-total-rm"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Receipt total (MYR) *
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-500 pointer-events-none">
                    RM
                  </span>
                  <input
                    id="expense-total-rm"
                    type="text"
                    inputMode="decimal"
                    placeholder="8.50"
                    value={values.totalPaidRm}
                    onChange={(e) => changeReceiptTotal(e.target.value)}
                    className="w-full min-h-[44px] pl-11 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
                {errors.totalPaidRm && (
                  <p className="mt-1 text-xs text-rose-700">{errors.totalPaidRm}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="expense-date"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Transaction date *
                </label>
                <input
                  id="expense-date"
                  type="date"
                  value={values.transactionDate}
                  onChange={(e) => {
                    setValues((prev) => ({ ...prev, transactionDate: e.target.value }));
                    if (errors.transactionDate) {
                      setErrors((prev) => ({ ...prev, transactionDate: undefined }));
                    }
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                />
                {errors.transactionDate && (
                  <p className="mt-1 text-xs text-rose-700">{errors.transactionDate}</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label htmlFor="expense-is-split" className="flex items-center gap-3 text-sm font-semibold text-slate-900 cursor-pointer">
                <input
                  id="expense-is-split"
                  type="checkbox"
                  checked={values.isSplit}
                  onChange={(e) => {
                    const isSplit = e.target.checked;
                    setValues((prev) => {
                      const estimate = estimatePersonalShareSen(prev.totalPaidRm, prev.splitCount);
                      return {
                        ...prev,
                        isSplit,
                        personalAmountRm: isSplit && prev.shareMode === 'estimate'
                          ? estimate === null ? '' : formatSenToInputValue(estimate)
                          : prev.personalAmountRm,
                        shareConfirmed: false,
                      };
                    });
                    setErrors((prev) => ({ ...prev, splitCount: undefined, personalAmountRm: undefined, shareConfirmed: undefined }));
                  }}
                  className="h-4 w-4 accent-teal-700"
                />
                Split this receipt
              </label>
              {values.isSplit && (
                <div className="space-y-3 pl-7">
                  <p className="text-xs text-slate-600">
                    Record your own share, whether you paid a friend or covered the group bill.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="expense-split-count" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        People sharing, including you *
                      </label>
                      <input
                        id="expense-split-count"
                        type="text"
                        inputMode="numeric"
                        placeholder="4"
                        value={values.splitCount}
                        onChange={(e) => changeSplitCount(e.target.value)}
                        aria-invalid={Boolean(errors.splitCount)}
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                      />
                      {errors.splitCount && <p className="mt-1 text-xs text-rose-700">{errors.splitCount}</p>}
                    </div>
                    <div>
                      <label htmlFor="expense-my-share" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        My share (MYR) *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-500 pointer-events-none">RM</span>
                        <input
                          id="expense-my-share"
                          type="text"
                          inputMode="decimal"
                          placeholder="12.00"
                          value={values.personalAmountRm}
                          onChange={(e) => {
                            setValues((prev) => ({ ...prev, personalAmountRm: e.target.value, shareMode: 'manual', shareConfirmed: false }));
                            setErrors((prev) => ({ ...prev, personalAmountRm: undefined, shareConfirmed: undefined }));
                          }}
                          aria-invalid={Boolean(errors.personalAmountRm)}
                          className="w-full min-h-[44px] pl-11 pr-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                        />
                      </div>
                      {errors.personalAmountRm && <p className="mt-1 text-xs text-rose-700">{errors.personalAmountRm}</p>}
                    </div>
                  </div>
                  {!values.shareConfirmed && (
                    <p className="text-xs text-amber-800" role="status">
                      {values.shareNeedsReview
                        ? 'The receipt total or number of people changed. Your edited share was kept. Review it before saving.'
                        : values.shareMode === 'estimate'
                          ? 'Estimated equal share, rounded to the nearest sen. Confirm it or edit for an uneven split.'
                          : 'Review your edited share before saving.'}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const totalSen = parseRinggitToSen(values.totalPaidRm);
                      const shareSen = parseRinggitToSen(values.personalAmountRm);
                      if (parseSplitCount(values.splitCount) === null || totalSen === null || totalSen <= 0 ||
                          shareSen === null || shareSen <= 0 || shareSen > totalSen) {
                        const result = validateExpenseForm(values);
                        if (!result.ok) setErrors(result.errors);
                        return;
                      }
                      setValues((prev) => ({ ...prev, shareConfirmed: true, shareNeedsReview: false }));
                      setErrors((prev) => ({ ...prev, shareConfirmed: undefined, personalAmountRm: undefined }));
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-teal-700 text-xs font-semibold text-teal-800 hover:bg-teal-50 cursor-pointer"
                  >
                    {values.shareConfirmed ? 'Share confirmed' : 'Confirm my share'}
                  </button>
                  {errors.shareConfirmed && <p className="text-xs text-rose-700">{errors.shareConfirmed}</p>}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="expense-merchant"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                  {values.sourceKind === 'transfer' ? 'Recipient *' : 'Merchant or recipient'}
              </label>
              <input
                id="expense-merchant"
                type="text"
                maxLength={120}
                placeholder="e.g. Mamak Corner, Grab, Popular Bookstore"
                value={values.merchant}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, merchant: e.target.value }));
                  if (errors.merchantOrDescription) {
                    setErrors((prev) => ({ ...prev, merchantOrDescription: undefined }));
                  }
                    if (errors.merchant) setErrors((prev) => ({ ...prev, merchant: undefined }));
                }}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              />
              {errors.merchant && <p className="mt-1 text-xs text-rose-700">{errors.merchant}</p>}
            </div>

            <div>
              <label
                htmlFor="expense-description"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {values.sourceKind === 'transfer' ? 'What was this payment for? *' : 'Description or purpose'}
              </label>
              <input
                id="expense-description"
                type="text"
                maxLength={240}
                placeholder={values.sourceKind === 'transfer' ? 'e.g. Dinner split with friends' : 'e.g. Nasi lemak & teh tarik'}
                value={values.description}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, description: e.target.value }));
                  if (errors.merchantOrDescription) {
                    setErrors((prev) => ({ ...prev, merchantOrDescription: undefined }));
                  }
                  if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
                }}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              />
              {errors.description && <p className="mt-1 text-xs text-rose-700">{errors.description}</p>}
              {errors.merchantOrDescription && (
                <p className="mt-1 text-xs text-rose-700">
                  {errors.merchantOrDescription}
                </p>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Category *
              </span>
              <div
                role="group"
                aria-label="Category"
                className="grid grid-cols-3 sm:grid-cols-5 gap-2"
              >
                {EXPENSE_CATEGORIES.map((category) => {
                  const selected = values.category === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setValues((prev) => ({ ...prev, category }));
                        if (errors.category) {
                          setErrors((prev) => ({ ...prev, category: undefined }));
                        }
                      }}
                      className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
              {errors.category && (
                <p className="mt-1 text-xs text-rose-700">{errors.category}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="expense-payment-method"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Payment method
              </label>
              <select
                id="expense-payment-method"
                value={values.paymentMethod || 'Unknown'}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    paymentMethod: e.target.value as ExpenseFormValues['paymentMethod'],
                  }))
                }
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>

            {values.sourceKind !== 'transfer' && <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-expanded={showLineItems}
                  onClick={() => {
                    if (!showLineItems && values.lineItems.length === 0) {
                      handleAddLineItem();
                    } else {
                      setShowLineItems((prev) => !prev);
                    }
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-teal-800 cursor-pointer"
                >
                  {showLineItems ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    Line items (optional
                    {values.lineItems.length > 0 ? ` · ${values.lineItems.length}` : ''})
                  </span>
                </button>

                {showLineItems && lineItemsSumSen > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyLineItemsTotal}
                    className="text-xs font-medium text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer"
                  >
                    Use sum ({formatSenToMYR(lineItemsSumSen)})
                  </button>
                )}
              </div>

              {errors.lineItems && (
                <p className="mt-1.5 text-xs text-rose-700">{errors.lineItems}</p>
              )}

              {showLineItems && (
                <div className="mt-3 space-y-2.5">
                  {values.lineItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200/80"
                    >
                      <div className="col-span-12 sm:col-span-5">
                        <label htmlFor={`item-desc-${idx}`} className="sr-only">
                          Item {idx + 1} description
                        </label>
                        <input
                          id={`item-desc-${idx}`}
                          type="text"
                          maxLength={120}
                          placeholder="Item description"
                          value={item.description}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, 'description', e.target.value)
                          }
                          className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label htmlFor={`item-qty-${idx}`} className="sr-only">
                          Item {idx + 1} quantity
                        </label>
                        <input
                          id={`item-qty-${idx}`}
                          type="number"
                          min="0.01"
                          step="any"
                          placeholder="Qty"
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, 'quantity', e.target.value)
                          }
                          className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-4">
                        <label htmlFor={`item-price-${idx}`} className="sr-only">
                          Item {idx + 1} unit price in RM
                        </label>
                        <input
                          id={`item-price-${idx}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="Unit RM"
                          value={item.unitPriceRm}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, 'unitPriceRm', e.target.value)
                          }
                          className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveLineItem(idx)}
                          aria-label={`Remove line item ${idx + 1}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-700 hover:border-teal-700 hover:text-teal-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add line item</span>
                  </button>
                </div>
              )}
            </div>}
          </div>

          <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 space-y-3 shrink-0">
            {values.sourceKind === 'transfer' && (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={outgoingConfirmed} onChange={(event) => {
                  setOutgoingConfirmed(event.target.checked);
                  setSaveError(null);
                }} className="h-4 w-4 accent-teal-700" />
                I confirm this transfer was my outgoing expense
              </label>
            )}
            {receiptImageUrl && (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={draftConfirmed} onChange={(event) => {
                  setDraftConfirmed(event.target.checked);
                  setSaveError(null);
                }} className="h-4 w-4 accent-teal-700" />
                I checked these expense details against the {values.sourceKind === 'transfer' ? 'transfer slip' : 'receipt'}
              </label>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs" aria-live="polite">
              <div>
                <p className="text-slate-500">Receipt total</p>
                <p className="font-semibold font-mono tabular-nums text-slate-900">
                  {receiptTotalSen === null ? '—' : formatSenToMYR(receiptTotalSen)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">
                  My share {values.isSplit && !values.shareConfirmed
                    ? values.shareMode === 'estimate' ? '(estimate)' : '(review needed)'
                    : ''}
                </p>
                <p className="font-semibold font-mono tabular-nums text-teal-800">
                  {myShareSen === null ? '—' : formatSenToMYR(myShareSen)}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : isEditing ? 'Save changes' : 'Save expense'}
              </button>
            </div>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}
