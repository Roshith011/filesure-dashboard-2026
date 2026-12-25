/**
 * Indian monetary unit conversion and display utilities.
 * Browser- and Node.js-compatible (zero dependencies).
 */

export const UNIT_TO_INR_MULTIPLIER = Object.freeze({
  rupees: 1,
  lakhs: 100_000,
  crores: 10_000_000,
});

export const DISPLAY_UNIT = 'lakhs';
export const INR_PER_LAKH = 100_000;
export const INR_PER_CRORE = 10_000_000;

/**
 * Multiplies a finite number by a power-of-10 factor using decimal string shifting
 * to avoid IEEE 754 floating-point drift (e.g., 19.99 * 100000 -> 1999000).
 */
function scaleByPowerOfTen(value, zeros) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  if (value === 0) {
    return 0;
  }

  const isNegative = value < 0;
  const absStr = Math.abs(value).toString().toLowerCase();

  let digits;
  let exponent;
  if (absStr.includes('e')) {
    const [mantissa, expPart] = absStr.split('e');
    const [intPart, fracPart = ''] = mantissa.split('.');
    digits = intPart + fracPart;
    exponent = Number(expPart) - fracPart.length + zeros;
  } else {
    const [intPart, fracPart = ''] = absStr.split('.');
    digits = intPart + fracPart;
    exponent = -fracPart.length + zeros;
  }

  if (exponent >= 0) {
    const scaled = Number(digits + '0'.repeat(exponent));
    return isNegative ? -scaled : scaled;
  }

  // Fallback for sub-rupee fractional values (e.g., 0.000001 rupees)
  const factor = 10 ** zeros;
  return Number((value * factor).toFixed(6));
}

const UNIT_ZEROS = Object.freeze({
  rupees: 0,
  lakhs: 5,
  crores: 7,
});

/**
 * Converts a monetary amount from its stated Indian unit ("rupees", "lakhs", "crores")
 * into exact INR.
 *
 * Returns { inr, unitNormalized, isValid, error }.
 */
export function convertToInr(value, unit) {
  if (value === null || value === undefined) {
    return { inr: null, unitNormalized: null, isValid: false, error: 'Missing numeric value.' };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { inr: null, unitNormalized: null, isValid: false, error: `Invalid numeric value: ${String(value)}` };
  }
  if (typeof unit !== 'string' || unit.trim() === '') {
    return { inr: null, unitNormalized: null, isValid: false, error: 'Missing monetary unit.' };
  }

  const normalizedUnit = unit.trim().toLowerCase();
  if (!(normalizedUnit in UNIT_ZEROS)) {
    return {
      inr: null,
      unitNormalized: normalizedUnit,
      isValid: false,
      error: `Unsupported monetary unit: "${unit}". Expected rupees, lakhs, or crores.`,
    };
  }

  return {
    inr: scaleByPowerOfTen(value, UNIT_ZEROS[normalizedUnit]),
    unitNormalized: normalizedUnit,
    isValid: true,
    error: null,
  };
}

/**
 * Converts an INR amount to ₹ Lakhs (rounded to `decimals` places, default 2).
 */
export function inrToLakhs(inr, decimals = 2) {
  if (typeof inr !== 'number' || !Number.isFinite(inr)) {
    return null;
  }
  return Number((inr / INR_PER_LAKH).toFixed(decimals));
}

/**
 * Converts an INR amount to ₹ Crores (rounded to `decimals` places, default 4).
 */
export function inrToCrores(inr, decimals = 4) {
  if (typeof inr !== 'number' || !Number.isFinite(inr)) {
    return null;
  }
  return Number((inr / INR_PER_CRORE).toFixed(decimals));
}

/**
 * Formats an amount in ₹ Lakhs using Indian digit grouping (e.g., "₹1,124.60 L" or "-₹22.60 L").
 */
export function formatLakhs(lakhs, decimals = 2) {
  if (typeof lakhs !== 'number' || !Number.isFinite(lakhs)) {
    return 'N/A';
  }
  const sign = lakhs < 0 ? '-' : '';
  const absFormatted = Math.abs(lakhs).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}₹${absFormatted} L`;
}
