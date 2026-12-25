import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarList } from '@/components/dataroom/Bars';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { NothingLogged } from '@/components/dataroom/DataroomStates';
import { Figures } from '@/components/dataroom/Figures';
import { FoodDays, LinkedDay } from '@/components/dataroom/FoodDays';
import { MetricExplorer, type Metric } from '@/components/dataroom/MetricExplorer';
import { Row } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import type { ChartMark } from '@/components/dataroom/TimeChart';
import { useCalorieYear } from '@/hooks/useCalorieHistory';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import type { BodyTimeline, Nutrient } from '@/lib/avatar/timeline';
import { averageOf, caloriesByWeekday, energyBalance, FULL_DAY_KCAL, fullDays, recordedPart, trackOf, weekPattern, type EnergyBalance } from '@/lib/dataroom/energy';
import { capitalise, formatFixed, formatNumber, formatSigned, joinNames, plural } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';
import { LIMITS } from '@/lib/dataroom/goals';
import { comparedWith, daysWith, spanDays, sumIn, type Span } from '@/lib/dataroom/ranges';
import { KCAL_PER_KG_BODY_MASS } from '@/lib/energyEngineV3';

const EMPTY = 'Log what you eat on Today and it appears here.';
type Energy = ReturnType<typeof useCalorieYear>;

function FoodSections({ energy, ...view }: DataroomView & { energy: Energy }) {
  const { timeline, goals, span, bars, byWeek, before, period } = view;
  const { days, domains: { food } } = timeline;
  const [params, setParams] = useSearchParams();
  const linked = params.get('day');
  const burnedOn = useMemo(() => new Map(energy.data?.map(({ date, expenditure }) => [date, expenditure])), [energy.data]);
  const metrics = useMemo(() => foodMetrics({ timeline, goals, span, bars, byWeek, before, period }), [timeline, goals, span, bars, byWeek, before, period]);
  if (!daysWith(food.counts, { from: 0, to: days.length - 1 })) return <NothingLogged>{EMPTY}</NothingLogged>;

  const others = <OtherNutrients {...view} />;
  return (
    <>
      {linked && <LinkedDay timeline={timeline} burnedOn={burnedOn} date={linked} onClose={() => setParams({}, { replace: true })} />}
      <div>
        <MetricExplorer days={days} span={span} metrics={metrics} />
        <p className="type-caption mt-4 text-pretty">{describeAverages(timeline, span)}</p>
      </div>
      {daysWith(food.counts, span) > 0 && (
        <Columns>
          <div className="space-y-10">
            <Balance {...view} energy={energy} />
            <Weekdays {...view} />
            {/* Beside the weekdays of a longer range, the other column has the room. */}
            {!byWeek && others}
          </div>
          <div className="space-y-10">
            {byWeek && others}
            <FoodDays timeline={timeline} span={span} burnedOn={burnedOn} />
          </div>
        </Columns>
      )}
    </>
  );
}

const TILES = [
  // Four digits and their unit would not fit a tile on a narrow phone.
  { label: 'Calories', what: 'calories', unit: undefined, digits: 0 },
  { label: 'Protein', what: 'protein', unit: 'g', digits: 0 },
  { label: 'Carbs', what: 'carbs', unit: 'g', digits: 0 },
  { label: 'Fat', what: 'fat', unit: 'g', digits: 0 },
  { label: 'Fibre', what: 'fibre', unit: 'g', digits: 0 },
  { label: 'Water', what: 'water', unit: 'L', digits: 1 },
] as const;
/** Share of the calorie goal by which a day may miss it. */
const NEAR_GOAL = 0.1;

