import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSenToInputValue,
  formatSenToMYR,
  parseRinggitToSen,
} from './money';

test('parseRinggitToSen converts RM strings to exact integer sen without float drift', () => {
  assert.equal(parseRinggitToSen('8.50'), 850);
  assert.equal(parseRinggitToSen('8.5'), 850);
  assert.equal(parseRinggitToSen('8'), 800);
  assert.equal(parseRinggitToSen('0.05'), 5);
  assert.equal(parseRinggitToSen('19.99'), 1999);
  assert.equal(parseRinggitToSen('RM 1,250.75'), 125075);
});

test('parseRinggitToSen rejects invalid, negative, or >2-decimal values', () => {
  assert.equal(parseRinggitToSen(''), null);
  assert.equal(parseRinggitToSen('   '), null);
  assert.equal(parseRinggitToSen('-8.50'), null);
  assert.equal(parseRinggitToSen('8.555'), null);
  assert.equal(parseRinggitToSen('abc'), null);
  assert.equal(parseRinggitToSen('1000001'), null);
});

test('formatSenToMYR formats integer sen as RM string', () => {
  assert.equal(formatSenToMYR(850), 'RM 8.50');
  assert.equal(formatSenToMYR(0), 'RM 0.00');
  assert.equal(formatSenToMYR(123450), 'RM 1,234.50');
});

test('formatSenToInputValue formats integer sen as plain decimal string', () => {
  assert.equal(formatSenToInputValue(850), '8.50');
  assert.equal(formatSenToInputValue(5), '0.05');
});
