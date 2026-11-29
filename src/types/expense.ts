export const EXPENSE_CATEGORIES = [
  'Food',
  'Transport',
  'Study',
  'Shopping',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PAYMENT_METHODS = [
  'Cash',
  'Card',
  'DuitNow',
  'Other',
  'Unknown',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type DateFilterPeriod = 'today' | 'week' | 'month';

export interface LineItem {
  description: string;
  quantity: number;
  unitPriceSen: number;
}

export interface ExpenseRecord {
  id: string;
  uid: string;
  merchant: string;
  description: string;
  transactionDate: string; // YYYY-MM-DD in Asia/Kuala_Lumpur
  category: ExpenseCategory;
  paymentMethod: PaymentMethod;
  totalPaidSen: number;
  personalAmountSen: number;
  isSplit: boolean;
  lineItems: LineItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LineItemFormValue {
  description: string;
  quantity: string;
  unitPriceRm: string;
}

export interface ExpenseFormValues {
  merchant: string;
  transactionDate: string;
  description: string;
  category: ExpenseCategory | '';
  paymentMethod: PaymentMethod | '';
  totalPaidRm: string;
  lineItems: LineItemFormValue[];
}

export interface NormalizedExpensePayload {
  merchant: string;
  description: string;
  transactionDate: string;
  category: ExpenseCategory;
  paymentMethod: PaymentMethod;
  totalPaidSen: number;
  personalAmountSen: number;
  isSplit: boolean;
  lineItems: LineItem[];
}

export interface ExpenseValidationErrors {
  merchantOrDescription?: string;
  transactionDate?: string;
  category?: string;
  totalPaidRm?: string;
  lineItems?: string;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  totalSen: number;
  count: number;
  percentage: number;
}