function foodMetrics({ timeline, goals, span, bars, byWeek, before, period }: DataroomView): Metric[] {
  const { food } = timeline.domains, today = timeline.days.length - 1;
  return TILES.map(({ label, what, unit, digits }) => {
    const goal = what === 'calories' ? goals.calories : what === 'water' ? goals.waterLitres : goals.nutrients[what];
    const track = trackOf(timeline, what), average = averageOf(track, span), earlier = before && averageOf(track, before);

    /** Why a bar is missing although something was logged. */
    const gap = (bar: Span) => {
      const foods = sumIn(food.counts, bar), withValue = what === 'calories' || what === 'water' ? foods : sumIn(timeline.nutrients[what].meals, bar);
      if (what === 'water' || !foods) return undefined;
      return withValue < foods ? `${withValue} of ${foods} foods have a value` : 'no day with a full log';
    };
    const marks = bars.map((bar): ChartMark => {
      if (byWeek) {
        const { value, days } = averageOf(track, bar);
        return { ...bar, value, note: value === null ? gap(bar) : `average of ${plural(days, 'day')}` };
      }
      const day = bar.from;
      if (!track.known[day]) return { ...bar, value: null, note: gap(bar) };
      return { ...bar, value: track.amounts[day], note: day === today ? 'so far today' : track.complete[day] ? undefined : 'not a full log' };
    });

    const recorded = average.value === null && what !== 'calories' && what !== 'water' && daysWith(fullDays(timeline), span) ? recordedPart(timeline, what, span) : null;
    const summarise = () => {
      if (average.value === null) {
        if (what === 'water') return 'No water logged on a day that is over.';
        return recorded && what !== 'calories' ? describeRecorded(recorded, what) : 'No day with a full log yet.';
      }
      const covered = plural(average.days, 'day');
      // A few days of an earlier period do not stand for it.
      const compared = before && earlier && earlier.days >= spanDays(before) / 3 ? comparedWith(average.value, earlier.value, period) : null;
      if (compared) return `${capitalise(compared)} | ${covered}`;
      if (!goal || what === 'carbs' || what === 'fat') return `Average of ${covered}`;
      const isMet = (amount: number) => (what === 'calories' ? Math.abs(amount / goal - 1) <= NEAR_GOAL : amount >= goal);
      const met = daysWith(track.known.map((isKnown, day) => Number(isKnown && track.complete[day] && isMet(track.amounts[day]))), span);
      return `${what === 'calories' ? 'Within 10% of the goal' : 'Goal reached'} on ${met} of ${covered}`;
    };

    return {
      label, unit, goal, marks, value: average.value, format: value => (digits ? formatFixed(value, digits) : formatNumber(value)),
      unknown: recorded?.share ? 'Unknown' : undefined,
      context: recorded?.share ? `${inTen(recorded.share)} of 10 foods have it` : goal ? `goal ${formatNumber(goal, digits)}${unit ? ` ${unit}` : ''}` : undefined,
      chart: `${label} a day${byWeek ? ', by week' : ''}`,
      summary: summarise(),
    };
  });
}

/** A share of the foods as a number out of ten. Neither none nor all, because it is about some of them. */
const inTen = (share: number) => Math.min(9, Math.max(1, Math.round(share * 10)));

function describeRecorded({ share, atLeast }: ReturnType<typeof recordedPart>, nutrient: Nutrient): string {
  if (!share) return `No food has a ${nutrient} value.`;
  const ofTen = inTen(share);
  return `Only ${ofTen} of 10 foods ${ofTen === 1 ? 'has' : 'have'} a ${nutrient} value. They alone add up to ${formatNumber(atLeast)} g a day.`;
}

function describeAverages(timeline: BodyTimeline, span: Span): string {
  const full = daysWith(fullDays(timeline), span), rule = `a full log: at least ${formatNumber(FULL_DAY_KCAL)} kcal, and never today.`;
  return full ? `Averages cover the ${full} of ${spanDays(span)} days with ${rule} Water covers every day with a drink.` : `An average needs a day with ${rule}`;
}

