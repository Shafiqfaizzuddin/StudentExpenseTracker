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
import { validateExpenseForm } from '../utils/expenses';
import { formatSenToInputValue, formatSenToMYR, parseRinggitToSen } from '../utils/money';

interface ExpenseFormModalProps {
  isOpen: boolean;
  expenseToEdit: ExpenseRecord | null;
  onClose: () => void;
  onSubmit: (payload: NormalizedExpensePayload, existingId?: string) => Promise<void>;
}

function buildInitialValues(expense: ExpenseRecord | null): ExpenseFormValues {
  if (!expense) {
    return {
      merchant: '',
      transactionDate: getMalaysiaToday(),
      description: '',
      category: 'Food',
      paymentMethod: 'Unknown',
      totalPaidRm: '',
      lineItems: [],
    };
  }

  return {
    merchant: expense.merchant,
    transactionDate: expense.transactionDate,
    description: expense.description,
    category: expense.category,
    paymentMethod: expense.paymentMethod || 'Unknown',
    totalPaidRm: formatSenToInputValue(expense.totalPaidSen),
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
  onClose,
  onSubmit,
}: ExpenseFormModalProps) {
  const [values, setValues] = useState<ExpenseFormValues>(() =>
    buildInitialValues(expenseToEdit)
  );
  const [errors, setErrors] = useState<ExpenseValidationErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showLineItems, setShowLineItems] = useState(
    Boolean(expenseToEdit && expenseToEdit.lineItems.length > 0)
  );

  useEffect(() => {
    if (isOpen) {
      setValues(buildInitialValues(expenseToEdit));
      setErrors({});
      setSaveError(null);
      setShowLineItems(Boolean(expenseToEdit && expenseToEdit.lineItems.length > 0));
    }
  }, [isOpen, expenseToEdit]);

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

  const handleApplyLineItemsTotal = () => {
    if (lineItemsSumSen > 0) {
      setValues((prev) => ({
        ...prev,
        totalPaidRm: formatSenToInputValue(lineItemsSumSen),
      }));
      setErrors((prev) => ({ ...prev, totalPaidRm: undefined }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);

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
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl max-h-[92vh] flex flex-col overflow-hidden"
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

        <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
          <div className="px-5 sm:px-6 py-5 space-y-4 overflow-y-auto flex-1">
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
                  Total paid (MYR) *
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
                    onChange={(e) => {
                      setValues((prev) => ({ ...prev, totalPaidRm: e.target.value }));
                      if (errors.totalPaidRm) {
                        setErrors((prev) => ({ ...prev, totalPaidRm: undefined }));
                      }
                    }}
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

            <div>
              <label
                htmlFor="expense-merchant"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Merchant or recipient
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
                }}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div>
              <label
                htmlFor="expense-description"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Description or purpose
              </label>
              <input
                id="expense-description"
                type="text"
                maxLength={240}
                placeholder="e.g. Nasi lemak & teh tarik"
                value={values.description}
                onChange={(e) => {
                  setValues((prev) => ({ ...prev, description: e.target.value }));
                  if (errors.merchantOrDescription) {
                    setErrors((prev) => ({ ...prev, merchantOrDescription: undefined }));
                  }
                }}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
              />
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

            <div className="pt-2 border-t border-slate-100">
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
            </div>
          </div>

          <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-3 shrink-0">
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
        </form>
      </div>
    </div>
  );
}
