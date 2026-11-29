import type { PaymentMethod } from './expense';

export type ScanKind = 'receipt' | 'transfer';

export interface ReceiptDraftLineItem {
  description: string;
  quantity: number | null;
  unitPriceMyr: string | null;
}

export interface ReceiptDraft {
  kind: ScanKind;
  merchant: string | null;
  transactionDate: string | null;
  finalTotalMyr: string | null;
  paymentMethod: PaymentMethod | null;
  lineItems: ReceiptDraftLineItem[];
  reviewFields: string[];
}
