import { useId, type ReactNode } from 'react';
import * as Slider from '@radix-ui/react-slider';
import { addDays, format } from 'date-fns';
import { NothingLogged, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Figures } from '@/components/dataroom/Figures';
import { Row } from '@/components/dataroom/Rows';
import { Section } from '@/components/dataroom/Section';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { useEnergyModel } from '@/hooks/useEnergyModel';
import { useKeptState } from '@/hooks/useReturn';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { deficitBehind, FASTEST_LOSS, lightestHealthy, weightPlan, type WeightPlan } from '@/lib/advanced/weightPlan';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatNumber, plural } from '@/lib/dataroom/format';
import { STEADY_KG_PER_WEEK, weightChange } from '@/lib/dataroom/weight';
import { KCAL_PER_KG_BODY_MASS } from '@/lib/energyEngineV3';
import { MIN_DAILY_KCAL } from '@/lib/suggestions';
import { LabError, LabPage } from './GymProfiles';

const DEFICIT_STEP = 50;

const kg = (weight: number) => `${formatNumber(weight, 1)} kg`;
const kcal = (energy: number) => `${formatNumber(energy)} kcal`;

export default function AdvancedSimulator() {
  return <LabPage title="What if" note="Try a goal weight and a daily deficit to see how long it takes. Your goals do not change."><Simulation /></LabPage>;
}

function Simulation() {
  const { timeline, isLoading, error } = useBodyTimeline();
  const { preferences } = useUserPreferences();
  const { model, isLoading: isEstimating, hasProfileInputs } = useEnergyModel();
  const [chosenGoal, setGoal] = useKeptState<number | null>('goal', null);
  const [chosenDeficit, setDeficit] = useKeptState<number | null>('deficit', null);
  if (error) return <LabError />;
  if (isLoading || isEstimating) return <PageSkeleton />;
  if (!timeline?.weighIns.length) return <NothingLogged>Log your weight on Today and this page starts from it.</NothingLogged>;
  if (!model) return <LabError />;

  const current = timeline.weight[timeline.weight.length - 1], burned = model.personalBaseline;
  const savedGoal = timeline.goal?.weightKg ?? Math.floor(current - 4), savedDeficit = preferences?.daily_deficit_target ?? 500;
  const goal = chosenGoal ?? savedGoal, deficit = chosenDeficit ?? savedDeficit;
  const plan = weightPlan({ current, goal, deficit, burned });
  const answer = describePlan(plan, current, goal, deficit);
  return (
    <>
      <div className="space-y-6">
        <p role="status" className="sr-only">{answer}</p>
        <Section title={answer} note={goal >= current ? 'This page works out how long it takes to lose weight.' : plan.weeks !== null && `From ${kg(current)} to ${kg(goal)}, if the deficit holds every day.`}>
          {goal < current && <Figures items={[
            { label: 'to eat a day', value: kcal(plan.calories), detail: 'without exercise' },
            { label: 'lost a week', value: `${formatNumber(plan.kgPerWeek, 2)} kg`, detail: `${formatNumber(plan.kgPerWeek / current * 100, 1)}% of your weight` },
          ]} />}
        </Section>
        <div className="surface-card divide-y divide-border">
          <Choice
            label="Goal weight" value={goal} min={Math.min(savedGoal, Math.max(35, Math.floor(current - 20)))} max={Math.max(savedGoal, Math.floor(current * 2) / 2)} step={0.5} format={kg} onChange={setGoal}
            note={goal < current && `${kg(current - goal)} less than today`}
          >
            {preferences?.height_cm && goal < lightestHealthy(preferences.height_cm) && <p>At {formatNumber(preferences.height_cm)} cm, less than {kg(lightestHealthy(preferences.height_cm))} counts as underweight.</p>}
          </Choice>
          <Choice label="Daily deficit" value={deficit} min={0} max={Math.max(savedDeficit, 1000)} step={DEFICIT_STEP} format={kcal} onChange={setDeficit} note={describeRecent(timeline)}>
            {goal < current && plan.deficit < deficit && <p>This would leave less than {kcal(MIN_DAILY_KCAL)} to eat, the least the app plans for a day. The result uses a deficit of {kcal(plan.deficit)}.</p>}
            {goal < current && plan.kgPerWeek > current * FASTEST_LOSS && <p>Losing more than {formatNumber(FASTEST_LOSS * 100)}% of your weight a week tends to cost muscle. A deficit of {kcal(gentleDeficit(current))} stays below that.</p>}
          </Choice>
        </div>
      </div>
      <Section title="What this assumes">
        <ul className="surface-card divide-y divide-border">
          <li><Row title="Your weight" detail="7-day average" value={kg(current)} /></li>
          <li><Row title="Burned without exercise" detail={hasProfileInputs ? 'the app’s estimate for one day' : 'a rough estimate for one day'} value={kcal(burned)} /></li>
          <li><Row title="One kilogram" detail="of body weight, as a rule of thumb" value={kcal(KCAL_PER_KG_BODY_MASS)} /></li>
          {!hasProfileInputs && <li><Row to="/app/settings/account" title="Your height, age or sex is missing" detail="Typical values are used until you add it" /></li>}
        </ul>
        <p className="type-caption mt-3 text-pretty">Exercise adds to what you burn, so on a day with a workout you eat more for the same deficit.</p>
      </Section>
    </>
  );
}

