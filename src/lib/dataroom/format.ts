import { format } from 'date-fns';
import { parseDateKey } from '@/lib/dateKey';

/** "Dec 24" */
export const formatDay = (key: string) => format(parseDateKey(key), 'MMM d');
/** "Dec 24, 2026" */
export const formatFullDay = (key: string) => format(parseDateKey(key), 'MMM d, yyyy');

/** Grouped number with at most `digits` decimals; trailing zeros are dropped. */
export const formatNumber = (value: number, digits = 0) => value.toLocaleString(undefined, { maximumFractionDigits: digits });
/** Grouped number with exactly `digits` decimals, for figures that update in place. */
export const formatFixed = (value: number, digits: number) => value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** "+38%", "−4%", "0%" from a fraction. */
export function formatChange(fraction: number): string {
  const percent = Math.round(fraction * 100);
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`;
}

/** "45 min", "12 h 53 m" */
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  return total % 60 ? `${formatNumber(Math.floor(total / 60))} h ${total % 60} m` : `${formatNumber(total / 60)} h`;
}

/** "Upper Chest" to "Upper chest" */
export const sentenceCase = (name: string) => name.charAt(0) + name.slice(1).toLowerCase();
/** Starts a sentence, and leaves names inside it as they are. */
export const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Keeps words on one line, such as a date or a number and its unit. */
export const together = (text: string) => text.replace(/ /g, '\u00a0');

export const plural = (count: number, one: string, many = `${one}s`) => `${formatNumber(count)} ${count === 1 ? one : many}`;

/** "quads", "quads and calves", "quads, calves and glutes" */
export const joinNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** "+1.4", "−0.9", "0.0" with exactly `digits` decimals. */
export function formatSigned(value: number, digits: number): string {
  const text = formatFixed(Math.abs(value), digits);
  return Number(value.toFixed(digits)) === 0 ? text : `${value < 0 ? '−' : '+'}${text}`;
}

/** "86.4 cm", "20%" */
export const withUnit = (value: string, unit?: string) => (unit ? `${value}${unit === '%' ? '' : ' '}${unit}` : value);
