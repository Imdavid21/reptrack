import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ChevronDown, Pause, Play } from 'lucide-react';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { BODY_REGIONS, type BodyRegion } from '@/lib/avatar/bodyMesh';
import type { BodyModel } from '@/lib/avatar/bodyShape';
import { blendShapes, createShapeTrack } from '@/lib/avatar/shapeTrack';
import { DOMAINS, inkAt, liftsAt, loggedPerDay, middleGain, totalsAt, type BodyTimeline, type InkLayer } from '@/lib/avatar/timeline';
import { formatChange, formatDay, formatFixed, formatFullDay, formatNumber, plural, sentenceCase } from '@/lib/dataroom/format';
import { cn } from '@/lib/utils';
import { BodyStage } from './BodyStage';
import type { RingDays } from './bodyScene';
import { LAYERS, readLayer } from './layers';
import { LogGrid } from './LogGrid';
import { MuscleGrid } from './MuscleGrid';
import { TimeScrubber } from './TimeScrubber';
import { easeInOut, easeOut, useAnimation } from './useAnimation';
import { useBodyModel } from './useBodyModel';
import { WeekTiles } from './WeekTiles';

/** Weight difference at which the comparison outline is fully drawn. */
const GHOST_KG = 3;
const PLAY_MS = 13_000;

/** The person's body as their log describes it, on any day from the first entry to today, and at the goal. */
export function BodyProgress() {
  const { timeline, isLoading, error, refetch } = useBodyTimeline();
  const model = useBodyModel();

  if (error) {
    return (
      <div className="surface-card p-5">
        <h2 className="text-lg font-bold">Your log could not be loaded</h2>
        <p className="type-supporting mt-1">Check the connection, then try again.</p>
        <button type="button" onClick={() => refetch()} className="btn-brutalist mt-4">Try again</button>
      </div>
    );
  }
  if (isLoading || model.isLoading) return <LoadingStage />;
  if (!timeline) {
    return (
      <div className="surface-card p-5">
        <h2 className="text-lg font-bold">Nothing logged yet</h2>
        <p className="type-supporting mt-1">Log your weight, a workout or a meal and your body appears here.</p>
      </div>
    );
  }
  return <BodyView timeline={timeline} model={model.data ?? null} />;
}

function LoadingStage() {
  return (
    <div role="status" aria-label="Loading your log" className="animate-pulse">
      <div className="h-9 w-28 rounded-xl bg-muted" />
      <div className="mx-auto mt-6 h-[clamp(320px,46svh,480px)] w-32 rounded-full bg-muted/70" />
      <div className="mt-6 h-16 rounded-xl bg-muted" />
    </div>
  );
}

