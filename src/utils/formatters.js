import { formatLakhs, inrToCrores, inrToLakhs } from '../data/unitUtils.js';

/**
 * UI display formatting wrappers built directly on src/data/unitUtils.js.
 * No business logic or conversion formulas are duplicated here.
 */

export function formatMoney(inr, unit = 'lakhs') {
  if (typeof inr !== 'number' || !Number.isFinite(inr)) {
    return 'Not filed';
  }
  if (unit === 'crores') {
    const cr = inrToCrores(inr, 2);
    const sign = cr < 0 ? '-' : '';
    return `${sign}₹${Math.abs(cr).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} Cr`;
  }
  if (unit === 'rupees') {
    const sign = inr < 0 ? '-' : '';
    return `${sign}₹${Math.abs(inr).toLocaleString('en-IN', {
      maximumFractionDigits: 0,
    })}`;
  }
  return formatLakhs(inrToLakhs(inr, 2), 2);
}

export function toDisplayNumber(inr, unit = 'lakhs') {
  if (typeof inr !== 'number' || !Number.isFinite(inr)) {
    return null;
  }
  if (unit === 'crores') return inrToCrores(inr, 4);
  if (unit === 'rupees') return inr;
  return inrToLakhs(inr, 2);
}

export function unitLabel(unit = 'lakhs') {
  if (unit === 'crores') return '₹ Crores';
  if (unit === 'rupees') return '₹ INR';
  return '₹ Lakhs';
}

export function unitShortSuffix(unit = 'lakhs') {
  if (unit === 'crores') return 'Cr';
  if (unit === 'rupees') return 'INR';
  return 'L';
}

export function formatDisplayDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return 'Unknown date';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatSignedPct(pct) {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return null;
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function profitTrendText(label) {
  switch (label) {
    case 'turned_profitable':
      return 'Turned profitable';
    case 'turned_loss':
      return 'Swung to loss';
    case 'loss_narrowed':
      return 'Loss narrowed';
    case 'loss_widened':
      return 'Loss widened';
    case 'profit_increased':
      return 'Profit grew';
    case 'profit_decreased':
      return 'Profit declined';
    case 'flat':
      return 'Flat';
    default:
      return 'N/A';
  }
}
