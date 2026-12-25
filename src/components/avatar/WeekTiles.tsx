import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { totalsAt, weekAt, type BodyTimeline, type Domain, type RunningTotals, type WeekSummary } from '@/lib/avatar/timeline';
import { formatDay, formatFixed, formatMinutes, formatNumber, plural } from '@/lib/dataroom/format';

const WEEKS = 12;

interface Tile {
  path: string;
  domain: Domain;
  /** Said when nothing was logged. */
  missing: string;
  read: (week: WeekSummary) => number | null;
  show: (value: number) => string;
  unit: string;
  /** Everything logged up to the same day. */
  total: (totals: RunningTotals) => string;
}

const TILES: Tile[] = [
  { path: 'training', domain: 'training', missing: 'No workouts', read: week => week.workouts, show: value => formatNumber(value), unit: 'workouts', total: totals => formatNumber(totals.workouts) },
  { path: 'activity', domain: 'activity', missing: 'No active time', read: week => week.activeMinutes, show: formatMinutes, unit: 'active', total: totals => `${formatNumber(totals.km)} km` },
  { path: 'nutrition', domain: 'food', missing: 'No meals', read: week => week.calories, show: value => formatNumber(value), unit: 'kcal a day', total: totals => plural(totals.records.food, 'meal') },
  { path: 'nutrition', domain: 'food', missing: 'No protein', read: week => week.protein, show: value => formatNumber(value), unit: 'g protein a day', total: totals => `${formatNumber(totals.proteinKg, 1)} kg` },
  { path: 'nutrition', domain: 'water', missing: 'No water', read: week => week.litres, show: value => formatFixed(value, 1), unit: 'L water a day', total: totals => `${formatNumber(totals.litres)} L` },
  { path: 'recovery', domain: 'sleep', missing: 'No sleep', read: week => week.sleepHours, show: value => formatFixed(value, 1), unit: 'h sleep a night', total: totals => plural(totals.records.sleep, 'night') },
];

/** The week behind the figure, with the eleven before it for scale. */
export const WeekTiles = memo(function WeekTiles({ timeline, day }: { timeline: BodyTimeline; day: number }) {
  const navigate = useNavigate();
  const weeks = useMemo(() => Array.from({ length: WEEKS }, (_, i) => day - 7 * (WEEKS - 1 - i)).map(end => (end < 0 ? null : weekAt(timeline, end))), [timeline, day]);
  const totals = useMemo(() => totalsAt(timeline, day), [timeline, day]);
  const week = weeks[WEEKS - 1] as WeekSummary;
  const since = formatDay(timeline.days[0]);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
      {TILES.map(tile => {
        const value = tile.read(week);
        const empty = !value;
        return (
          <button key={tile.unit} type="button" onClick={() => navigate(`/app/dataroom/${tile.path}`)} className="surface-card interactive-surface flex min-w-0 flex-col p-4 text-left">
            <span className="block text-xl font-bold leading-6 tracking-tight">{empty ? tile.missing : <>{tile.show(value)} <span className="metric-unit">{tile.unit}</span></>}</span>
            <span className="metric-context mt-1 block">{empty ? lastLogged(timeline, tile.domain, day) : `${tile.total(totals)} since ${since}`}</span>
            <WeekBars values={weeks.map(item => item && tile.read(item))} />
          </button>
        );
      })}
    </div>
  );
});

function lastLogged(timeline: BodyTimeline, domain: Domain, day: number): string {
  const { counts } = timeline.domains[domain];
  for (let i = day; i >= 0; i--) if (counts[i]) return `last logged ${formatDay(timeline.days[i])}`;
  return 'nothing logged yet';
}

/** Twelve weeks at a glance. A week without data is a bare baseline, not a bar of zero height. */
function WeekBars({ values }: { values: (number | null)[] }) {
  const top = Math.max(...values.map(value => value ?? 0));
  return (
    <span aria-hidden className="mt-auto flex h-9 items-end gap-[3px] pt-3">
      {values.map((value, i) => (
        <span
          key={i}
          className={value ? `min-h-[3px] flex-1 rounded-t-[2px] ${i === values.length - 1 ? 'bg-foreground' : 'bg-foreground/25'}` : 'h-px flex-1 bg-border'}
          style={value ? { height: `${value / top * 100}%` } : undefined}
        />
      ))}
    </span>
  );
}
