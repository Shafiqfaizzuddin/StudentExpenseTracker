import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getMalaysiaPeriodRange,
  getMalaysiaToday,
  isDateInPeriod,
  isValidCalendarDate,
} from './dates';

test('getMalaysiaToday converts UTC timestamp into Asia/Kuala_Lumpur calendar date', () => {
  // 2026-11-28T17:30:00Z is 2026-11-29T01:30:00+08:00 in Kuala Lumpur
  const utcEvening = new Date('2026-11-28T17:30:00Z');
  assert.equal(getMalaysiaToday(utcEvening), '2026-11-29');

  // 2026-11-28T15:59:59Z is 2026-11-28T23:59:59+08:00 in Kuala Lumpur
  const beforeMidnightMYT = new Date('2026-11-28T15:59:59Z');
  assert.equal(getMalaysiaToday(beforeMidnightMYT), '2026-11-28');
});

test('isValidCalendarDate rejects malformed and impossible calendar dates', () => {
  assert.equal(isValidCalendarDate('2026-11-29'), true);
  assert.equal(isValidCalendarDate('2024-02-29'), true); // leap year
  assert.equal(isValidCalendarDate('2025-02-29'), false); // non-leap year
  assert.equal(isValidCalendarDate('2026-02-30'), false);
  assert.equal(isValidCalendarDate('2026-13-01'), false);
  assert.equal(isValidCalendarDate('29-11-2026'), false);
});

test('getMalaysiaPeriodRange uses Monday as the first day of the week', () => {
  // 2026-11-29 is Sunday -> week is Mon 2026-11-23 .. Sun 2026-11-29
  const sundayRange = getMalaysiaPeriodRange('week', '2026-11-29');
  assert.equal(sundayRange.startDate, '2026-11-23');
  assert.equal(sundayRange.endDate, '2026-11-29');

  // 2026-11-30 is Monday -> new week Mon 2026-11-30 .. Sun 2026-12-06
  const mondayRange = getMalaysiaPeriodRange('week', '2026-11-30');
  assert.equal(mondayRange.startDate, '2026-11-30');
  assert.equal(mondayRange.endDate, '2026-12-06');
});

test('isDateInPeriod filters Today, This Week, and This Month accurately', () => {
  const refToday = '2026-11-29'; // Sunday

  assert.equal(isDateInPeriod('2026-11-29', 'today', refToday), true);
  assert.equal(isDateInPeriod('2026-11-28', 'today', refToday), false);

  assert.equal(isDateInPeriod('2026-11-23', 'week', refToday), true); // Monday of same week
  assert.equal(isDateInPeriod('2026-11-22', 'week', refToday), false); // Previous Sunday

  assert.equal(isDateInPeriod('2026-11-01', 'month', refToday), true);
  assert.equal(isDateInPeriod('2026-11-30', 'month', refToday), true);
  assert.equal(isDateInPeriod('2026-10-31', 'month', refToday), false);
});
