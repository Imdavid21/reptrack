import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useDayMeals } from '@/hooks/useDayMeals';
import { useKeptState } from '@/hooks/useReturn';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { fullDays, trackOf } from '@/lib/dataroom/energy';
import { formatDay, formatNumber, formatSigned, plural } from '@/lib/dataroom/format';
import { formatSpan, type Span } from '@/lib/dataroom/ranges';
import { OpenRow, RowList } from './Rows';
import { Section } from './Section';

const MEALS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
const MACROS = [['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat'], ['fibre', 'Fibre']] as const;

interface FoodProps {
  timeline: BodyTimeline;
  /** Estimated kcal burned by date. */
  burnedOn: Map<string, number>;
}

const isToday = ({ days }: BodyTimeline, day: number) => day === days.length - 1;
const nameDay = (timeline: BodyTimeline, day: number) => (isToday(timeline, day) ? 'Today' : formatSpan(timeline.days, { from: day, to: day }));

/** Every day with food in the range, newest first. A day opens in place to show what was eaten. */
export function FoodDays({ span, ...food }: FoodProps & { span: Span }) {
  const { timeline } = food;
  const { counts, amounts } = timeline.domains.food;
  const [open, setOpen] = useKeptState<string[]>('open days', []);
  const items = timeline.days.map((_, day) => day).filter(day => day >= span.from && day <= span.to && counts[day]).reverse();
  if (!items.length) return null;
  const full = fullDays(timeline), protein = trackOf(timeline, 'protein');
  return (
    <Section title="Days">
      <RowList name="days" items={items} keyOf={day => timeline.days[day]} initial={7}>
        {day => {
          const date = timeline.days[day], isOpen = open.includes(date);
          return (
            <OpenRow
              title={nameDay(timeline, day)}
              detail={`${plural(counts[day], 'food')}${isToday(timeline, day) ? ' so far' : full[day] ? '' : ' | not a full log'}`}
              value={`${formatNumber(amounts[day])} kcal`}
              valueDetail={protein.known[day] ? `${formatNumber(protein.amounts[day])} g protein` : undefined}
              open={isOpen}
              onToggle={() => setOpen(isOpen ? open.filter(item => item !== date) : [...open, date])}
            >
              <DayFood {...food} day={day} />
            </OpenRow>
          );
        }}
      </RowList>
    </Section>
  );
}

/** The day another page linked to. It stands on its own, so it is seen at once and whatever the range. */
export function LinkedDay({ date, onClose, ...food }: FoodProps & { date: string; onClose: () => void }) {
  const { timeline } = food;
  const { counts, amounts } = timeline.domains.food;
  const day = timeline.days.indexOf(date);
  if (day < 0) return null;
  return (
    <Section
      title={nameDay(timeline, day)}
      note={counts[day] ? `${formatNumber(amounts[day])} kcal in ${plural(counts[day], 'food')}` : 'No food is logged on this day.'}
      action={{ label: 'Close', onClick: onClose }}
    >
      {counts[day] > 0 && <div className="surface-card overflow-hidden"><DayFood {...food} day={day} /></div>}
    </Section>
  );
}

/** What was eaten on a day, meal by meal. */
function DayFood({ timeline, burnedOn, day }: FoodProps & { day: number }) {
  const date = timeline.days[day], burned = burnedOn.get(date);
  const { data: foods, error, refetch } = useDayMeals(date);
  const macros = MACROS.map(([nutrient, label]) => {
    const { known, amounts } = trackOf(timeline, nutrient);
    return { label, grams: known[day] ? amounts[day] : null };
  }).filter(({ label, grams }) => grams !== null || label !== 'Fibre');
  return (
    <div className="text-sm">
      <div className="px-4 pt-3">
        <dl className="grid auto-cols-fr grid-flow-col gap-3">
          {macros.map(({ label, grams }) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="type-caption">{label}</dt>
              <dd className="text-base font-semibold tabular-nums">{grams === null ? 'No data' : `${formatNumber(grams)} g`}</dd>
            </div>
          ))}
        </dl>
        {burned !== undefined && fullDays(timeline)[day] === 1 && (
          <p className="type-supporting mt-2 tabular-nums">Burned about {formatNumber(burned)} kcal, a difference of {formatSigned(Math.round(timeline.domains.food.amounts[day]) - burned, 0)}</p>
        )}
        {foods
          ? <Foods foods={foods} />
          : error
            ? <p className="py-4">The foods of this day could not be loaded. <button type="button" onClick={() => refetch()} className="min-h-11 font-semibold underline underline-offset-4">Try again</button></p>
            : <div role="status" aria-label="Loading the foods" className="my-3 animate-pulse rounded-xl bg-muted" style={{ height: `${Math.min(8, timeline.domains.food.counts[day] + 1) * 2.25}rem` }} />}
      </div>
      <Link to="/app" className="mt-2 flex min-h-12 items-center gap-3 border-t border-border px-4 py-2 transition-colors hover:bg-muted/50">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Change it on Today</span>
          {!isToday(timeline, day) && <span className="type-caption block">Choose {formatDay(date)} at the top there.</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </div>
  );
}

type Food = NonNullable<ReturnType<typeof useDayMeals>['data']>[number];

function Foods({ foods }: { foods: Food[] }) {
  const name = 'break-words px-0 text-left', cell = 'whitespace-nowrap pl-3 pr-0 text-right tabular-nums';
  const show = (value: number | null, unit = '') => (value === null ? '–' : `${formatNumber(value)}${unit}`);
  const total = (items: Food[], key: 'calories' | 'protein') => items.reduce<number | null>((sum, item) => (item[key] === null ? sum : (sum ?? 0) + item[key]), null);
  return (
    <table className="mt-3 w-full">
      <thead className="type-caption border-b border-border">
        <tr>
          <th scope="col" className={`${name} pb-1.5 font-medium`}>Food</th>
          <th scope="col" className={`${cell} pb-1.5 font-medium`}>kcal</th>
          <th scope="col" className={`${cell} pb-1.5 font-medium`}>Protein</th>
        </tr>
      </thead>
      {Object.entries(MEALS).map(([type, label]) => {
        const items = foods.filter(food => food.meal_type === type);
        return items.length > 0 && (
          <tbody key={type}>
            <tr className="font-semibold">
              <th scope="rowgroup" className={`${name} pb-1 pt-3`}>{label}</th>
              <td className={`${cell} pb-1 pt-3`}>{show(total(items, 'calories'))}</td>
              <td className={`${cell} pb-1 pt-3`}>{show(total(items, 'protein'), ' g')}</td>
            </tr>
            {items.map(food => (
              <tr key={food.id} className="align-top text-muted-foreground">
                <th scope="row" className={`${name} py-1 font-normal`}>{food.food_name || food.ai_detected_food || 'Unnamed food'}</th>
                <td className={`${cell} py-1`}>{show(food.calories)}</td>
                <td className={`${cell} py-1`}>{show(food.protein, ' g')}</td>
              </tr>
            ))}
          </tbody>
        );
      })}
    </table>
  );
}
