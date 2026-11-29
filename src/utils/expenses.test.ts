import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterExpensesByPeriod,
  estimatePersonalShareSen,
  sortExpensesNewestFirst,
  summarizeExpenses,
  validateExpenseForm,
} from './expenses';
import type { ExpenseRecord } from '../types/expense';

const unsplitFields = {
  sourceKind: 'manual',
  isSplit: false,
  splitCount: '',
  personalAmountRm: '',
  shareMode: 'estimate',
  shareConfirmed: false,
  shareNeedsReview: false,
} as const;

test('validateExpenseForm validates an RM 8.50 Food entry and defaults unspecified payment method to Unknown', () => {
  const result = validateExpenseForm({
    ...unsplitFields,
    merchant: 'Mamak Corner',
    transactionDate: '2026-11-29',
    description: 'Nasi lemak & teh tarik',
    category: 'Food',
    paymentMethod: '',
    totalPaidRm: '8.50',
    lineItems: [],
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.totalPaidSen, 850);
    assert.equal(result.data.personalAmountSen, 850);
    assert.equal(result.data.isSplit, false);
    assert.equal(result.data.paymentMethod, 'Unknown');
    assert.equal(result.data.category, 'Food');
    assert.equal(result.data.transactionDate, '2026-11-29');
  }
});

test('validateExpenseForm allows description without merchant and vice versa, but rejects when both are empty', () => {
  const onlyDesc = validateExpenseForm({
    ...unsplitFields,
    merchant: '',
    transactionDate: '2026-11-29',
    description: 'RapidKL bus',
    category: 'Transport',
    paymentMethod: 'Card',
    totalPaidRm: '2.00',
    lineItems: [],
  });
  assert.equal(onlyDesc.ok, true);

  const neither = validateExpenseForm({
    ...unsplitFields,
    merchant: '   ',
    transactionDate: '2026-11-29',
    description: '  ',
    category: 'Food',
    paymentMethod: 'Cash',
    totalPaidRm: '8.50',
    lineItems: [],
  });
  assert.equal(neither.ok, false);
  if (!neither.ok) {
    assert.ok(neither.errors.merchantOrDescription);
  }
});

test('validateExpenseForm rejects non-positive total and invalid date', () => {
  const bad = validateExpenseForm({
    ...unsplitFields,
    merchant: 'Kantin',
    transactionDate: '2026-02-30',
    description: '',
    category: 'Food',
    paymentMethod: 'DuitNow',
    totalPaidRm: '0',
    lineItems: [],
  });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.ok(bad.errors.transactionDate);
    assert.ok(bad.errors.totalPaidRm);
  }
});

test('validateExpenseForm parses optional line items and ignores blank rows', () => {
  const result = validateExpenseForm({
    ...unsplitFields,
    merchant: 'KK Mart',
    transactionDate: '2026-11-29',
    description: 'Snacks & drink',
    category: 'Food',
    paymentMethod: 'DuitNow',
    totalPaidRm: '8.50',
    lineItems: [
      { description: 'Milo Tin', quantity: '2', unitPriceRm: '2.50' },
      { description: '', quantity: '', unitPriceRm: '' },
    ],
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.lineItems.length, 1);
    assert.deepEqual(result.data.lineItems[0], {
      description: 'Milo Tin',
      quantity: 2,
      unitPriceSen: 250,
    });
  }
});

test('split receipt estimates RM 12.00 from RM 48.00 and counts only the confirmed share', () => {
  const estimate = estimatePersonalShareSen('48.00', '4');
  assert.equal(estimate, 1200);
  const form = {
    ...unsplitFields,
    merchant: 'Group lunch',
    transactionDate: '2026-11-29',
    description: '',
    category: 'Food' as const,
    paymentMethod: 'DuitNow' as const,
    totalPaidRm: '48.00',
    lineItems: [],
    isSplit: true,
    splitCount: '4',
    personalAmountRm: '12.00',
    shareConfirmed: true,
  };
  const result = validateExpenseForm(form);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.totalPaidSen, 4800);
  assert.equal(result.data.personalAmountSen, 1200);
  assert.equal(result.data.splitCount, 4);
  const record: ExpenseRecord = {
    ...result.data, id: 'split', uid: 'u1', createdAtMs: 1, updatedAtMs: 1,
  };
  const weekly = summarizeExpenses(filterExpensesByPeriod([record], 'week', '2026-11-29'));
  assert.equal(weekly.totalPersonalSen, 1200);
  assert.equal(weekly.byCategory.find((item) => item.category === 'Food')?.totalSen, 1200);

  const overridden = validateExpenseForm({ ...form, personalAmountRm: '15.00', shareMode: 'manual' });
  assert.equal(overridden.ok, true);
  if (overridden.ok) {
    const manualRecord: ExpenseRecord = { ...record, ...overridden.data };
    assert.equal(summarizeExpenses([manualRecord]).totalPersonalSen, 1500);
    assert.equal(overridden.data.personalAmountSen, 1500);
  }

  const unsplit = validateExpenseForm({ ...form, isSplit: false, shareConfirmed: false });
  assert.equal(unsplit.ok, true);
  if (unsplit.ok) {
    assert.equal(unsplit.data.personalAmountSen, 4800);
    assert.equal(unsplit.data.splitCount, undefined);
  }
});

