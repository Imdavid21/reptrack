import { useMemo, useState, type ReactNode } from 'react';
import { Section } from '@/components/dataroom/Section';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import type { BodyModel } from '@/lib/avatar/bodyShape';
import { createShapeTrack } from '@/lib/avatar/shapeTrack';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatNumber, sentenceCase } from '@/lib/dataroom/format';
import { sessionFill, type TrainedMuscle } from '@/lib/sessionMuscles';
import { cn } from '@/lib/utils';
import { BodyStage } from './BodyStage';
import type { RingDays } from './bodyScene';
import { BACK, FACING, FRONT } from './facing';
import { useBodyModel } from './useBodyModel';

const STAGE = 'h-[clamp(300px,42svh,400px)] lg:h-[420px]';
/** The ring stands for the whole log, which is not what this figure is about. */
const NO_RING: RingDays = { values: new Uint8Array(), monthStarts: new Uint8Array() };

const inSets = (sets: number) => { const text = formatNumber(sets, 1); return `${text} ${text === '1' ? 'set' : 'sets'}`; };

interface SessionMusclesProps {
  /** The muscle with the most sets first. */
  muscles: TrainedMuscle[];
  /** Muscles that helped in these exercises without getting a set of their own. */
  assisting: BodyRegion[];
  date: string;
}

/** The muscles a workout trained, on the body of that day and as a list. The list does not wait for the figure. */
export function SessionMuscles({ muscles, assisting, date }: SessionMusclesProps) {
  const { timeline, isLoading } = useBodyTimeline();
  const model = useBodyModel();
  const [selected, setSelected] = useState<BodyRegion | null>(null);
  const most = muscles[0].sets, chosen = muscles.find(muscle => muscle.region === selected);
  const hasFigure = timeline !== null && model.data !== undefined;

  return (
    <Section title="Muscles trained" note={hasFigure ? 'The colour is strongest where you did the most sets.' : undefined} className="mt-8">
      <div className="lg:grid lg:grid-cols-2 lg:items-center lg:gap-10">
        {timeline && model.data ? (
          <Figure timeline={timeline} model={model.data} muscles={muscles} assisting={assisting} date={date} selected={selected} onSelect={setSelected}>
            {selected && (
              <div aria-live="polite" className="absolute left-0 top-0 max-w-[8.5rem]">
                <p className="text-xl font-bold leading-6 tracking-tight tabular-nums">{chosen ? inSets(chosen.sets) : assisting.includes(selected) ? 'Assisted' : 'Not trained'}</p>
                <p className="metric-supporting">{sentenceCase(selected)}</p>
                {chosen?.exercises.slice(0, 3).map(name => <p key={name} className="metric-context mt-0.5">{name}</p>)}
              </div>
            )}
          </Figure>
        ) : (isLoading || model.isLoading) && <div role="status" aria-label="Loading the figure" className={cn('flex animate-pulse items-center justify-center', STAGE)}><div className="h-4/5 w-24 rounded-full bg-muted" /></div>}
        <ul className="mt-2 grid grid-cols-2 gap-x-5 lg:mt-0">
          {muscles.map(({ region, sets }) => {
            const isOn = selected === region;
            return (
              <li key={region} className="min-w-0">
                <button
                  type="button" aria-pressed={isOn} onClick={() => setSelected(isOn ? null : region)}
                  className={cn('-mx-2 flex min-h-11 w-[calc(100%+1rem)] flex-col justify-center rounded-xl px-2 py-1.5 text-left transition-colors', isOn ? 'bg-foreground text-background' : 'hover:bg-muted')}
                >
                  <span className="flex w-full items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium">{sentenceCase(region)}</span>
                    <span className={cn('shrink-0 text-xs font-semibold tabular-nums', !isOn && 'text-muted-foreground')}>{inSets(sets)}</span>
                  </span>
                  <span aria-hidden className={cn('mt-1.5 block h-1 w-full overflow-hidden rounded-full', isOn ? 'bg-background/25' : 'bg-foreground/10')}>
                    <span className="block h-full rounded-full" style={{ width: `${Math.round(sets / most * 100)}%`, backgroundColor: 'rgb(var(--muscle))' }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {assisting.length > 0 && <p className="mt-3 text-sm text-pretty"><span className="font-medium">Also worked:</span> <span className="text-muted-foreground">{assisting.map((region, i) => (i ? region.toLowerCase() : sentenceCase(region))).join(', ')}</span></p>}
      <p className="type-caption mt-3 text-pretty">Each set counts once, split between the muscles the exercise mainly trains.</p>
    </Section>
  );
}

interface FigureProps extends SessionMusclesProps {
  timeline: BodyTimeline;
  model: BodyModel;
  selected: BodyRegion | null;
  onSelect: (region: BodyRegion | null) => void;
  children: ReactNode;
}

function Figure({ timeline, model, muscles, assisting, date, selected, onSelect, children }: FigureProps) {
  const shape = useMemo(() => {
    const day = timeline.days.indexOf(date);
    return createShapeTrack(model, timeline).shapeAt(day < 0 ? timeline.days.length - 1 : day);
  }, [model, timeline, date]);
  const ink = useMemo(() => sessionFill(muscles, assisting), [muscles, assisting]);
  const onBack = muscles.reduce((sum, { region, sets }) => sum + (FACING[region] === BACK ? sets : -sets), 0) > 0;
  return (
    <BodyStage
      model={model} heightCm={timeline.heightCm} shape={shape} ghost={null} ghostOpacity={0} ink={ink} filled ring={NO_RING} day={0}
      facing={onBack ? BACK : FRONT} selected={selected} onSelect={onSelect} className={STAGE}
      label={`3D figure of your body with the muscles of this workout: ${muscles.map(({ region, sets }) => `${sentenceCase(region)} ${inSets(sets)}`).join(', ')}.`}
    >
      {children}
    </BodyStage>
  );
}
