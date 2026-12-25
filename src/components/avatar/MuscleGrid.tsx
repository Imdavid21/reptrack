import { Fragment, memo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, ChevronRight, X } from 'lucide-react';
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import { liftsAt, type BodyTimeline, type InkLayer } from '@/lib/avatar/timeline';
import { formatChange, plural, sentenceCase } from '@/lib/dataroom/format';
import { cn } from '@/lib/utils';
import { readLayer } from './layers';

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
  timeline: BodyTimeline;
  layer: InkLayer;
  day: number;
  /** Line weight per region, 0 to 1. */
  ink: Map<BodyRegion, number>;
  selected: BodyRegion | null;
  onSelect: (region: BodyRegion | null) => void;
  /** Brings the figure into view. */
  onShow: () => void;
}

/** Every muscle on the figure as text, so nothing depends on seeing or reaching the 3D view. */
export const MuscleGrid = memo(function MuscleGrid({ timeline, layer, day, ink, selected, onSelect, onShow }: MuscleGridProps) {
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
                <span className={cn('shrink-0 text-xs font-semibold tabular-nums', selected !== region && 'text-muted-foreground')}>{readLayer(timeline, layer, region, day).value}</span>
              </span>
              <span aria-hidden className={cn('mt-1.5 block h-1 w-full overflow-hidden rounded-full', selected === region ? 'bg-background/25' : 'bg-foreground/10')}>
                <span className="block h-full rounded-full bg-current" style={{ width: `${Math.round((ink.get(region) ?? 0) * 100)}%` }} />
              </span>
            </button>
          ))}
          {selected && row.includes(selected) && <MuscleDetail timeline={timeline} region={selected} day={day} onClose={() => onSelect(null)} onShow={onShow} />}
        </Fragment>
      ))}
    </div>
  );
});

/** Opens under the tapped row, so the row stays where it is. */
function MuscleDetail({ timeline, region, day, onClose, onShow }: { timeline: BodyTimeline; region: BodyRegion; day: number; onClose: () => void; onShow: () => void }) {
  const navigate = useNavigate();
  const lifts = liftsAt(timeline, day, region).slice(0, 5);
  return (
    <section aria-label={`${sentenceCase(region)} details`} className="surface-card col-span-2 my-2 overflow-hidden">
      <dl className="grid grid-cols-3 gap-3 p-4">
        {(['week', 'strength', 'total'] as const).map(layer => {
          const { value, context } = readLayer(timeline, layer, region, day);
          return (
            <div key={layer} className="flex min-w-0 flex-col-reverse justify-end">
              <dt className="metric-context mt-0.5">{context}</dt>
              <dd className="text-base font-semibold tabular-nums">{value}</dd>
            </div>
          );
        })}
      </dl>
      {lifts.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {lifts.map(lift => (
            <li key={lift.exercise}>
              <button type="button" onClick={() => navigate(`/app/dataroom/exercise/${encodeURIComponent(lift.exercise)}`)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted/50">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{lift.exercise}</span>
                <span className="type-caption shrink-0 tabular-nums">{plural(lift.sets, 'set')}</span>
                <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums">{lift.gain === null ? <span className="sr-only">No strength change yet</span> : formatChange(lift.gain)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between border-t border-border px-1.5">
        <button type="button" onClick={onShow} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground lg:invisible"><ArrowUp className="h-4 w-4" aria-hidden />Show on the figure</button>
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"><X className="h-4 w-4" aria-hidden />Close</button>
      </div>
    </section>
  );
}
