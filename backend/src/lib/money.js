'use strict';
/* Money helpers (Spec §49, CLAUDE.md): amounts travel as decimal strings ("1234.50") from
 * SQL NUMERIC and are computed as integer halalas. Never floating point. */
const { HttpError } = require('./http');

// "1234.5" | "1234.50" | 1234 -> 123450 (halalas). Rejects more than 2 decimals, exponents, negatives.
function toHalalas(v, field = 'amount') {
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v == null ? '' : v).trim();
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new HttpError(400, `${field} must be a positive amount with at most 2 decimals`, 'bad_request');
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
}
const fromHalalas = (h) => { const n = Math.trunc(Number(h)); const neg = n < 0; const a = Math.abs(n); return `${neg ? '-' : ''}${Math.trunc(a / 100)}.${String(a % 100).padStart(2, '0')}`; };
// percent rate "12.5" (NUMERIC(7,4)) -> integer in 1/10000 of a percent
function rateUnits(v) {
  const m = /^(\d{1,3})(?:\.(\d{1,4}))?$/.exec(String(v == null ? '' : v).trim());
  if (!m) throw new HttpError(400, 'rate must be a percentage with at most 4 decimals', 'bad_request');
  const u = Number(m[1]) * 10000 + Number((m[2] || '').padEnd(4, '0'));
  if (u <= 0 || u > 1000000) throw new HttpError(400, 'rate must be above 0 and at most 100', 'bad_request');
  return u;
}
// base (halalas) * rate% , rounded half-up to the halala, in BigInt (no overflow, no floats)
function percentOf(baseH, units) {
  const num = BigInt(baseH) * BigInt(units);
  const den = 1000000n; // 100 (percent) * 10000 (rate units)
  return Number((num * 2n + den) / (2n * den));
}
// proportional share, rounded down (refund share of the eligible net)
const share = (totalH, partH, wholeH) => wholeH ? Number((BigInt(totalH) * BigInt(partH)) / BigInt(wholeH)) : 0;
module.exports = { toHalalas, fromHalalas, rateUnits, percentOf, share };
