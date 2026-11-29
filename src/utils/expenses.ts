import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type CategoryBreakdownItem,
  type DateFilterPeriod,
  type ExpenseCategory,
  type ExpenseFormValues,
  type ExpenseRecord,
  type ExpenseValidationErrors,
  type LineItem,
  type NormalizedExpensePayload,
  type PaymentMethod,
} from '../types/expense';
import { isDateInPeriod, isValidCalendarDate } from './dates';
import { parseRinggitToSen } from './money';

const MAX_MERCHANT_LEN = 120;
const MAX_DESCRIPTION_LEN = 240;
const MAX_LINE_ITEMS = 50;
const MAX_LINE_ITEM_DESC_LEN = 120;

export function isExpenseCategory(val: string): val is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(val);
}

export function normalizePaymentMethod(val: string): PaymentMethod {
  if ((PAYMENT_METHODS as readonly string[]).includes(val)) {
    return val as PaymentMethod;
  }
  return 'Unknown';
}

export function parseSplitCount(raw: string): number | null {
  if (!/^[0-9]+$/.test(raw.trim())) return null;
  const count = Number(raw.trim());
  return Number.isSafeInteger(count) && count >= 2 ? count : null;
}

export function estimatePersonalShareSen(totalPaidRm: string, splitCount: string): number | null {
  const totalSen = parseRinggitToSen(totalPaidRm);
  const count = parseSplitCount(splitCount);
  return totalSen !== null && totalSen > 0 && count !== null
    ? Math.round(totalSen / count)
    : null;
}

export function validateExpenseForm(
  values: ExpenseFormValues
):
  | { ok: true; data: NormalizedExpensePayload }
  | { ok: false; errors: ExpenseValidationErrors } {
  const errors: ExpenseValidationErrors = {};

  const merchant = values.merchant.trim().slice(0, MAX_MERCHANT_LEN);
  const description = values.description.trim().slice(0, MAX_DESCRIPTION_LEN);
  const transactionDate = values.transactionDate.trim();

  if (!merchant && !description) {
    errors.merchantOrDescription = 'Enter a merchant/recipient or a description.';
  }
  if (values.sourceKind === 'transfer') {
    if (!merchant) errors.merchant = 'Enter the recipient shown on the transfer slip.';
    if (!description) errors.description = 'Enter what this outgoing payment was for.';
    const identifierPattern = /\b(?:account|acct|reference|ref\.?|transaction\s*(?:id|no))\b|\d(?:[\s-]?\d){5,}/i;
    if (merchant && identifierPattern.test(merchant)) {
      errors.merchant = 'Use the recipient name only. Omit account numbers and transfer references.';
    }
    if (description && identifierPattern.test(description)) {
      errors.description = 'Describe the expense without account numbers or transfer references.';
    }
    if (values.lineItems.some((row) => row.description.trim() || row.quantity.trim() || row.unitPriceRm.trim())) {
      errors.lineItems = 'Transfer slips do not use line items.';
    }
  }

  if (!isValidCalendarDate(transactionDate)) {
    errors.transactionDate = 'Enter a valid calendar date (YYYY-MM-DD).';
  }

  if (!values.category || !isExpenseCategory(values.category)) {
    errors.category = 'Select a category.';
  }

  const totalPaidSen = parseRinggitToSen(values.totalPaidRm);
  if (totalPaidSen === null || totalPaidSen <= 0) {
    errors.totalPaidRm = 'Enter a positive total in RM (e.g. 8.50).';
  }

  const splitCount = values.isSplit ? parseSplitCount(values.splitCount) : null;
  const personalAmountSen = values.isSplit
    ? parseRinggitToSen(values.personalAmountRm)
    : totalPaidSen;
  if (values.isSplit) {
    if (splitCount === null) {
      errors.splitCount = 'Enter a whole number of at least 2 people.';
    }
    if (personalAmountSen === null || personalAmountSen <= 0 ||
        (totalPaidSen !== null && personalAmountSen > totalPaidSen)) {
      errors.personalAmountRm = 'Enter a share above RM 0.00 and no greater than the receipt total.';
    } else if (values.shareMode === 'estimate' &&
        personalAmountSen !== estimatePersonalShareSen(values.totalPaidRm, values.splitCount)) {
      errors.personalAmountRm = 'Review the updated equal-share estimate.';
    }
    if (!values.shareConfirmed) {
      errors.shareConfirmed = 'Review and confirm your share before saving.';
    }
  }

  const normalizedLineItems: LineItem[] = [];
  for (let i = 0; i < values.lineItems.length && values.sourceKind !== 'transfer'; i += 1) {
    const row = values.lineItems[i];
    const itemDesc = row.description.trim();
    const itemQtyRaw = row.quantity.trim();
    const itemPriceRaw = row.unitPriceRm.trim();

    const isBlankRow = !itemDesc && !itemQtyRaw && !itemPriceRaw;
    if (isBlankRow) {
      continue;
    }

    if (!itemDesc) {
      errors.lineItems = `Line item #${i + 1} needs a description.`;
      break;
    }

    const quantity = itemQtyRaw === '' ? NaN : Number(itemQtyRaw);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) {
      errors.lineItems = `Line item #${i + 1} needs a valid quantity greater than 0.`;
      break;
    }

    const unitPriceSen = itemPriceRaw === '' ? null : parseRinggitToSen(itemPriceRaw);
    if (unitPriceSen === null || unitPriceSen < 0) {
      errors.lineItems = `Line item #${i + 1} unit price must be a valid RM amount.`;
      break;
    }

    normalizedLineItems.push({
      description: itemDesc.slice(0, MAX_LINE_ITEM_DESC_LEN),
      quantity: Math.round(quantity * 100) / 100,
      unitPriceSen,
    });
  }

  if (!errors.lineItems && normalizedLineItems.length > MAX_LINE_ITEMS) {
    errors.lineItems = `You can add at most ${MAX_LINE_ITEMS} line items.`;
  }

  if (Object.keys(errors).length > 0 || totalPaidSen === null || personalAmountSen === null || !isExpenseCategory(values.category)) {
    return { ok: false, errors };
  }

  const paymentMethod = normalizePaymentMethod(values.paymentMethod);

  return {
    ok: true,
    data: {
      merchant,
      description,
      transactionDate,
      category: values.category,
      paymentMethod,
      totalPaidSen,
      personalAmountSen,
      isSplit: values.isSplit,
      ...(values.isSplit && splitCount !== null ? { splitCount } : {}),
      lineItems: normalizedLineItems,
    },
  };
}

