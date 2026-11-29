import type { Request, Response } from 'express';
import { isValidCalendarDate } from '../utils/dates';
import { formatSenToInputValue, parseRinggitToSen } from '../utils/money';
import type { PaymentMethod } from '../types/expense';
import type { ReceiptDraft, ReceiptDraftLineItem, ScanKind } from '../types/receipt';
import { PdfReadError, renderPdfPages } from './pdfPages';

export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;
const REVIEW_FIELDS = ['Merchant', 'Transaction date', 'Final amount', 'Payment method', 'Line items'];
const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Card', 'DuitNow', 'Other', 'Unknown'];

const receiptSchema = {
  type: 'object',
  properties: {
    merchant: { type: ['string', 'null'] },
    transactionDate: { type: ['string', 'null'] },
    finalTotalMyr: { type: ['string', 'null'] },
    paymentMethod: { type: ['string', 'null'] },
    lineItems: {
      type: 'array',
      maxItems: 50,
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          quantity: { type: ['number', 'null'] },
          unitPriceMyr: { type: ['string', 'null'] },
        },
        required: ['description', 'quantity', 'unitPriceMyr'],
      },
    },
    reviewFields: { type: 'array', maxItems: 5, items: { type: 'string', enum: REVIEW_FIELDS } },
  },
  required: ['merchant', 'transactionDate', 'finalTotalMyr', 'paymentMethod', 'lineItems', 'reviewFields'],
};

const receiptPrompt = `Read the shop receipt image and return only JSON matching the schema. If multiple images are provided, they are PDF pages in order and belong to one receipt.
merchant: printed shop name, or null if unreadable.
transactionDate: printed date as YYYY-MM-DD only when unambiguous, otherwise null.
finalTotalMyr: the printed FINAL amount paid as a decimal MYR string such as "48.00", or null. Do not use the subtotal or add up line items; taxes and discounts may change the final amount.
paymentMethod: Cash, Card, DuitNow, Other, or null; use null unless visible text proves it.
lineItems: visible purchased items with description, quantity, and unitPriceMyr. Use null for an unreadable quantity or unit price. Do not invent items.
reviewFields: a short list of names from Merchant, Transaction date, Final amount, Payment method, Line items ONLY when that field is uncertain or unreadable. If all visible values are clear, use an empty list.
For a blank, unreadable, or non-receipt image, use null for fields and [] for lineItems. Never guess.`;

const transferReviewFields = ['Recipient', 'Transaction date', 'Amount', 'Payment method', 'Purpose'];
const transferSchema = {
  type: 'object',
  properties: {
    recipient: { type: ['string', 'null'] },
    transactionDate: { type: ['string', 'null'] },
    amountMyr: { type: ['string', 'null'] },
    paymentMethod: { type: ['string', 'null'] },
    reviewFields: { type: 'array', maxItems: 5, items: { type: 'string', enum: transferReviewFields } },
  },
  required: ['recipient', 'transactionDate', 'amountMyr', 'paymentMethod', 'reviewFields'],
};

const transferPrompt = `Read this Maybank DuitNow transfer slip and return only JSON matching the schema. If multiple images are provided, they are PDF pages in order and belong to one slip.
recipient: the displayed recipient name only, or null. Never include an account number, phone number, transfer reference, or transaction ID.
transactionDate: the displayed transfer date as YYYY-MM-DD only if unambiguous, otherwise null.
amountMyr: the displayed transferred amount as a decimal MYR string such as "12.00", or null. Do not infer the purpose or a group bill amount.
paymentMethod: DuitNow only if the slip visibly says DuitNow; otherwise null.
reviewFields: include only uncertain or unreadable fields from Recipient, Transaction date, Amount, Payment method, Purpose. Always include Purpose because the student must describe what the payment was for.
For a blank, unreadable, or non-transfer image, use null fields. Ignore account numbers, transfer references, and any other identifiers. Never guess.`;

export class ScanError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function isPng(bytes: Buffer): boolean {
  return bytes.length >= 45 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR' &&
    bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0 &&
    bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND';
}

function isJpeg(bytes: Buffer): boolean {
  return bytes.length > 64 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
}