test('split receipt rejects invalid count, share, and unconfirmed review', () => {
  const base = {
    ...unsplitFields,
    merchant: 'Group lunch', transactionDate: '2026-11-29', description: '',
    category: 'Food' as const, paymentMethod: 'Cash' as const,
    totalPaidRm: '48.00', lineItems: [], isSplit: true,
    splitCount: '4', personalAmountRm: '12.00', shareConfirmed: true,
  };
  for (const splitCount of ['', '1', '2.5', '-2', 'abc']) {
    const result = validateExpenseForm({ ...base, splitCount });
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.errors.splitCount);
  }
  for (const personalAmountRm of ['', '0', '48.01', 'abc', '12.001']) {
    const result = validateExpenseForm({ ...base, personalAmountRm });
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.errors.personalAmountRm);
  }
  const staleOverride = validateExpenseForm({ ...base, personalAmountRm: '15.00', shareMode: 'manual', shareConfirmed: false, shareNeedsReview: true });
  assert.equal(staleOverride.ok, false);
  if (!staleOverride.ok) assert.ok(staleOverride.errors.shareConfirmed);
  assert.equal(estimatePersonalShareSen('0.01', '4'), 0);
  assert.equal(estimatePersonalShareSen('10.00', '3'), 333);
});

test('transfer expense requires purpose and saves RM 12.00 as the personal amount', () => {
  const base = {
    ...unsplitFields,
    sourceKind: 'transfer' as const,
    merchant: 'Aina Example', transactionDate: '2026-11-29', description: '',
    category: 'Food' as const, paymentMethod: 'DuitNow' as const,
    totalPaidRm: '12.00', lineItems: [],
  };
  const missingPurpose = validateExpenseForm(base);
  assert.equal(missingPurpose.ok, false);
  if (!missingPurpose.ok) assert.ok(missingPurpose.errors.description);
  const confirmed = validateExpenseForm({ ...base, description: 'Dinner split with friends' });
  assert.equal(confirmed.ok, true);
  if (confirmed.ok) {
    assert.equal(confirmed.data.totalPaidSen, 1200);
    assert.equal(confirmed.data.personalAmountSen, 1200);
    assert.equal(confirmed.data.category, 'Food');
    assert.equal(confirmed.data.paymentMethod, 'DuitNow');
    assert.deepEqual(confirmed.data.lineItems, []);
  }
  const identifier = validateExpenseForm({ ...base, description: 'Dinner ref ABC123456' });
  assert.equal(identifier.ok, false);
  if (!identifier.ok) assert.ok(identifier.errors.description);
});

test('summarizeExpenses sums personalAmountSen and calculates category breakdown', () => {
  const sample: ExpenseRecord[] = [
    {
      id: '1',
      uid: 'u1',
      merchant: 'Cafe',
      description: 'Lunch',
      transactionDate: '2026-11-29',
      category: 'Food',
      paymentMethod: 'DuitNow',
      totalPaidSen: 850,
      personalAmountSen: 850,
      isSplit: false,
      lineItems: [],
      createdAtMs: 100,
      updatedAtMs: 100,
    },
    {
      id: '2',
      uid: 'u1',
      merchant: 'Group Dinner',
      description: 'Shared steamboat',
      transactionDate: '2026-11-24',
      category: 'Food',
      paymentMethod: 'DuitNow',
      totalPaidSen: 6000,
      personalAmountSen: 1500,
      isSplit: true,
      lineItems: [],
      createdAtMs: 90,
      updatedAtMs: 90,
    },
    {
      id: '3',
      uid: 'u1',
      merchant: 'Grab',
      description: 'To campus',
      transactionDate: '2026-11-05',
      category: 'Transport',
      paymentMethod: 'Card',
      totalPaidSen: 1200,
      personalAmountSen: 1200,
      isSplit: false,
      lineItems: [],
      createdAtMs: 80,
      updatedAtMs: 80,
    },
  ];

  const todayList = filterExpensesByPeriod(sample, 'today', '2026-11-29');
  assert.equal(todayList.length, 1);
  assert.equal(summarizeExpenses(todayList).totalPersonalSen, 850);

  const weekList = filterExpensesByPeriod(sample, 'week', '2026-11-29');
  assert.equal(weekList.length, 2);
  assert.equal(summarizeExpenses(weekList).totalPersonalSen, 2350);

  const monthList = filterExpensesByPeriod(sample, 'month', '2026-11-29');
  assert.equal(monthList.length, 3);
  const summary = summarizeExpenses(monthList);
  assert.equal(summary.totalPersonalSen, 3550); // 850 + 1500 + 1200 (sums personalAmountSen!)
  assert.equal(summary.byCategory[0].category, 'Food');
  assert.equal(summary.byCategory[0].totalSen, 2350);

  const sorted = sortExpensesNewestFirst(sample);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['1', '2', '3']
  );
});
