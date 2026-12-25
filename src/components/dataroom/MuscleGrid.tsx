import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ChevronRight, X } from 'lucide-react';
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import { formatChange, plural, sentenceCase } from '@/lib/dataroom/format';
import { exercisePath } from '@/lib/dataroom/lifts';
import { cn } from '@/lib/utils';

/** Pairs across the two columns, so each column reads as one part of the body from top to bottom. */
const ROWS: [BodyRegion, BodyRegion?][] = [
  ['Upper Chest', 'Traps'],
  ['Mid Chest', 'Lats'],
  ['Lower Chest', 'Lower Back'],
  ['Front Delts', 'Core'],
  ['Side Delts', 'Glutes'],
  ['Rear Delts', 'Quads'],
  ['Biceps', 'Hamstrings'],
  ['Triceps', 'Calves'],
  ['Forearms'],
];

interface MuscleGridProps {
  /** For each muscle, its figure in words and how full its bar is, 0 to 1. */
  readings: Map<BodyRegion, { value: string; share: number }>;
  selected: BodyRegion | null;
  onSelect: (region: BodyRegion | null) => void;
  /** Detail of the selected muscle. It opens under the tapped row, so the row stays where it is. */
  children?: ReactNode;
}

/** Every muscle as text and a bar. */
export function MuscleGrid({ readings, selected, onSelect, children }: MuscleGridProps) {
  return (
    <div className="grid grid-cols-2 gap-x-5">
      {ROWS.map(row => (
        <Fragment key={row[0]}>
          {row.map(region => region && (
            <button
              key={region}
              type="button"
              aria-expanded={selected === region}
              onClick={() => onSelect(selected === region ? null : region)}
              className={cn('-mx-2 flex min-h-11 min-w-0 flex-col justify-center rounded-xl px-2 py-1.5 text-left transition-colors', selected === region ? 'bg-foreground text-background' : 'hover:bg-muted')}
            >
              <span className="flex w-full items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium">{sentenceCase(region)}</span>
                <span className={cn('shrink-0 text-xs font-semibold tabular-nums', selected !== region && 'text-muted-foreground')}>{readings.get(region)?.value}</span>
              </span>
              <span aria-hidden className={cn('mt-1.5 block h-1 w-full overflow-hidden rounded-full', selected === region ? 'bg-background/25' : 'bg-foreground/10')}>
                <span className="block h-full rounded-full bg-current" style={{ width: `${Math.round(Math.min(1, readings.get(region)?.share ?? 0) * 100)}%` }} />
              </span>
            </button>
          ))}
          {selected && row.includes(selected) && children}
        </Fragment>
      ))}
    </div>
  );
}

interface MuscleDetailProps {
  region: BodyRegion;
  figures: { value: string; context: string }[];
  /** The largest contributor first. */
  lifts: { exercise: string; sets: number; change: number | null }[];
  onClose: () => void;
  /** Brings the figure on the overview into view. */
  onShow?: () => void;
}

/** What is behind a muscle's figure: more numbers and the lifts that trained it. */
export function MuscleDetail({ region, figures, lifts, onClose, onShow }: MuscleDetailProps) {
  const action = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground';
  return (
    <section aria-label={`${sentenceCase(region)} details`} className="surface-card col-span-2 my-2 overflow-hidden">
      <dl className="grid grid-cols-3 gap-3 p-4">
        {figures.map(({ value, context }) => (
          <div key={context} className="flex min-w-0 flex-col-reverse justify-end">
            <dt className="metric-context mt-0.5">{context}</dt>
            <dd className="text-base font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {lifts.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {lifts.map(lift => (
            <li key={lift.exercise}>
              <Link to={exercisePath(lift.exercise)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 hover:bg-muted/50">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{lift.exercise}</span>
                <span className="type-caption shrink-0 tabular-nums">{plural(lift.sets, 'set')}</span>
                <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums">{lift.change === null ? <span className="sr-only">No strength change yet</span> : formatChange(lift.change)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between border-t border-border px-1.5">
        {onShow && <button type="button" onClick={onShow} className={cn(action, 'lg:invisible')}><ArrowUp className="h-4 w-4" aria-hidden />Show on the figure</button>}
        <button type="button" onClick={onClose} className={cn(action, 'ml-auto')}><X className="h-4 w-4" aria-hidden />Close</button>
      </div>
    </section>
  );
}
