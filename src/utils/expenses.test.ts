import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterExpensesByPeriod,
  sortExpensesNewestFirst,
  summarizeExpenses,
  validateExpenseForm,
} from './expenses';
import type { ExpenseRecord } from '../types/expense';

test('validateExpenseForm validates an RM 8.50 Food entry and defaults unspecified payment method to Unknown', () => {
  const result = validateExpenseForm({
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
