// All money is handled internally as integer paise (1 ₹ = 100 paise) so that
// additions and subtractions are exact. Convert only at the edges (input,
// display, database).

export const MAX_PAISE = 99_999_999_999_999; // numeric(14,2) upper bound

/** Parse user input ("1,234.5", "₹ 20", 20) into integer paise, or null if invalid. */
export function toPaise(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Math.round(value * 100);
  }
  const s = String(value).replace(/[₹,\s]/g, '');
  if (!/^-?\d+(\.\d{0,2})?$/.test(s) && !/^-?\.\d{1,2}$/.test(s)) return null;
  const neg = s.startsWith('-');
  const [whole, frac = ''] = s.replace('-', '').split('.');
  const paise = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
  return neg ? -paise : paise;
}

/** Integer paise -> rupees number (for charts / DB). */
export function fromPaise(paise) {
  return Math.round(paise) / 100;
}

/** Integer paise -> fixed 2-decimal string ("1234.50") for the database. */
export function paiseToDecimalString(paise) {
  const neg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const inrShort = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(paise, { short = false } = {}) {
  const v = fromPaise(paise || 0);
  return short ? inrShort.format(v) : inr.format(v);
}

/** Compact axis labels: ₹1.2L, ₹45K */
export function formatCompact(rupees) {
  const a = Math.abs(rupees);
  const sign = rupees < 0 ? '-' : '';
  if (a >= 1e7) return `${sign}₹${+(a / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `${sign}₹${+(a / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `${sign}₹${+(a / 1e3).toFixed(1)}K`;
  return `${sign}₹${Math.round(a)}`;
}
