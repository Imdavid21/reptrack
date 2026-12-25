/** Scales and labels for charts over time. Kept apart from the component so the arithmetic can be tested. */
import { format } from 'date-fns';
import { parseDateKey } from '@/lib/dateKey';
import type { Span } from './ranges';

/** Round numbers that cover `low` to `high` in up to five steps, first and last included. Things that are counted take whole steps. */
export function niceTicks(low: number, high: number, most = 4, whole = false): number[] {
  if (!(high > low)) return niceTicks(low - 1, high + 1, most, whole);
  const rough = (high - low) / most;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map(factor => factor * unit).find(size => size >= rough * 0.999 && (!whole || Number.isInteger(size))) as number;
  const ticks: number[] = [];
  const first = Math.floor(low / step + 1e-9), last = Math.ceil(high / step - 1e-9);
  for (let i = first; i <= last; i++) ticks.push(Number((i * step).toPrecision(12)));
  return ticks;
}

export interface DateLabel {
  /** Day index the label belongs to. */
  day: number;
  text: string;
  /** Stands under the whole day or bar instead of at the start of a month. */
  centred: boolean;
}

/** Labels under a time axis: weekdays for a week, a date every week for a month or two, month names beyond that. */
export function dateLabels(days: string[], span: Span, pixelsPerDay: number): DateLabel[] {
  const length = span.to - span.from + 1;
  const labels: DateLabel[] = [];
  if (length <= 10) {
    for (let day = span.from; day <= span.to; day++) labels.push({ day, text: format(parseDateKey(days[day]), 'EEE'), centred: true });
    return labels;
  }
  if (length <= 62) {
    const every = [7, 14, 28].find(step => step * pixelsPerDay >= 46) ?? 28;
    for (let day = span.to; day - span.from >= every / 3; day -= every) labels.unshift({ day, text: format(parseDateKey(days[day]), 'MMM d'), centred: true });
    return labels;
  }
  const monthWidth = 30.4 * pixelsPerDay;
  const every = [1, 2, 3, 6, 12].find(step => step * monthWidth >= 22) ?? 12;
  const short = monthWidth * every < 34;
  for (let day = span.from; day <= span.to; day++) {
    const month = Number(days[day].slice(5, 7)) - 1;
    if (!days[day].endsWith('-01') || month % every !== 0 || (span.to - day + 1) * pixelsPerDay < 14) continue;
    const date = parseDateKey(days[day]);
    const newYear = month === 0 && days[span.from].slice(0, 4) !== days[day].slice(0, 4);
    labels.push({ day, text: newYear ? format(date, "''yy") : format(date, short ? 'MMMMM' : 'MMM'), centred: false });
  }
  return labels;
}
