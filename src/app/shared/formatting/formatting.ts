import { Pipe, PipeTransform } from '@angular/core';

/** Shown in place of a value whose formula has a zero denominator or no data yet. */
export const UNAVAILABLE = '—';

/** Tone of an imbalance value; each maps to a `.value-*` class in `base.css`. */
export type ImbalanceTone = 'positive' | 'negative' | 'zero' | 'unavailable';

// A fixed locale, so the output does not depend on the browser's language.
const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

const MINUS = '−';

/** Imbalance rounded to whole hundredths, the precision it is displayed with. */
function hundredths(value: number): number {
  return Math.round(Math.abs(value) * 100) * Math.sign(value);
}

/** Formats a price in cents as `$1,284.55`; `null` becomes `—`. Rounds for display only. */
export function formatPrice(cents: number | null): string {
  return cents === null ? UNAVAILABLE : dollars.format(cents / 100);
}

/** Formats a volume as a grouped integer: `10,206`. */
export function formatVolume(volume: number): string {
  return grouped.format(volume);
}

/** Formats an imbalance as `+0.20`, `−0.63` or `0.00`; `null` becomes `—`. */
export function formatImbalance(value: number | null): string {
  if (value === null) return UNAVAILABLE;
  const rounded = hundredths(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? MINUS : '';
  return sign + (Math.abs(rounded) / 100).toFixed(2);
}

/** Template form of {@link formatPrice}. */
@Pipe({ name: 'price' })
export class PricePipe implements PipeTransform {
  transform(cents: number | null): string {
    return formatPrice(cents);
  }
}

/** Template form of {@link formatVolume}. */
@Pipe({ name: 'volume' })
export class VolumePipe implements PipeTransform {
  transform(volume: number): string {
    return formatVolume(volume);
  }
}

/** Template form of {@link formatImbalance}. */
@Pipe({ name: 'imbalance' })
export class ImbalancePipe implements PipeTransform {
  transform(value: number | null): string {
    return formatImbalance(value);
  }
}

/**
 * Tone of an imbalance as it is displayed: a value that rounds to `0.00`
 * is `zero`, so the color never disagrees with the shown sign.
 */
export function imbalanceTone(value: number | null): ImbalanceTone {
  if (value === null) return 'unavailable';
  const rounded = hundredths(value);
  return rounded > 0 ? 'positive' : rounded < 0 ? 'negative' : 'zero';
}

/** Ends a message with a period unless it already ends a sentence. */
export function withPeriod(message: string): string {
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
