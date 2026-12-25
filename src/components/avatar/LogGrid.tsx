import { memo, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { format } from 'date-fns';
import { DOMAINS, loggedMonths, type BodyTimeline, type Domain } from '@/lib/avatar/timeline';
import { formatNumber, plural } from '@/lib/dataroom/format';
import { parseDateKey } from '@/lib/dateKey';
import { cn } from '@/lib/utils';

const ROWS: Record<Domain, { label: string; one: string; many?: string }> = {
  weight: { label: 'Weight', one: 'weigh-in' },
  training: { label: 'Training', one: 'set' },
  activity: { label: 'Activity', one: 'activity', many: 'activities' },
  food: { label: 'Food', one: 'meal' },
  water: { label: 'Water', one: 'drink' },
  sleep: { label: 'Sleep', one: 'night' },
  checkins: { label: 'Check-ins', one: 'entry', many: 'entries' },
};
const MONTHS = 12;

/** Everything that has been logged, month by month: the darker the cell, the more days have an entry. */
export const LogGrid = memo(function LogGrid({ timeline }: { timeline: BodyTimeline }) {
  const months = useMemo(() => loggedMonths(timeline), [timeline]);
  const shown = months.slice(-MONTHS);
  const [active, setActive] = useState<{ row: number; column: number } | null>(null);

  const inspect = (event: PointerEvent<HTMLElement>) => {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-row]');
    if (cell) setActive({ row: Number(cell.dataset.row), column: Number(cell.dataset.column) });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = active ?? { row: 0, column: shown.length };
    setActive({ row: Math.max(0, Math.min(DOMAINS.length - 1, from.row + step[0])), column: Math.max(0, Math.min(shown.length - 1, from.column + step[1])) });
  };

  const focus = active && shown[active.column] ? { domain: DOMAINS[active.row], month: shown[active.column] } : null;
  return (
    <div>
      <p className="type-supporting min-h-5" aria-live="polite">
        {focus
          ? <><span className="font-semibold text-foreground">{ROWS[focus.domain].label}, {format(parseDateKey(focus.month.start), 'MMMM yyyy')}</span>{' | '}{focus.month.loggedDays[focus.domain]} of {plural(focus.month.days, 'day')}{' | '}{plural(focus.month.records[focus.domain], ROWS[focus.domain].one, ROWS[focus.domain].many)}</>
          : 'Darker means more days with an entry. Tap a month for its count.'}
      </p>
      <table
        tabIndex={0}
        aria-label="Entries per month"
        onKeyDown={onKeyDown}
        onPointerDown={inspect}
        onPointerMove={inspect}
        className="mt-3 w-full touch-pan-y select-none table-fixed border-separate border-spacing-[3px]"
      >
        <thead>
          <tr>
            <th className="w-[4.75rem]"><span className="sr-only">Kind</span></th>
            {shown.map(month => <th key={month.start} scope="col" className="pb-0.5 text-center text-[11px] font-medium text-muted-foreground"><span aria-hidden>{format(parseDateKey(month.start), 'MMMMM')}</span><span className="sr-only">{format(parseDateKey(month.start), 'MMMM yyyy')}</span></th>)}
            <th className="w-11"><span className="sr-only">Total</span></th>
          </tr>
        </thead>
        <tbody>
          {DOMAINS.map((domain, row) => (
            <tr key={domain}>
              <th scope="row" className="truncate pr-1 text-left text-xs font-medium">{ROWS[domain].label}</th>
              {shown.map((month, column) => {
                const share = month.loggedDays[domain] / month.days;
                return (
                  <td key={month.start} data-row={row} data-column={column} className={cn('h-7 rounded-[5px] p-0 lg:h-8', !share && 'border border-border/70', active?.row === row && active.column === column && 'outline outline-2 outline-offset-1 outline-foreground')} style={share ? { backgroundColor: `hsl(var(--foreground) / ${(0.14 + 0.8 * share).toFixed(2)})` } : undefined}>
                    <span className="sr-only">{month.loggedDays[domain]} of {month.days} days</span>
                  </td>
                );
              })}
              <td className="text-right text-xs font-semibold tabular-nums">{formatNumber(months.reduce((sum, month) => sum + month.records[domain], 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