export function validateReceiptImage(bytes: Buffer, mimeType: string): void {
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(mimeType)) {
    throw new ScanError(415, 'Choose a JPEG, PNG, or PDF file.');
  }
  if (bytes.length === 0 || bytes.length > MAX_RECEIPT_BYTES) {
    throw new ScanError(413, 'File must be between 1 byte and 8 MB.');
  }
  if (mimeType === 'application/pdf') {
    if (bytes.toString('ascii', 0, 5) !== '%PDF-') {
      throw new ScanError(422, 'The PDF could not be read. Try a different PDF or enter it manually.');
    }
  } else if (!(mimeType === 'image/png' ? isPng(bytes) : isJpeg(bytes))) {
    throw new ScanError(422, 'The image could not be read. Try a clear JPEG or PNG photo.');
  }
}

function textOrNull(value: unknown, maxLength: number): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new ScanError(502, 'The scanner returned invalid receipt data. Please try again.');
  return value.trim().slice(0, maxLength) || null;
}

export function validateModelDraft(raw: unknown): ReceiptDraft {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ScanError(502, 'The scanner returned invalid receipt data. Please try again.');
  }
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.lineItems) || !Array.isArray(data.reviewFields)) {
    throw new ScanError(502, 'The scanner returned invalid receipt data. Please try again.');
  }

  const review = new Set<string>();
  for (const field of data.reviewFields) {
    if (typeof field === 'string' && REVIEW_FIELDS.includes(field)) review.add(field);
  }
  const merchant = textOrNull(data.merchant, 120);
  if (!merchant) review.add('Merchant');

  const dateText = textOrNull(data.transactionDate, 30);
  const transactionDate = dateText && isValidCalendarDate(dateText) ? dateText : null;
  if (!transactionDate) review.add('Transaction date');

  const totalText = textOrNull(data.finalTotalMyr, 30);
  const totalSen = totalText === null ? null : parseRinggitToSen(totalText);
  const finalTotalMyr = totalSen !== null && totalSen > 0 ? formatSenToInputValue(totalSen) : null;
  if (!finalTotalMyr) review.add('Final amount');

  const methodText = textOrNull(data.paymentMethod, 30);
  const normalizedMethod = methodText ? PAYMENT_METHODS.find((method) => method.toLowerCase() === methodText.toLowerCase()) : null;
  const paymentMethod = normalizedMethod ?? null;
  if (!paymentMethod || paymentMethod === 'Unknown') review.add('Payment method');

  const lineItems: ReceiptDraftLineItem[] = [];
  if (data.lineItems.length > 50) review.add('Line items');
  for (const item of data.lineItems.slice(0, 50)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      review.add('Line items');
      continue;
    }
    const row = item as Record<string, unknown>;
    const description = textOrNull(row.description, 120);
    if (!description) { review.add('Line items'); continue; }
    const quantity = typeof row.quantity === 'number' && Number.isFinite(row.quantity) &&
      row.quantity > 0 && row.quantity <= 10000 ? row.quantity : null;
    const priceText = textOrNull(row.unitPriceMyr, 30);
    const priceSen = priceText === null ? null : parseRinggitToSen(priceText);
    if (quantity === null || priceSen === null) review.add('Line items');
    lineItems.push({ description, quantity, unitPriceMyr: priceSen === null ? null : formatSenToInputValue(priceSen) });
  }
  if (!merchant && !transactionDate && !finalTotalMyr) {
    throw new ScanError(422, 'The receipt text could not be read. Try a clearer photo or enter it manually.');
  }
  return { kind: 'receipt', merchant, transactionDate, finalTotalMyr, paymentMethod, lineItems, reviewFields: [...review].slice(0, 5) };
}

