import type { DateFilterPeriod } from '../types/expense';

export const MALAYSIA_TIMEZONE = 'Asia/Kuala_Lumpur';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Kuala_Lumpur.
 */
export function getMalaysiaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MALAYSIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error('Failed to format Malaysia calendar date');
  }

  return `${year}-${month}-${day}`;
}

/**
 * Validates that dateStr is a real YYYY-MM-DD calendar date.
 */
export function isValidCalendarDate(dateStr: string): boolean {
  const match = DATE_PATTERN.exec(dateStr.trim());
  if (!match) {
    return false;
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function parseUtcCalendarDate(dateStr: string): Date {
  const match = DATE_PATTERN.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: ${dateStr}`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcCalendarDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes inclusive [startDate, endDate] YYYY-MM-DD range in Asia/Kuala_Lumpur.
 * Weeks start on Monday and end on Sunday.
 */
export function getMalaysiaPeriodRange(
  period: DateFilterPeriod,
  referenceDateStr: string = getMalaysiaToday()
): { startDate: string; endDate: string; label: string } {
  const ref = parseUtcCalendarDate(referenceDateStr);

  if (period === 'today') {
    return {
      startDate: referenceDateStr,
      endDate: referenceDateStr,
      label: formatDisplayDate(referenceDateStr),
    };
  }

  if (period === 'week') {
    // getUTCDay(): 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    const dayOfWeek = ref.getUTCDay();
    const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

    const monday = new Date(ref);
    monday.setUTCDate(ref.getUTCDate() - daysSinceMonday);

    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    const startDate = formatUtcCalendarDate(monday);
    const endDate = formatUtcCalendarDate(sunday);
    return {
      startDate,
      endDate,
      label: `${formatShortDisplayDate(startDate)} – ${formatDisplayDate(endDate)}`,
    };
  }

  // 'month'
  const year = ref.getUTCFullYear();
  const monthIndex = ref.getUTCMonth();
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));

  const startDate = formatUtcCalendarDate(firstDay);
  const endDate = formatUtcCalendarDate(lastDay);
  const monthLabel = new Intl.DateTimeFormat('en-MY', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(firstDay);

  return {
    startDate,
    endDate,
    label: monthLabel,
  };
}

export function isDateInPeriod(
  transactionDate: string,
  period: DateFilterPeriod,
  referenceDateStr: string = getMalaysiaToday()
): boolean {
  if (!isValidCalendarDate(transactionDate)) {
    return false;
  }
  const { startDate, endDate } = getMalaysiaPeriodRange(period, referenceDateStr);
  return transactionDate >= startDate && transactionDate <= endDate;
}

export function formatDisplayDate(dateStr: string): string {
  if (!isValidCalendarDate(dateStr)) {
    return dateStr;
  }
  const date = parseUtcCalendarDate(dateStr);
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatShortDisplayDate(dateStr: string): string {
  if (!isValidCalendarDate(dateStr)) {
    return dateStr;
  }
  const date = parseUtcCalendarDate(dateStr);
  return new Intl.DateTimeFormat('en-MY', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(date);
}
