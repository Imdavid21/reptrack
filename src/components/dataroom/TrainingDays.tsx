import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { ChevronRight } from 'lucide-react';
import { useKeptState } from '@/hooks/useReturn';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatDay, formatMinutes, joinNames, plural } from '@/lib/dataroom/format';
import { workoutPath } from '@/lib/dataroom/lifts';
import { formatSpan, spanDays, type Span } from '@/lib/dataroom/ranges';
import { setsOf, timeOf, trainingCalendar, type TrainedWorkout } from '@/lib/dataroom/training';
import { parseDateKey } from '@/lib/dateKey';
import { cn } from '@/lib/utils';
import { Section } from './Section';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** From this many sets on, a day gets the next shade. */
const STEPS = [1, 10, 20, 30];
const SHADES = ['bg-foreground/25', 'bg-foreground/45', 'bg-foreground/70', 'bg-foreground'];
const shadeOf = (sets: number) => SHADES[STEPS.filter(step => sets >= step).length - 1] ?? SHADES[0];

const monthName = (key: string, pattern: string) => format(parseDateKey(`${key}-01`), pattern);

interface TrainingDaysProps {
  timeline: BodyTimeline;
  span: Span;
  /** The workouts of the span, oldest first. At least one. */
  workouts: TrainedWorkout[];
}