export function validateTransferDraft(raw: unknown): ReceiptDraft {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ScanError(502, 'The scanner returned invalid transfer data. Please try again.');
  }
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.reviewFields)) {
    throw new ScanError(502, 'The scanner returned invalid transfer data. Please try again.');
  }
  const review = new Set<string>();
  for (const field of data.reviewFields) {
    if (typeof field === 'string' && transferReviewFields.includes(field)) review.add(field);
  }
  review.add('Purpose');
  const recipientText = textOrNull(data.recipient, 120);
  const merchant = recipientText && !/\d{5,}|account|reference|transaction\s*id/i.test(recipientText)
    ? recipientText : null;
  if (!merchant) review.add('Recipient');
  const dateText = textOrNull(data.transactionDate, 30);
  const transactionDate = dateText && isValidCalendarDate(dateText) ? dateText : null;
  if (!transactionDate) review.add('Transaction date');
  const amountText = textOrNull(data.amountMyr, 30);
  const amountSen = amountText === null ? null : parseRinggitToSen(amountText);
  const finalTotalMyr = amountSen !== null && amountSen > 0 ? formatSenToInputValue(amountSen) : null;
  if (!finalTotalMyr) review.add('Amount');
  const methodText = textOrNull(data.paymentMethod, 30);
  const paymentMethod = methodText?.toLowerCase() === 'duitnow' ? 'DuitNow' : null;
  if (!paymentMethod) review.add('Payment method');
  if (!merchant && !transactionDate && !finalTotalMyr) {
    throw new ScanError(422, 'The transfer slip could not be read. Try a clearer image or enter it manually.');
  }
  return {
    kind: 'transfer', merchant, transactionDate, finalTotalMyr,
    paymentMethod, lineItems: [], reviewFields: [...review].slice(0, 5),
  };
}

export async function scanReceipt(bytes: Buffer, mimeType: string, kind: ScanKind = 'receipt'): Promise<{ draft: ReceiptDraft; model: string }> {
  validateReceiptImage(bytes, mimeType);
  let images: Buffer[];
  try {
    images = mimeType === 'application/pdf' ? await renderPdfPages(bytes) : [bytes];
  } catch (error) {
    if (error instanceof PdfReadError) throw new ScanError(422, error.message);
    throw error;
  }
  const model = process.env.OLLAMA_VISION_MODEL?.trim() || 'qwen2.5vl:3b';
  const baseUrl = process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434';
  const timeoutMs = Number(process.env.OLLAMA_SCAN_TIMEOUT_MS) || 120000;
  let response: globalThis.Response;
  try {
    response = await fetch(new URL('/api/chat', baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: kind === 'transfer' ? transferPrompt : receiptPrompt, images: images.map((image) => image.toString('base64')) }],
        format: kind === 'transfer' ? transferSchema : receiptSchema,
        stream: false,
        options: { temperature: 0, num_predict: 4096 },
      }),
      signal: AbortSignal.timeout(Math.max(1000, Math.min(timeoutMs, 300000))),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new ScanError(504, 'Scanning timed out. Try again with a smaller file or a faster model.');
    }
    throw new ScanError(503, 'Ollama is unavailable. Start Ollama and check OLLAMA_BASE_URL.');
  }
  if (!response.ok) {
    throw new ScanError(503, `The Ollama model ${model} is unavailable or could not read the image. Check that it is installed and supports vision.`);
  }
  let output: unknown;
  try {
    const envelope = await response.json() as { message?: { content?: unknown } };
    output = JSON.parse(String(envelope.message?.content ?? ''));
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new ScanError(504, 'Scanning timed out. Try again with a smaller file or a faster model.');
    }
    throw new ScanError(502, 'The scanner returned unreadable data. Try a clearer photo or enter it manually.');
  }
  return { draft: kind === 'transfer' ? validateTransferDraft(output) : validateModelDraft(output), model };
}

export async function receiptScanHandler(req: Request, res: Response): Promise<void> {
  try {
    const bytes = req.body;
    if (!Buffer.isBuffer(bytes)) throw new ScanError(415, 'Choose a JPEG, PNG, or PDF file.');
    const kind = req.query.kind === undefined ? 'receipt' : req.query.kind;
    if (kind !== 'receipt' && kind !== 'transfer') throw new ScanError(400, 'Choose receipt or transfer slip scanning.');
    const result = await scanReceipt(bytes, req.headers['content-type']?.split(';')[0] ?? '', kind);
    res.json(result);
  } catch (error) {
    const scanError = error instanceof ScanError ? error : new ScanError(500, 'Receipt scanning failed. Please try again.');
    res.status(scanError.status).json({ error: scanError.message });
  }
}
