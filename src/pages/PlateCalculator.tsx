import { useMemo, useRef } from 'react';
import { TextField } from '@/components/advanced/FormSheet';
import { PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Section } from '@/components/dataroom/Section';
import { useAdvancedLabData } from '@/hooks/useAdvancedMode';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { useKeptState } from '@/hooks/useReturn';
import { describeGym, formatPlates, gymInUse, nearestLoads, STANDARD_BAR, STANDARD_PLATES, usesStraightBar, type BarLoad } from '@/lib/advanced/plates';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatNumber, plural } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';
import { liftSessions } from '@/lib/dataroom/lifts';
import { readNumber } from '@/lib/physique';
import { LabError, LabPage } from './GymProfiles';

/** More than anyone has lifted, and a sign of a typing error. */
const HEAVIEST_LOAD = 600;

export default function PlateCalculator() {
  return <LabPage title="Plates" note="Which plates go on each side of the bar for the weight you want."><Loader /></LabPage>;
}

function Loader() {
  const { gyms, isLoading, error } = useAdvancedLabData();
  const { timeline, error: logError } = useBodyTimeline();
  const [text, setText] = useKeptState('load', '100');
  const top = useRef<HTMLDivElement>(null);
  if (isLoading) return <PageSkeleton />;

  // The sums need no connection. Without the gym they are made for the usual bar and plates.
  const gym = gymInUse(gyms);
  const bar = gym?.barWeightKg ?? STANDARD_BAR, sizes = gym?.platesKg.length ? gym.platesKg : STANDARD_PLATES;
  const total = readNumber(text);
  const problem = total === null ? undefined : !(total >= 0) ? 'Enter a number' : total > HEAVIEST_LOAD ? `Enter up to ${HEAVIEST_LOAD} kg` : undefined;
  const load = (kg: number) => { setText(String(kg)); top.current?.scrollIntoView({ block: 'nearest' }); };
  return (
    <>
      <div ref={top} className="surface-card divide-y divide-border overflow-hidden">
        <div className="p-4">
          <TextField label="Total weight, bar included (kg)" inputMode="decimal" className="tabular-nums" value={text} onChange={setText} problem={problem} />
          <div role="status" className="mt-4">
            {total === null ? <p className="type-supporting">Enter a weight to see its plates.</p> : !problem && <Answer total={total} bar={bar} sizes={sizes} onChoose={load} />}
          </div>
        </div>
        {error && !gym
          ? <p className="type-supporting p-4 text-pretty">Your gyms could not be loaded. This is for a {describeGym()}.</p>
          : <Row to="/app/dataroom/lab/gyms" title={gym?.name ?? 'Bar and plates'} detail={describeGym({ barWeightKg: bar, platesKg: sizes })} />}
      </div>
      {logError ? <LabError /> : timeline && <BarbellLifts timeline={timeline} bar={bar} sizes={sizes} onChoose={load} />}
    </>
  );
}

interface LoadProps {
  bar: number;
  sizes: number[];
  onChoose: (kg: number) => void;
}

const kg = (weight: number) => `${formatNumber(weight, 2)} kg`;

function Answer({ total, bar, sizes, onChoose }: LoadProps & { total: number }) {
  if (total < bar) return <p className="text-sm font-semibold">{kg(total)} is less than the empty bar, which weighs {kg(bar)}.</p>;
  const { below, above } = nearestLoads(total, bar, sizes);
  if (below.total === above.total) {
    return (
      <>
        <p className="text-2xl font-bold tabular-nums">{below.plates.length ? formatPlates(below.plates) : 'Only the bar'}</p>
        {below.plates.length > 0 && <p className="type-supporting">on each side</p>}
        <Bar plates={below.plates} />
      </>
    );
  }
  const difference = (load: BarLoad) => `${kg(Math.abs(load.total - total))} ${load.total < total ? 'lighter' : 'heavier'}`;
  return (
    <>
      <p className="text-sm font-semibold">{kg(total)} cannot be loaded with these plates. The nearest are:</p>
      <ul className="-mx-4 -mb-4 mt-3 divide-y divide-border border-t border-border">
        {[below, above].map(load => <li key={load.total}><Row title={kg(load.total)} detail={difference(load)} value={formatPlates(load.plates)} valueDetail={load.plates.length ? 'on each side' : undefined} onClick={() => onChoose(load.total)} /></li>)}
      </ul>
    </>
  );
}

/** More plates than this do not fit side by side on a phone. */
const MOST_DRAWN = 9;

/** One end of the bar, with the plates in the order they go on. */
function Bar({ plates }: { plates: number[] }) {
  if (!plates.length || plates.length > MOST_DRAWN) return null;
  return (
    <div aria-hidden className="mt-4 flex h-20 items-center">
      <span className="h-1.5 w-12 rounded-l-full bg-muted-foreground/50" />
      <span className="mr-0.5 h-5 w-1.5 rounded-[2px] bg-muted-foreground/50" />
      {plates.map((size, i) => <span key={i} className="mr-0.5 w-3.5 rounded-[3px] bg-foreground" style={{ height: `${28 + 72 * Math.sqrt(size / 25)}%` }} />)}
      <span className="h-2.5 w-14 rounded-r-full bg-muted-foreground/50" />
    </div>
  );
}

function BarbellLifts({ timeline, bar, sizes, onChoose }: LoadProps & { timeline: BodyTimeline }) {
  const lifts = useMemo(() => timeline.lifts.flatMap(lift => {
    const last = usesStraightBar(lift.exercise) && lift.kind === 'weight' && liftSessions(lift).at(-1);
    if (!last) return [];
    const heaviest = last.sets.reduce((top, set) => (set.weight > top.weight || (set.weight === top.weight && set.reps > top.reps) ? set : top));
    return [{ exercise: lift.exercise, ...heaviest }];
  }).sort((a, b) => b.day - a.day), [timeline]);
  const loaded = lifts.filter(({ weight }) => weight > bar);
  if (!loaded.length) return null;
  return (
    <Section title="Last time" note="The heaviest set of your latest session with each barbell lift. Choose one to load it.">
      <RowList name="barbell lifts" items={loaded} keyOf={({ exercise }) => exercise}>
        {({ exercise, day, weight, reps }) => {
          const { below, above } = nearestLoads(weight, bar, sizes);
          return <Row title={exercise} detail={`${dayLabel(timeline.days, day)} | ${below.total === above.total ? `${formatPlates(below.plates)} on each side` : 'not possible with these plates'}`} value={kg(weight)} valueDetail={plural(reps, 'rep')} onClick={() => onChoose(weight)} />;
        }}
      </RowList>
    </Section>
  );
}