function Balance({ timeline, goals, span, energy }: DataroomView & { energy: Energy }) {
  const { preferences } = useUserPreferences();
  const balance = useMemo(() => energy.data && energyBalance(energy.data, timeline, span), [energy.data, timeline, span]);
  const title = 'Eaten against burned';
  if (balance === null) return <Section title={title} note="It takes a few days with a full log to set what you ate against what you burned.">{null}</Section>;
  if (!balance) {
    return (
      <Section title={title}>
        {energy.error ? (
          <div className="surface-card p-4">
            <p className="type-supporting">What you burned could not be loaded. Check the connection, then try again.</p>
            <button type="button" onClick={() => energy.refetch()} className="btn-brutalist mt-3">Try again</button>
          </div>
        ) : <div role="status" aria-label="Loading what you burned" className="h-80 animate-pulse rounded-2xl bg-muted/70" />}
      </Section>
    );
  }
  const { eaten, burned, difference, weight } = balance;
  const plan = preferences?.deficit_mode_enabled && Number(preferences.daily_deficit_target) ? -Math.abs(Number(preferences.daily_deficit_target)) : null;
  const byGoal = goals.calories === null ? null : goals.calories - burned;
  return (
    <Section title={title} note={`Averages of ${plural(balance.fullDays, 'full day')}. Burned is an estimate for rest and activity together.`}>
      <div className="space-y-3">
        <Figures items={[
          { label: 'Eaten', value: formatNumber(eaten), detail: 'kcal a day' },
          { label: 'Burned', value: formatNumber(burned), detail: 'kcal a day' },
          { label: 'Difference', value: formatSigned(difference, 0), detail: plan === null ? 'kcal a day' : `goal ${formatSigned(plan, 0)}` },
        ]} />
        {plan !== null && byGoal !== null && Math.abs(byGoal - plan) > GOALS_APART && (
          <p className="type-supporting text-pretty">Your two goals do not match. Eating {formatNumber(byGoal + burned)} kcal puts you {formatNumber(Math.abs(byGoal))} a day {byGoal < 0 ? 'below' : 'above'} what you burn, not {formatNumber(Math.abs(plan))}{byGoal < 0 ? '' : ' below it'}.</p>
        )}
        {weight && (
          <div className="surface-card divide-y divide-border">
            <Row title="Weight change by the log" detail={`${weight.days} days of ${formatSigned(difference, 0)}, ${formatNumber(KCAL_PER_KG_BODY_MASS)} kcal per kg`} value={`${formatSigned(weight.paperKg, 1)} kg`} />
            <Row title="Weight change on the scale" detail={`${dayLabel(timeline.days, balance.span.from)} to ${dayLabel(timeline.days, balance.span.to)}, 7-day average`} value={`${formatSigned(weight.scaleKg, 1)} kg`} />
          </div>
        )}
        <p className="type-supporting text-pretty">{describeBalance(balance)}</p>
      </div>
    </Section>
  );
}

/** kcal a day by which the two goals may miss each other before it is worth a word. */
const GOALS_APART = 200;

/** Kilos by which log and scale may differ before it means something. Water alone moves weight by one or two. */
const SCALE_ERROR_KG = 2;
/** From here on, that error is small against what is eaten in a day. */
const LONG_DAYS = 56;

