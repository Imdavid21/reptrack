import { useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NothingLogged, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Section } from '@/components/dataroom/Section';
import { Segmented } from '@/components/dataroom/Segmented';
import { Button } from '@/components/ui/button';
import { useMealAutopilot } from '@/hooks/useMealAutopilot';
import { useMeals } from '@/hooks/useMeals';
import { loadState, needConnection } from '@/lib/connection';
import { formatNumber, plural } from '@/lib/dataroom/format';
import { mealSlotForHour } from '@/lib/suggestions';
import { toast } from '@/lib/toast';
import { LabError, LabPage } from './GymProfiles';

const SLOTS = [
  { value: 'breakfast', label: 'Breakfast', as: 'for breakfast' },
  { value: 'lunch', label: 'Lunch', as: 'for lunch' },
  { value: 'dinner', label: 'Dinner', as: 'for dinner' },
  { value: 'snack', label: 'Snack', as: 'as a snack' },
] as const;
type Slot = (typeof SLOTS)[number]['value'];

export default function FoodAutopilot() {
  return <LabPage title="Usual meals" note="Log something you have eaten before with one tap. The numbers are averages of your own entries."><UsualMeals /></LabPage>;
}

interface UsualMeal { label: string; count: number; calories: number; protein: number; carbs: number; fat: number }

function UsualMeals() {
  const [type, setType] = useState<Slot>(() => mealSlotForHour(new Date().getHours()));
  const query = useMealAutopilot(type), { data } = query;
  const { addMeal, meals } = useMeals();
  const [progress, setProgress] = useState<Record<string, 'saving' | 'logged'>>({});
  const mark = (key: string, step?: 'saving' | 'logged') => setProgress(({ [key]: _, ...others }) => (step ? { ...others, [key]: step } : others));
  const keyOf = (meal: UsualMeal) => `${type} ${meal.label}`;

  const log = async (option: UsualMeal) => {
    const key = keyOf(option);
    // A double tap logs a meal once.
    if (progress[key]) return;
    mark(key, 'saving');
    try {
      needConnection();
      await addMeal({ meal_type: type, food_name: option.label, calories: option.calories, protein: option.protein, carbs: option.carbs, fat: option.fat, is_confirmed: true, nutrition_source: 'saved_meal', source_metadata: { advanced_autopilot: true, derived_from_history: true } });
      mark(key, 'logged');
      window.setTimeout(() => mark(key), 2500);
    } catch {
      mark(key);
      toast.error('The meal was not logged. Check your connection and try again.');
    }
  };

  const { as } = SLOTS.find(slot => slot.value === type)!;
  const repeated = [...(data?.bundles.filter(meal => meal.items.length > 1 && meal.count > 1) ?? []), ...(data?.foods.filter(food => food.count > 1) ?? [])];
  const once = data?.foods.filter(food => food.count === 1) ?? [];
  const eaten = meals.reduce((sum, meal) => sum + Number(meal.calories || 0), 0);
  const list = (options: UsualMeal[]) => (
    <ul className="surface-card divide-y divide-border">
      {options.map(option => <li key={option.label}><MealRow meal={option} step={progress[keyOf(option)]} onLog={() => log(option)} /></li>)}
    </ul>
  );
  return (
    <>
      <div className="space-y-3">
        <Segmented label="Meal" options={SLOTS} value={type} onChange={setType} />
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="type-supporting">{[Object.values(progress).includes('logged') && 'Logged.', eaten > 0 && `${formatNumber(eaten)} kcal today`].filter(Boolean).join(' ')}</p>
          {eaten > 0 && <Link to="/app" className="-my-2.5 inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">Edit on Today<ChevronRight className="h-4 w-4" aria-hidden /></Link>}
        </div>
      </div>
      {!data ? loadState(query).error ? <LabError /> : <PageSkeleton /> : (
        <>
          {repeated.length > 0 && <Section title="Logged more than once" note={`What you had ${as} in the last 120 days, the most frequent first.`}>{list(repeated)}</Section>}
          {once.length > 0 && <Section title="Logged once" note="The latest first.">{list(once)}</Section>}
          {!data.foods.length && <NothingLogged>{`What you log ${as} appears here for the next time.`}</NothingLogged>}
        </>
      )}
    </>
  );
}

interface MealRowProps {
  meal: UsualMeal;
  /** Left out until the meal is chosen. */
  step?: 'saving' | 'logged';
  onLog: () => void;
}

function MealRow({ meal: { label, count, calories, protein }, step, onLog }: MealRowProps) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-pretty break-words text-sm font-semibold">{label}</p>
        <p className="type-caption mt-0.5 tabular-nums">{formatNumber(calories)} kcal | {formatNumber(protein)} g protein{count > 1 && ` | ${plural(count, 'time')}`}</p>
      </div>
      <Button variant={step === 'logged' ? 'secondary' : 'outline'} className="w-24 shrink-0" aria-label={`Log ${label}`} onClick={onLog}>
        {step === 'logged' ? <><Check aria-hidden />Logged</> : step === 'saving' ? 'Saving' : 'Log'}
      </Button>
    </div>
  );
}