function BodyView({ timeline, model }: { timeline: BodyTimeline; model: BodyModel | null }) {
  const { days, weight, bodyFat, goal, heightCm } = timeline;
  const last = days.length - 1;
  const reduceMotion = useReducedMotion();
  const top = useRef<HTMLDivElement>(null);
  const { run, stop } = useAnimation();

  /** Day index. From `last` to `last + 1` the body moves on to the goal. */
  const [position, setPosition] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [layer, setLayer] = useState<InkLayer>('week');
  const [selected, setSelected] = useState<BodyRegion | null>(null);
  useEffect(() => setPosition(last), [last]);

  const day = Math.min(last, position);
  const towardGoal = goal ? Math.max(0, position - last) : 0;
  const date = Math.round(day);
  /** For the lists below the figure, which may lag a moment behind while the body is moving. */
  const listDate = useDeferredValue(date);

  const track = useMemo(() => model && createShapeTrack(model, timeline), [model, timeline]);
  // Solving the dates ahead of time keeps the first playback smooth.
  useEffect(() => {
    if (!track) return;
    let next = 0;
    const timer = setInterval(() => {
      track.shapeAt(Math.min(next, last));
      next += 7;
      if (next > last) clearInterval(timer);
    }, 40);
    return () => clearInterval(timer);
  }, [track, last]);

  const kg = weight[Math.floor(day)] + (weight[Math.ceil(day)] - weight[Math.floor(day)]) * (day % 1);
  const shownKg = goal ? kg + (goal.weightKg - weight[last]) * towardGoal : kg;
  const shownFat = goal && towardGoal ? bodyFat[last] + (goal.bodyFatPercent - bodyFat[last]) * towardGoal : bodyFat[date];
  const shape = useMemo(() => {
    if (!track) return null;
    const current = track.shapeAt(day);
    return towardGoal && track.goal ? blendShapes(current, track.goal, towardGoal) : current;
  }, [track, day, towardGoal]);

  // The outline is the starting body, and today's body once the figure moves on to the goal.
  const againstToday = towardGoal > 0.5;
  const ghost = useMemo(() => track && track.shapeAt(againstToday ? last : 0), [track, againstToday, last]);
  const ghostOpacity = Math.min(1, Math.abs(shownKg - weight[againstToday ? last : 0]) / GHOST_KG) * (towardGoal ? Math.abs(1 - 2 * towardGoal) : 1);

  const ink = useMemo(() => inkAt(timeline, layer, date), [timeline, layer, date]);
  const listInk = useMemo(() => {
    const values = inkAt(timeline, layer, listDate);
    return new Map(BODY_REGIONS.map((region, i) => [region, values[i]]));
  }, [timeline, layer, listDate]);
  const ring = useMemo<RingDays>(() => ({ values: loggedPerDay(timeline), monthStarts: Uint8Array.from(days, key => (key.endsWith('-01') ? 1 : 0)) }), [timeline, days]);
  const waist = useMemo(() => {
    if (!model || !track) return null;
    const measured = timeline.checkins.find(checkin => checkin.day === date)?.girths.waist;
    if (measured && !towardGoal) return { cm: measured, measured: true };
    return { cm: towardGoal && track.goal ? model.measure(track.goal, heightCm).waist : track.girthsAt(date).waist, measured: false };
  }, [model, track, timeline, date, towardGoal, heightCm]);
  const strength = useMemo(() => middleGain(liftsAt(timeline, date)), [timeline, date]);

  const scrub = useCallback((next: number) => {
    stop();
    setPlaying(false);
    setPosition(next);
  }, [stop]);

  const jump = useCallback((next: number) => {
    setPlaying(false);
    const from = position;
    run(reduceMotion ? 0 : 480, progress => setPosition(from + (next - from) * easeOut(progress)));
  }, [position, reduceMotion, run]);

  const togglePlay = () => {
    if (playing) {
      stop();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    const from = position >= last ? 0 : position;
    // With reduced motion the body steps from month to month instead of moving.
    const settle = (at: number) => (reduceMotion ? Math.min(last, Math.round(at / 30.4) * 30.4) : at);
    const play = () => run(PLAY_MS * (last - from) / Math.max(1, last), progress => setPosition(progress === 1 ? last : settle(from + (last - from) * progress)), () => setPlaying(false));
    if (from === position || reduceMotion) return play();
    run(700, progress => setPosition(Math.min(position, last) * (1 - easeInOut(progress))), play);
  };

  const showFigure = useCallback(() => top.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }), [reduceMotion]);
  const reading = selected && readLayer(timeline, layer, selected, date);
  const legend = LAYERS.find(item => item.key === layer)?.legend(timeline);
  const dateLabel = towardGoal > 0.5 ? 'Goal' : formatFullDay(days[date]);

  return (
    <div className="space-y-10">
      <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
        <div ref={top} className="scroll-mt-20 lg:sticky lg:top-16">
          <BodyStageOrNote
            model={model} heightCm={heightCm} shape={shape} ghost={ghost} ghostOpacity={ghostOpacity} ink={ink} ring={ring} day={day}
            selected={selected} onSelect={setSelected}
            legend={ghostOpacity > 0.2 && <p className="metric-context pointer-events-none absolute bottom-3.5 left-0 flex items-center gap-1.5"><span aria-hidden className="h-3.5 w-2 rounded-full border-[1.5px] border-foreground/80 bg-foreground/10" />{againstToday ? 'Today' : formatDay(days[0])}</p>}
            label={`3D figure of your body, ${dateLabel}: ${formatFixed(shownKg, 1)} kg, about ${Math.round(shownFat)}% body fat.`}
          >
            <div className="absolute left-0 top-0 max-w-[8.5rem]">
              <p className="text-4xl font-bold leading-none tracking-tight tabular-nums">{formatFixed(shownKg, 1)} <span className="metric-unit">kg</span></p>
              <p className="metric-supporting mt-1.5">{dateLabel}</p>
              <p className="metric-context mt-0.5">{describeChange(timeline, shownKg, date, towardGoal > 0.5)}</p>
            </div>
            {selected && reading ? (
              <div className="absolute right-0 top-0 max-w-[8.5rem] text-right">
                <p className="text-xl font-bold leading-6 tracking-tight tabular-nums">{reading.value}</p>
                <p className="metric-supporting">{sentenceCase(selected)}</p>
                <p className="metric-context mt-0.5">{reading.context}</p>
              </div>
            ) : (
              <dl className="absolute right-0 top-0 space-y-3 text-right">
                {strength !== null && !towardGoal && <Reading value={formatChange(strength)} label="strength" />}
                <Reading value={`${Math.round(shownFat)}%`} label="body fat, est." />
                {waist && <Reading value={`${formatNumber(waist.cm)} cm`} label={waist.measured ? 'waist, measured' : 'waist, est.'} />}
              </dl>
            )}
          </BodyStageOrNote>

          <div className="mt-2 flex items-start gap-2">
            <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play from the start'} className="mt-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
              {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 translate-x-px fill-current" />}
            </button>
            <TimeScrubber timeline={timeline} position={position} onScrub={scrub} onJump={jump} />
          </div>
        </div>

        <section aria-label="Muscles" className="mt-6 space-y-5 lg:mt-0">
          <div>
            <div role="group" aria-label="What the lines show" className="grid grid-cols-3 rounded-xl bg-muted p-1">
              {LAYERS.map(item => (
                <button key={item.key} type="button" aria-pressed={layer === item.key} onClick={() => setLayer(item.key)} className={cn('min-h-9 rounded-lg text-sm font-semibold transition-colors', layer === item.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{item.label}</button>
              ))}
            </div>
            <p className="metric-context mt-2.5 flex items-center gap-2.5 text-pretty"><LineKey />{legend}</p>
          </div>
          <MuscleGrid timeline={timeline} layer={layer} day={listDate} ink={listInk} selected={selected} onSelect={setSelected} onShow={showFigure} />

          <section aria-labelledby="week-title" className="pt-5">
            <h2 id="week-title" className="mb-3 text-xl font-bold">{listDate === last ? 'Last 7 days' : `7 days to ${formatDay(days[listDate])}`}</h2>
            <WeekTiles timeline={timeline} day={listDate} />
          </section>
        </section>
      </div>

      <LoggedSection timeline={timeline} />
      <HowItIsDrawn timeline={timeline} />
    </div>
  );
}

function BodyStageOrNote({ model, shape, children, ...rest }: Omit<Parameters<typeof BodyStage>[0], 'model' | 'shape'> & { model: BodyModel | null; shape: Parameters<typeof BodyStage>[0]['shape'] | null }) {
  if (model && shape) return <BodyStage model={model} shape={shape} {...rest}>{children}</BodyStage>;
  return <div className="relative h-40"><p className="absolute inset-x-0 bottom-0 text-center text-sm text-muted-foreground">The 3D figure could not be loaded. The numbers are complete.</p>{children}</div>;
}

function Reading({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="metric-context">{label}</dt>
      <dd className="text-lg font-semibold leading-5 tabular-nums">{value}</dd>
    </div>
  );
}

function describeChange({ weight, days, goal }: BodyTimeline, kg: number, date: number, atGoal: boolean): string {
  if (atGoal && goal) return `${formatFixed(Math.abs(weight[weight.length - 1] - goal.weightKg), 1)} kg to go`;
  if (date === 0) return 'First day logged';
  const change = kg - weight[0];
  return `${Math.abs(change) < 0.05 ? 'Same' : `${change < 0 ? '−' : '+'}${formatFixed(Math.abs(change), 1)} kg`} since ${formatDay(days[0])}`;
}

/** Thin to thick, the way the lines run on the figure. */
function LineKey() {
  return (
    <svg width="36" height="16" viewBox="0 0 36 16" className="shrink-0 text-foreground" aria-hidden>
      {[0.75, 1.75, 3, 4.5].map((size, i) => <rect key={size} x={i * 9.5} y={8 - size / 2} width={7.5} height={size} fill="currentColor" />)}
    </svg>
  );
}

const LoggedSection = ({ timeline }: { timeline: BodyTimeline }) => {
  const totals = useMemo(() => totalsAt(timeline, timeline.days.length - 1), [timeline]);
  const entries = DOMAINS.reduce((sum, domain) => sum + totals.records[domain], 0);
  return (
    <section aria-labelledby="logged-title">
      <h2 id="logged-title" className="text-xl font-bold">{formatNumber(entries)} entries on {formatNumber(totals.loggedDays)} of {plural(timeline.days.length, 'day')}</h2>
      <div className="mt-1"><LogGrid timeline={timeline} /></div>
    </section>
  );
};

/** States plainly which parts of the figure are measured and which are worked out. */
function HowItIsDrawn({ timeline }: { timeline: BodyTimeline }) {
  const { checkins, weighIns, days, goal, bodyFatIsMeasured } = timeline;
  const tapes = checkins.filter(checkin => Object.values(checkin.girths).some(Boolean));
  const inches = checkins.filter(checkin => checkin.convertedFromInches);
  const items = [
    ['Measured', `Height, ${plural(weighIns.length, 'weigh-in')}${tapes.length ? ` and ${plural(tapes.length, 'tape check-in')} (${tapes.map(checkin => formatDay(days[checkin.day])).join(', ')}), marked with circles on the curve` : ''}. The figure's volume matches your weight, and a tape around it reads your check-ins.`],
    ['Estimated', `Body fat${bodyFatIsMeasured ? ' away from the days you logged it' : ', from height, weight and age'}, and tape sizes on every other day. A quarter of each weight change is taken to be lean tissue.${goal ? ' The goal body uses the same rule.' : ''} A new check-in makes the shape more accurate.`],
    ['Lines', 'Sets count towards every muscle a lift trains. Walking, riding, running and boxing count towards the muscles they use. Strength is the middle change in estimated one-rep max.'],
    ['Floor ring', 'One tick per day for the last year. The more kinds of things you logged that day, the longer the tick.'],
    ['Not yours', 'Face, hands and overall proportions come from a generic model.'],
    ...(inches.length ? [['Read as inches', `${inches.map(checkin => `${formatDay(days[checkin.day])} was saved with a waist of ${formatNumber((checkin.girths.waist ?? 0) / 2.54, 1)} cm, so its tape sizes are treated as inches`).join('. ')}. The saved entry is unchanged.`]] : []),
  ];
  return (
    <details className="group surface-card">
      <summary className="box-border flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">How the figure is drawn<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden /></summary>
      <dl className="space-y-3 px-4 pb-4">
        {items.map(([term, text]) => <div key={term}><dt className="text-sm font-semibold">{term}</dt><dd className="type-supporting">{text}</dd></div>)}
      </dl>
    </details>
  );
}
