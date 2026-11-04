import Decimal from "decimal.js";
import mongoose from "mongoose";

/**
 * Money is stored as Decimal128 and manipulated with decimal.js; it never passes through
 * binary floating point. API payloads carry amounts as decimal strings (e.g. "125000.00").
 */
Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

export { Decimal };

export type DecimalInput = Decimal | string | number | mongoose.Types.Decimal128 | null | undefined;

export function dec(value: DecimalInput): Decimal {
  if (value === null || value === undefined) return new Decimal(0);
  if (value instanceof Decimal) return value;
  if (value instanceof mongoose.Types.Decimal128) return new Decimal(value.toString());
  return new Decimal(value);
}

export function toDecimal128(value: DecimalInput): mongoose.Types.Decimal128 {
  return mongoose.Types.Decimal128.fromString(dec(value).toFixed());
}

/** Format for API output with fixed minor units. */
export function moneyString(value: DecimalInput, scale = 2): string {
  return dec(value).toFixed(scale);
}

/** Like moneyString but preserves null/undefined. */
export function moneyOrNull(value: DecimalInput, scale = 2): string | null {
  return value === null || value === undefined ? null : moneyString(value, scale);
}

/** Hours are not money but are rounded to 2 dp to avoid float drift in sums. */
export function roundHours(h: number): number {
  return Math.round(h * 100) / 100;
}

export function percent(numerator: DecimalInput, denominator: DecimalInput): number | null {
  const d = dec(denominator);
  if (d.isZero()) return null;
  return dec(numerator).div(d).mul(100).toDecimalPlaces(1).toNumber();
}