/** A calendar of the range, weekdays by weeks: which days were trained, and how much. */
export function TrainingDays({ timeline, span, workouts }: TrainingDaysProps) {
  const { days } = timeline;
  const navigate = useNavigate();
  const { start, weeks, months, weekdays, trained } = useMemo(() => trainingCalendar(timeline, span), [timeline, span]);
  const byDay = useMemo(() => {
    const map = new Map<number, TrainedWorkout[]>();
    for (const workout of workouts) map.set(workout.day, [...(map.get(workout.day) ?? []), workout]);
    return map;
  }, [workouts]);

  /** A mouse reads the day it is over and falls back to the chosen one, so it can cross the squares on its way to the link. */
  const [hovered, setHovered] = useState<number | null>(null);
  const [chosen, setChosen] = useKeptState<number | null>('training day', null);
  const inRange = (day: number | null) => day !== null && day >= span.from && day <= span.to;
  const day = (inRange(hovered) ? hovered : inRange(chosen) ? chosen : workouts[workouts.length - 1].day) as number;
  const choose = (next: number) => { setHovered(null); setChosen(next); };

  const inspect = (event: PointerEvent) => {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-day]');
    if (!cell) return;
    if (event.type === 'pointermove' && event.pointerType === 'mouse') setHovered(Number(cell.dataset.day));
    else choose(Number(cell.dataset.day));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const opened = byDay.get(day)?.[0].id;
    if (event.key === 'Enter' && opened) return navigate(workoutPath(opened));
    const next = { ArrowUp: day - 1, ArrowDown: day + 1, ArrowLeft: day - 7, ArrowRight: day + 7, Home: span.from, End: span.to }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (inRange(next)) choose(next);
  };

  const long = weeks > 30;
  /** Columns a month needs for its name to fit. The range can cut the first one short. */
  const room = weeks < 8 ? 1 : weeks < 20 ? 2 : 3;
  return (
    <Section title="Training days" className="lg:row-span-2" note={`${trained} of ${plural(spanDays(span), 'day')} trained${describeWeekdays(weekdays)}.`}>
      <DayReading label={formatSpan(days, { from: day, to: day })} workouts={byDay.get(day) ?? []} />
      <table
        tabIndex={0}
        aria-label="Sets by day. Use the arrow keys to read each day and Enter to open its workout."
        onKeyDown={onKeyDown}
        onPointerDown={inspect}
        onPointerMove={inspect}
        onPointerLeave={() => setHovered(null)}
        className="w-full touch-pan-y select-none table-fixed border-separate rounded-lg"
        style={{ borderSpacing: long ? 1 : 3 }}
      >
        <colgroup>
          <col className="w-9" />
          {Array.from({ length: weeks }, (_, week) => <col key={week} />)}
          <col className="w-8" />
        </colgroup>
        <thead>
          <tr className="text-left text-xs font-medium text-muted-foreground">
            <td />
            {months.map(({ key, weeks: columns }) => (
              <th key={key} scope="colgroup" colSpan={columns} className="whitespace-nowrap p-0 pb-0.5 font-medium">
                <span className="sr-only">{monthName(key, 'MMMM yyyy')}</span>
                {columns >= room && <span aria-hidden>{long && <span className="sm:hidden">{monthName(key, 'MMMMM')}</span>}<span className={cn(long && 'hidden sm:inline')}>{monthName(key, 'MMM')}</span></span>}
              </th>
            ))}
            <th scope="col" className="p-0 pb-0.5 text-right font-medium">Days</th>
          </tr>
        </thead>
        <tbody>
          {WEEKDAYS.map((weekday, row) => (
            <tr key={weekday}>
              <th scope="row" className="p-0 text-left text-xs font-medium leading-4"><span aria-hidden>{weekday.slice(0, 3)}</span><span className="sr-only">{weekday}</span></th>
              {Array.from({ length: weeks }, (_, week) => {
                const at = start + week * 7 + row;
                if (at < span.from || at > span.to) return <td key={week} />;
                const trainedThen = byDay.get(at);
                const sets = setsOf(trainedThen ?? []);
                return (
                  <td key={week} data-day={at} className="p-0">
                    <span className={cn('block aspect-square max-h-7 min-h-4 w-full', long ? 'rounded-[1px]' : 'rounded-[4px]', trainedThen ? shadeOf(sets) : 'bg-foreground/[0.07]', at === day && 'outline outline-2 outline-offset-1 outline-foreground')} />
                    <span className="sr-only">{formatDay(days[at])}, {sets ? plural(sets, 'set') : trainedThen ? 'workout' : 'no workout'}</span>
                  </td>
                );
              })}
              <td className="p-0 text-right text-xs font-semibold leading-4 tabular-nums">{weekdays[row]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="type-caption mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        Sets
        {STEPS.map((step, i) => <span key={step} className="inline-flex items-center gap-1.5"><span aria-hidden className={cn('h-3 w-3 rounded-[3px]', SHADES[i])} />{i === 0 ? `Under ${STEPS[1]}` : i < STEPS.length - 1 ? `${step}–${STEPS[i + 1] - 1}` : `${step} or more`}</span>)}
      </p>
    </Section>
  );
}

/** A day in words, with a way into its workouts. Always two lines high, so the calendar below never moves under the pointer. */
function DayReading({ label, workouts }: { label: string; workouts: TrainedWorkout[] }) {
  const sets = setsOf(workouts), { total: minutes } = timeOf(workouts);
  return (
    <div aria-live="polite">
      <p className="type-supporting tabular-nums">
        <span className="font-semibold text-foreground">{label}</span>
        {!workouts.length && ' | No workout'}
        {sets > 0 && ` | ${plural(sets, 'set')}`}
        {minutes > 0 && ` | ${formatMinutes(minutes)}`}
      </p>
      <div className="-mt-2 flex h-11 gap-4">
        {workouts.map(workout => workout.id && (
          <Link key={workout.id} to={workoutPath(workout.id)} className="inline-flex min-w-0 items-center gap-0.5 text-sm font-semibold transition-colors hover:text-muted-foreground">
            <span className="truncate">{workout.name || 'Workout'}</span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        ))}
      </div>
    </div>
  );
}

/** ", most often on Tuesday". Left out when there is no favourite. */
function describeWeekdays(weekdays: number[]): string {
  const most = Math.max(...weekdays);
  const favourites = WEEKDAYS.filter((_, i) => weekdays[i] === most);
  return most > 1 && favourites.length < 3 ? `, most often on ${joinNames(favourites)}` : '';
}
