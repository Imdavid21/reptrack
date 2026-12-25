import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MiniBars } from '@/components/dataroom/Bars';
import { totalsAt, type BodyTimeline, type Domain, type RunningTotals } from '@/lib/avatar/timeline';
import { formatFixed, formatMinutes, formatNumber, plural, together } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';
import { weekAt, type WeekSummary } from '@/lib/dataroom/week';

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
  { path: 'nutrition', domain: 'food', missing: 'No food', read: week => week.calories, show: value => formatNumber(value), unit: `kcal ${together('a day')}`, total: totals => plural(totals.records.food, 'food') },
  { path: 'nutrition', domain: 'food', missing: 'No protein', read: week => week.protein, show: value => formatNumber(value), unit: `g protein ${together('a day')}`, total: totals => `${formatNumber(totals.proteinKg, 1)} kg` },
  { path: 'nutrition', domain: 'water', missing: 'No water', read: week => week.litres, show: value => formatFixed(value, 1), unit: `L water ${together('a day')}`, total: totals => `${formatNumber(totals.litres)} L` },
  { path: 'recovery', domain: 'sleep', missing: 'No sleep', read: week => week.sleepHours, show: value => formatFixed(value, 1), unit: `h sleep ${together('a night')}`, total: totals => plural(totals.records.sleep, 'night') },
];

/** The week behind the figure, with the eleven before it for scale. */
export const WeekTiles = memo(function WeekTiles({ timeline, day }: { timeline: BodyTimeline; day: number }) {
  const navigate = useNavigate();
  const weeks = useMemo(() => Array.from({ length: WEEKS }, (_, i) => day - 7 * (WEEKS - 1 - i)).map(end => (end < 0 ? null : weekAt(timeline, end))), [timeline, day]);
  const totals = useMemo(() => totalsAt(timeline, day), [timeline, day]);
  const week = weeks[WEEKS - 1] as WeekSummary;
  const since = together(`since ${dayLabel(timeline.days, 0)}`);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
      {TILES.map(tile => {
        const value = tile.read(week);
        const empty = !value;
        return (
          <button key={tile.unit} type="button" onClick={() => navigate(`/app/dataroom/${tile.path}`)} className="surface-card interactive-surface flex min-w-0 flex-col p-4 text-left">
            <span className="block text-xl font-bold leading-6 tracking-tight">{empty ? (hasEntry(timeline, tile.domain, day) ? 'Too little logged' : tile.missing) : <>{tile.show(value)} <span className="metric-unit">{tile.unit}</span></>}</span>
            <span className="metric-context mt-1 block">{empty ? lastLogged(timeline, tile.domain, day) : `${together(tile.total(totals))} ${since}`}</span>
            <MiniBars values={weeks.map(item => item && tile.read(item))} className="mt-auto h-9 pt-3" />
          </button>
        );
      })}
    </div>
  );
});

/** Whether the week has any entry. An average can still be missing then, such as when no day has a full food log. */
const hasEntry = ({ domains }: BodyTimeline, domain: Domain, day: number) => domains[domain].counts.subarray(Math.max(0, day - 6), day + 1).some(Boolean);

function lastLogged(timeline: BodyTimeline, domain: Domain, day: number): string {
  const { counts } = timeline.domains[domain];
  for (let i = day; i >= 0; i--) if (counts[i]) return `last logged ${dayLabel(timeline.days, i)}`;
  return 'nothing logged yet';
}