export function filterExpensesByPeriod(
  expenses: ExpenseRecord[],
  period: DateFilterPeriod,
  referenceDateStr?: string
): ExpenseRecord[] {
  return expenses.filter((item) =>
    isDateInPeriod(item.transactionDate, period, referenceDateStr)
  );
}

export function sortExpensesNewestFirst(expenses: ExpenseRecord[]): ExpenseRecord[] {
  return [...expenses].sort((a, b) => {
    if (a.transactionDate !== b.transactionDate) {
      return a.transactionDate < b.transactionDate ? 1 : -1;
    }
    if (a.updatedAtMs !== b.updatedAtMs) {
      return b.updatedAtMs - a.updatedAtMs;
    }
    return b.createdAtMs - a.createdAtMs;
  });
}

export function summarizeExpenses(expenses: ExpenseRecord[]): {
  totalPersonalSen: number;
  count: number;
  byCategory: CategoryBreakdownItem[];
} {
  const totals = new Map<ExpenseCategory, { totalSen: number; count: number }>();
  for (const cat of EXPENSE_CATEGORIES) {
    totals.set(cat, { totalSen: 0, count: 0 });
  }

  let totalPersonalSen = 0;
  for (const exp of expenses) {
    totalPersonalSen += exp.personalAmountSen;
    const entry = totals.get(exp.category);
    if (entry) {
      entry.totalSen += exp.personalAmountSen;
      entry.count += 1;
    }
  }

  const byCategory: CategoryBreakdownItem[] = EXPENSE_CATEGORIES.map((category) => {
    const entry = totals.get(category)!;
    const percentage =
      totalPersonalSen > 0
        ? Math.round((entry.totalSen / totalPersonalSen) * 100)
        : 0;
    return {
      category,
      totalSen: entry.totalSen,
      count: entry.count,
      percentage,
    };
  }).sort((a, b) => b.totalSen - a.totalSen);

  return {
    totalPersonalSen,
    count: expenses.length,
    byCategory,
  };
}