function describeBalance({ obstacle, weight, span, fullDays: full }: EnergyBalance): string {
  if (!weight) {
    return {
      time: 'It takes at least 3 weeks of logs to check this against the scale. In less time, water moves weight more than food does.',
      weighIns: 'A weigh-in near the first and the last of these days would show whether the scale agrees.',
      logs: `Only ${full} of ${spanDays(span)} days have a full log, too few to check this against the scale.`,
    }[obstacle ?? 'time'];
  }
  const apart = weight.paperKg - weight.scaleKg;
  if (Math.abs(apart) < SCALE_ERROR_KG) {
    return weight.days < LONG_DAYS
      ? 'Water alone can make up this gap within a few weeks. A longer range tells more.'
      : 'The two fit, so the food log and the burn estimate are close to what your body does.';
  }
  const gap = formatNumber(Math.round(Math.abs(apart) * KCAL_PER_KG_BODY_MASS / weight.days / 10) * 10);
  const [cause, moves] = apart < 0
    ? ['some food is missing from the log, or the burn estimate is too high', 'rises']
    : ['portions are smaller than noted, or the burn estimate is too low', 'falls'];
  return `The log and the scale are about ${gap} kcal a day apart. Either ${cause}. To find out, eat as usual and weigh and log all of it for four weeks. If your average ${moves} by about that much, it was the log.`;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Days needed of each weekday before they can be compared. */
const ENOUGH_WEEKS = 4;

function Weekdays({ timeline, goals, span }: DataroomView) {
  const byWeekday = useMemo(() => caloriesByWeekday(timeline, span), [timeline, span]);
  if (byWeekday.some(values => values.length < ENOUGH_WEEKS)) return null;
  return (
    <Section title="By weekday" note={describeWeek(byWeekday)}>
      <div className="surface-card px-4 py-3">
        <BarList label="Average calories by weekday" bars={byWeekday.map((values, weekday) => {
          const average = values.reduce((sum, value) => sum + value, 0) / values.length;
          return { label: WEEKDAYS[weekday], value: average, text: formatNumber(average), target: goals.calories ?? undefined };
        })} />
      </div>
      <p className="type-caption mt-3 text-pretty">Average kcal of full days.{goals.calories && ` The line marks your goal of ${formatNumber(goals.calories)}.`}</p>
    </Section>
  );
}

function describeWeek(byWeekday: number[][]): string {
  const pattern = weekPattern(byWeekday);
  if (!pattern) return 'No part of the week stands out.';
  const { weekdays, difference } = pattern, names = weekdays.map(weekday => WEEKDAYS[weekday]);
  const isWeekend = weekdays.join() === '5,6';
  const when = isWeekend ? 'On weekends' : names.length > 2 ? `From ${names[0]} to ${names.at(-1)}` : `On ${joinNames(names.map(name => `${name}s`))}`;
  return `${when} about ${formatNumber(Math.round(Math.abs(difference) / 10) * 10)} kcal a day ${difference > 0 ? 'more' : 'less'} than on ${isWeekend ? 'weekdays' : 'other days'}.`;
}

const OTHERS = [['sugar', 'g'], ['sodium', 'mg'], ['potassium', 'mg'], ['caffeine', 'mg']] as const;

function OtherNutrients({ timeline, goals, span }: DataroomView) {
  const read = OTHERS.map(([nutrient, unit]) => {
    const { value, days } = averageOf(trackOf(timeline, nutrient), span), { atLeast } = recordedPart(timeline, nutrient, span);
    const goal = goals.nutrients[nutrient], isLimit = LIMITS.has(nutrient);
    // Foods without a value can only add to an amount, so one that is already past its limit is certain.
    const isLeast = value === null && isLimit && goal !== null && atLeast > goal;
    return { nutrient, unit, goal: goal && `${isLimit ? 'limit' : 'goal'} ${formatNumber(goal)} ${unit}`, days, isLeast, value: isLeast ? atLeast : value };
  });
  const missing = read.filter(item => item.value === null).map(item => item.nutrient);
  if (missing.length === read.length) return null;
  return (
    <Section title="Other nutrients" note={missing.length > 0 && `Not enough foods record ${joinNames(missing)} to show an average.`}>
      <div className="surface-card divide-y divide-border">
        {read.map(({ nutrient, unit, goal, days, isLeast, value }) => value !== null && (
          <Row
            key={nutrient}
            title={capitalise(nutrient)}
            detail={[goal, isLeast ? 'some foods have no value' : plural(days, 'day')].filter(Boolean).join(' | ')}
            value={`${isLeast ? 'at least ' : ''}${formatNumber(value)} ${unit}`}
            valueDetail="a day"
          />
        ))}
      </div>
    </Section>
  );
}

export default function DataroomNutrition() {
  const energy = useCalorieYear();
  return <DataroomPage title="Food" empty={EMPTY}>{view => <FoodSections {...view} energy={energy} />}</DataroomPage>;
}
