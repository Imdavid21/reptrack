import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { exercisePath } from '@/lib/dataroom/lifts';
import { cn } from '@/lib/utils';
import { describeSet, type LiftReview } from '@/lib/workoutComparison';

interface LiftCardProps {
  lift: LiftReview;
  dayOf: (date: string) => string;
  /** Earlier workouts are loaded, so an exercise that has none is new. */
  isCompared: boolean;
}

/** One exercise of a workout next to the last time it was done. */
export function LiftCard({ lift, dayOf, isCompared }: LiftCardProps) {
  const { name, kind, sets, best, last, progress, isRecord } = lift;
  const rows = Math.max(sets.length, last?.sets.length ?? 0);
  return (
    <li className="surface-card break-inside-avoid overflow-hidden">
      <Link to={exercisePath(name)} className="flex items-start gap-3 px-4 pb-2 pt-3.5 transition-colors hover:bg-muted/50">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-snug">{name}</h3>
          {last && last.kind !== 'same' && <p className="type-caption mt-0.5 text-pretty">{last.kind === 'comparable' ? `Compared with ${last.name}` : `Next to ${last.name}, which loads differently`}</p>}
        </div>
        <div className="shrink-0 text-right">
          {progress && <p className="text-base font-bold leading-snug tabular-nums">{progress.text}<span className="sr-only"> since last time</span></p>}
          {!last && isCompared && <p className="text-sm leading-[1.375rem] text-muted-foreground">First time</p>}
          {isRecord && <p className="type-caption mt-0.5">New best</p>}
        </div>
        <ChevronRight className="mt-[3px] h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
      <table className="mx-4 mb-3.5 w-[calc(100%-2rem)] table-fixed text-left text-sm tabular-nums">
        <thead>
          <tr className="type-caption">
            <th scope="col" className="w-9 py-1 font-medium">Set</th>
            <th scope="col" className="py-1 font-medium">This time</th>
            {last && <th scope="col" className="py-1 font-medium">{dayOf(last.date)}</th>}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              <th scope="row" className="py-1 font-normal text-muted-foreground">{i + 1}</th>
              <Cell isBest={i === best}>{sets[i] && describeSet(kind, sets[i])}</Cell>
              {last && <Cell isBest={i === last.best} isPast>{last.sets[i] && describeSet(kind, last.sets[i])}</Cell>}
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
}

const Cell = ({ isBest, isPast, children }: { isBest: boolean; isPast?: boolean; children?: ReactNode }) => (
  <td className={cn('py-1 pr-2', isPast && 'text-muted-foreground', isBest && 'font-bold')}>{children}</td>
);
