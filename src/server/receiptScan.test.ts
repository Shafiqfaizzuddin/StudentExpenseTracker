import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from '@napi-rs/canvas';
import { MAX_RECEIPT_BYTES, ScanError, scanReceipt, validateModelDraft, validateReceiptImage, validateTransferDraft } from './receiptScan';
import { renderPdfPages } from './pdfPages';

function samplePdf(pageCount = 1): Buffer {
  const pdf = new PDFDocument();
  for (let page = 0; page < pageCount; page += 1) {
    const context = pdf.beginPage(300, 500);
    context.fillStyle = '#000000';
    context.font = '18px Arial';
    context.fillText('Campus Shop', 30, 45);
    context.fillText('Final total RM 48.00', 30, 90);
    pdf.endPage();
  }
  return pdf.close();
}

test('renders PDF receipt pages for the vision model', async () => {
  const images = await renderPdfPages(samplePdf(2));
  assert.equal(images.length, 2);
  assert.equal(images[0].subarray(1, 4).toString('ascii'), 'PNG');
  const originalFetch = globalThis.fetch;
  let sentImageCount = 0;
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(String(options?.body)) as { messages: Array<{ images: string[] }> };
    sentImageCount = request.messages[0].images.length;
    return Response.json({ message: { content: JSON.stringify({
      merchant: 'Campus Shop', transactionDate: '2026-11-29', finalTotalMyr: '48.00',
      paymentMethod: null, lineItems: [], reviewFields: [],
    }) } });
  };
  try {
    const result = await scanReceipt(samplePdf(2), 'application/pdf');
    assert.equal(sentImageCount, 2);
    assert.equal(result.draft.finalTotalMyr, '48.00');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects damaged and overlong PDF receipts', async () => {
  assert.throws(() => validateReceiptImage(Buffer.from('not a PDF'), 'application/pdf'),
    (error: unknown) => error instanceof ScanError && error.status === 422);
  await assert.rejects(scanReceipt(Buffer.from('%PDF-broken'), 'application/pdf'),
    (error: unknown) => error instanceof ScanError && error.status === 422);
  await assert.rejects(scanReceipt(samplePdf(5), 'application/pdf'),
    (error: unknown) => error instanceof ScanError && error.status === 422 && /1 to 4 pages/.test(error.message));
});

test('validates extracted final total separately from item prices', () => {
  const draft = validateModelDraft({
    merchant: 'Campus Cafe', transactionDate: '2026-11-29', finalTotalMyr: '48.00',
    paymentMethod: 'CARD',
    lineItems: [
      { description: 'Lunch Set', quantity: 2, unitPriceMyr: '20.00' },
      { description: 'Iced Tea', quantity: 1, unitPriceMyr: '10.00' },
    ],
    reviewFields: [],
  });
  assert.equal(draft.finalTotalMyr, '48.00');
  assert.equal(draft.paymentMethod, 'Card');
  assert.equal(draft.lineItems.length, 2);
  assert.equal(draft.lineItems[0].unitPriceMyr, '20.00');
  assert.deepEqual(draft.reviewFields, []);
});

test('leaves ambiguous date and total blank for review', () => {
  const draft = validateModelDraft({
    merchant: 'Campus Cafe', transactionDate: '29/11/26', finalTotalMyr: 'maybe 48',
    paymentMethod: null, lineItems: [], reviewFields: [],
  });
  assert.equal(draft.transactionDate, null);
  assert.equal(draft.finalTotalMyr, null);
  assert.ok(draft.reviewFields.includes('Transaction date'));
  assert.ok(draft.reviewFields.includes('Final amount'));
});

test('rejects unreadable extraction even if model invents a line item', () => {
  assert.throws(() => validateModelDraft({
    merchant: null, transactionDate: null, finalTotalMyr: null,
    paymentMethod: null,
    lineItems: [{ description: 'Unreadable item description', quantity: null, unitPriceMyr: null }],
    reviewFields: ['Merchant', 'Final amount'],
  }), (error: unknown) => error instanceof ScanError && error.status === 422);
});

test('transfer extraction keeps the recipient and amount without account or reference details', () => {
  const draft = validateTransferDraft({
    recipient: 'Aina Example', transactionDate: '2026-11-29', amountMyr: '12.00',
    paymentMethod: 'DUITNOW', accountNumber: '****1234', transferReference: 'REDACTED',
    reviewFields: [],
  });
  assert.equal(draft.kind, 'transfer');
  assert.equal(draft.merchant, 'Aina Example');
  assert.equal(draft.finalTotalMyr, '12.00');
  assert.equal(draft.paymentMethod, 'DuitNow');
  assert.deepEqual(draft.lineItems, []);
  assert.ok(draft.reviewFields.includes('Purpose'));
  assert.equal(JSON.stringify(draft).includes('1234'), false);
  assert.equal(JSON.stringify(draft).includes('REDACTED'), false);
});

test('transfer extraction drops recipient strings containing account identifiers', () => {
  const draft = validateTransferDraft({
    recipient: 'Aina Example account 12345678', transactionDate: '2026-11-29',
    amountMyr: '12.00', paymentMethod: null, reviewFields: [],
  });
  assert.equal(draft.merchant, null);
  assert.ok(draft.reviewFields.includes('Recipient'));
});

test('rejects unsupported or unreadable image bytes before model call', () => {
  assert.throws(() => validateReceiptImage(Buffer.from('hello'), 'text/plain'),
    (error: unknown) => error instanceof ScanError && error.status === 415);
  assert.throws(() => validateReceiptImage(Buffer.from('not a png'), 'image/png'),
    (error: unknown) => error instanceof ScanError && error.status === 422);
  assert.throws(() => validateReceiptImage(Buffer.alloc(MAX_RECEIPT_BYTES + 1), 'image/png'),
    (error: unknown) => error instanceof ScanError && error.status === 413);
});

test('returns a clear timeout error when Ollama does not respond', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6rS8AAAAASUVORK5CYII=', 'base64');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new DOMException('timed out', 'TimeoutError'); };
  try {
    await assert.rejects(scanReceipt(png, 'image/png'),
      (error: unknown) => error instanceof ScanError && error.status === 504 && /timed out/.test(error.message));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns a timeout error if Ollama stalls while returning the result', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6rS8AAAAASUVORK5CYII=', 'base64');
  const originalFetch = globalThis.fetch;
  const stalledResponse = new Response('{}');
  stalledResponse.json = async () => { throw new DOMException('timed out', 'AbortError'); };
  globalThis.fetch = async () => stalledResponse;
  try {
    await assert.rejects(scanReceipt(png, 'image/png'),
      (error: unknown) => error instanceof ScanError && error.status === 504);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns a clear unavailable-model error without exposing receipt bytes', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6rS8AAAAASUVORK5CYII=', 'base64');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('connection refused'); };
  try {
    await assert.rejects(scanReceipt(png, 'image/png'),
      (error: unknown) => error instanceof ScanError && error.status === 503 && /Ollama is unavailable/.test(error.message));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
