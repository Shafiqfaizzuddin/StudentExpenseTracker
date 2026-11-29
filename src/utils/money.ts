export const MAX_AMOUNT_SEN = 100_000_000; // RM 1,000,000.00 upper bound matching Firestore rules

/**
 * Parses a Malaysian Ringgit string (e.g. "8.50", "8.5", "100", "1,250.00")
 * into exact integer sen without floating-point rounding drift.
 * Returns null if the string is empty, negative, non-numeric, or has >2 decimal places.
 */
export function parseRinggitToSen(raw: string): number | null {
  const cleaned = raw.trim().replace(/^RM\s*/i, '').replace(/,/g, '');
  if (!cleaned) {
    return null;
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    return null;
  }

  const ringgitPart = Number.parseInt(match[1], 10);
  const senPart = match[2] ? Number.parseInt(match[2].padEnd(2, '0'), 10) : 0;

  if (!Number.isSafeInteger(ringgitPart) || !Number.isSafeInteger(senPart)) {
    return null;
  }

  const totalSen = ringgitPart * 100 + senPart;
  if (!Number.isSafeInteger(totalSen) || totalSen > MAX_AMOUNT_SEN) {
    return null;
  }

  return totalSen;
}

/**
 * Formats integer sen into MYR display format, e.g. 850 -> "RM 8.50".
 */
export function formatSenToMYR(sen: number): string {
  const safeSen = Number.isFinite(sen) ? Math.round(sen) : 0;
  const isNegative = safeSen < 0;
  const absSen = Math.abs(safeSen);
  const ringgit = Math.floor(absSen / 100);
  const remainderSen = absSen % 100;

  const ringgitFormatted = ringgit.toLocaleString('en-MY');
  const senFormatted = String(remainderSen).padStart(2, '0');
  return `${isNegative ? '-' : ''}RM ${ringgitFormatted}.${senFormatted}`;
}

/**
 * Formats integer sen into plain numeric input string, e.g. 850 -> "8.50".
 */
export function formatSenToInputValue(sen: number): string {
  const safeSen = Number.isFinite(sen) ? Math.max(0, Math.round(sen)) : 0;
  const ringgit = Math.floor(safeSen / 100);
  const remainderSen = safeSen % 100;
  return `${ringgit}.${String(remainderSen).padStart(2, '0')}`;
}
