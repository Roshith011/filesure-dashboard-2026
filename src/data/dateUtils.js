/**
 * Strict date and Indian financial-year utilities.
 * Browser- and Node.js-compatible (zero dependencies).
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_SLASH_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const FY_RE = /^(\d{4})-(\d{2})$/;

/**
 * Validates that year, month (1-12), and day form a real calendar date.
 */
function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Formats (year, month, day) to YYYY-MM-DD.
 */
function toIsoString(year, month, day) {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a filing date string strictly.
 * Supports:
 *   - YYYY-MM-DD (ISO 8601)
 *   - DD/MM/YYYY (Indian day-first slash format; flags ambiguity if day <= 12 and month <= 12 and day !== month)
 *
 * Returns { isoDate, timestampUtc, format, isNonIso, isAmbiguous, isValid, error }.
 */
export function parseFilingDate(rawDate) {
  if (typeof rawDate !== 'string' || rawDate.trim() === '') {
    return {
      raw: rawDate ?? null,
      isoDate: null,
      timestampUtc: null,
      format: 'invalid',
      isNonIso: false,
      isAmbiguous: false,
      isValid: false,
      error: 'Date is missing or not a non-empty string.',
    };
  }

  const trimmed = rawDate.trim();
  const hasWhitespacePadding = trimmed !== rawDate;

  const isoMatch = ISO_DATE_RE.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return {
        raw: rawDate,
        isoDate: null,
        timestampUtc: null,
        format: 'YYYY-MM-DD',
        isNonIso: false,
        isAmbiguous: false,
        isValid: false,
        error: `Invalid calendar date: "${rawDate}".`,
      };
    }
    return {
      raw: rawDate,
      isoDate: toIsoString(year, month, day),
      timestampUtc: Date.UTC(year, month - 1, day),
      format: 'YYYY-MM-DD',
      isNonIso: false,
      isAmbiguous: false,
      hasWhitespacePadding,
      isValid: true,
      error: null,
    };
  }

  const dmyMatch = DMY_SLASH_RE.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return {
        raw: rawDate,
        isoDate: null,
        timestampUtc: null,
        format: 'DD/MM/YYYY',
        isNonIso: true,
        isAmbiguous: false,
        isValid: false,
        error: `Invalid calendar date (expected DD/MM/YYYY): "${rawDate}".`,
      };
    }
    const isAmbiguous = day <= 12 && month <= 12 && day !== month;
    return {
      raw: rawDate,
      isoDate: toIsoString(year, month, day),
      timestampUtc: Date.UTC(year, month - 1, day),
      format: 'DD/MM/YYYY',
      isNonIso: true,
      isAmbiguous,
      hasWhitespacePadding,
      isValid: true,
      error: null,
    };
  }

  return {
    raw: rawDate,
    isoDate: null,
    timestampUtc: null,
    format: 'unknown',
    isNonIso: true,
    isAmbiguous: false,
    isValid: false,
    error: `Unsupported date format: "${rawDate}". Expected YYYY-MM-DD or DD/MM/YYYY.`,
  };
}

/**
 * Signed whole-day difference (dateB - dateA) between two valid ISO YYYY-MM-DD dates.
 * Returns null if either date is invalid.
 */
export function diffDays(isoDateA, isoDateB) {
  const a = parseFilingDate(isoDateA);
  const b = parseFilingDate(isoDateB);
  if (!a.isValid || !b.isValid) {
    return null;
  }
  const MS_PER_DAY = 86_400_000;
  return Math.round((b.timestampUtc - a.timestampUtc) / MS_PER_DAY);
}

/**
 * Parses an Indian financial year string such as "2021-22".
 * Returns { startYear, endYear, label } or null if malformed or non-consecutive.
 */
export function parseFinancialYear(fy) {
  if (typeof fy !== 'string') {
    return null;
  }
  const match = FY_RE.exec(fy.trim());
  if (!match) {
    return null;
  }
  const startYear = Number(match[1]);
  const endTwoDigits = Number(match[2]);
  const expectedEndTwoDigits = (startYear + 1) % 100;
  if (endTwoDigits !== expectedEndTwoDigits) {
    return null;
  }
  return {
    startYear,
    endYear: startYear + 1,
    label: fy.trim(),
  };
}

/**
 * Formats a start year into an Indian FY label, e.g., 2020 -> "2020-21".
 */
export function formatFinancialYear(startYear) {
  if (!Number.isInteger(startYear)) {
    throw new TypeError(`Expected integer startYear, received ${startYear}`);
  }
  const endSuffix = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endSuffix}`;
}

/**
 * Returns the ISO end date (March 31) for an Indian FY string like "2019-20" -> "2020-03-31".
 */
export function getFinancialYearEndDate(fy) {
  const parsed = parseFinancialYear(fy);
  if (!parsed) {
    return null;
  }
  return `${parsed.endYear}-03-31`;
}

/**
 * Derives the Indian FY (Apr 1 – Mar 31) that contains a given ISO date.
 * Example: "2019-02-15" -> "2018-19", "2020-12-02" -> "2020-21".
 */
export function deriveFinancialYearFromDate(isoDate) {
  const parsed = parseFilingDate(isoDate);
  if (!parsed.isValid) {
    return null;
  }
  const [year, month] = parsed.isoDate.split('-').map(Number);
  const startYear = month >= 4 ? year : year - 1;
  return formatFinancialYear(startYear);
}