/** The highest deficit on the slider that stays below the fastest advisable loss. */
const gentleDeficit = (current: number) => Math.floor(deficitBehind(-current * FASTEST_LOSS) / DEFICIT_STEP) * DEFICIT_STEP;

function describePlan({ deficit: possible, weeks }: WeightPlan, current: number, goal: number, deficit: number): string {
  if (goal >= current) return 'Choose a goal below your weight today';
  if (!deficit) return 'Without a deficit your weight stays the same';
  if (!possible || weeks === null) return 'There is no room for a deficit';
  const end = addDays(new Date(), weeks * 7);
  const time = weeks < 1 ? 'Less than a week' : `About ${weeks < 26 ? plural(Math.round(weeks), 'week') : plural(Math.round(weeks / 4.345), 'month')}`;
  return `${time}, around ${format(end, weeks < 43 ? 'MMM d' : 'MMM yyyy')}`;
}

/** What the weight of the last months says about the deficit there was. */
function describeRecent(timeline: BodyTimeline): string | undefined {
  const recent = weightChange(timeline, 90);
  if (!recent) return undefined;
  if (Math.abs(recent.perWeek) < STEADY_KG_PER_WEEK) return 'Your weight was steady over the last 90 days, so you ate about as much as you burned.';
  const deficit = Math.round(deficitBehind(recent.perWeek) / DEFICIT_STEP) * DEFICIT_STEP;
  return `Judging by your weight, you ate about ${kcal(Math.abs(deficit))} a day ${deficit > 0 ? 'less' : 'more'} than you burned over the last 90 days.`;
}

interface ChoiceProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  note?: ReactNode;
  onChange: (value: number) => void;
  /** What speaks against the chosen value. */
  children?: ReactNode;
}

function Choice({ label, value, min, max, step, format: read, note, onChange, children }: ChoiceProps) {
  const id = useId();
  return (
    <div className="p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span id={id} className="text-sm font-semibold">{label}</span>
        <span className="text-lg font-bold tabular-nums">{read(value)}</span>
      </div>
      <Slider.Root className="relative flex h-11 w-full touch-none select-none items-center" value={[value]} min={min} max={max} step={step} onValueChange={([next]) => onChange(next)}>
        <Slider.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary"><Slider.Range className="absolute h-full bg-primary" /></Slider.Track>
        <Slider.Thumb aria-labelledby={id} aria-valuetext={read(value)} className="block h-6 w-6 rounded-full border-2 border-primary bg-background ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" />
      </Slider.Root>
      {note && <p className="type-caption text-pretty">{note}</p>}
      <div className="text-pretty text-sm [&>p]:mt-2">{children}</div>
    </div>
  );
}
