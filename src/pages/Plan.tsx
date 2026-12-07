import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { useMeals } from '@/hooks/useMeals';
import { useSuggestions } from '@/hooks/useSuggestions';
import { mealSlotForHour, type FoodOption } from '@/lib/suggestions';
import { toast } from '@/lib/toast';

export default function Plan() {
  const { suggestions, isLoading } = useSuggestions();
  const { addMeal } = useMeals();
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  const add = async (food: FoodOption) => {
    if (adding) return;
    setAdding(food.label);
    try {
      await addMeal({
        meal_type: mealSlotForHour(new Date().getHours()),
        food_name: food.label,
        calories: Math.round(food.calories),
        protein: Math.round(food.protein),
        carbs: food.carbs ? Math.round(food.carbs) : undefined,
        fat: food.fat ? Math.round(food.fat) : undefined,
        is_confirmed: true,
        nutrition_source: 'saved_meal',
      });
      setAdded(prev => new Set(prev).add(food.label));
      toast.success(`Added ${food.label}`);
    } catch {
      toast.error('Meal was not saved. Try again.');
    } finally {
      setAdding(null);
    }
  };

  return <MainLayout>
    <div className="space-y-6 pb-8">
      <header><h1 className="type-page-title">Plan</h1><p className="type-caption mt-1">Ideas for the rest of today, based on your own logs.</p><Link to="/app/programme" className="mt-2 inline-block text-sm font-semibold underline">View your full programme</Link></header>
      {isLoading || !suggestions ? <div className="h-24 animate-pulse rounded-[20px] bg-muted" role="status" aria-label="Loading ideas" /> : <>
        <section className="rounded-[20px] border border-border bg-card p-4">
          <div className="text-lg font-semibold tabular-nums">{suggestions.headline}</div>
          <p className="type-supporting mt-1">{suggestions.note}</p>
          {suggestions.status === 'unavailable' && <Link to="/app/settings/account" className="mt-3 inline-block text-sm font-semibold underline">Open profile settings</Link>}
        </section>

        {suggestions.status === 'eat' && <section aria-labelledby="eat-heading">
          <h2 id="eat-heading" className="type-section-title mb-3">Eat</h2>
          {suggestions.foods.length ? <ul className="divide-y divide-border rounded-[20px] border border-border bg-card">
            {suggestions.foods.map(food => {
              const done = added.has(food.label);
              return <li key={food.label} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{food.label}</div>
                  <div className="type-caption tabular-nums">{Math.round(food.calories)} kcal · {Math.round(food.protein)} g protein{food.items && food.items.length > 1 ? ` · ${food.items.length} items` : ''}</div>
                </div>
                <Button size="sm" variant={done ? 'secondary' : 'default'} disabled={!!adding || done} onClick={() => void add(food)}>{done ? 'Added' : adding === food.label ? 'Adding…' : 'Add to today'}</Button>
              </li>;
            })}
          </ul> : <div className="rounded-[20px] border border-border bg-card p-4 type-caption">No saved foods fit what is left yet.</div>}
        </section>}

        {suggestions.activities.length > 0 && <section aria-labelledby="move-heading">
          <h2 id="move-heading" className="type-section-title mb-3">Move (optional)</h2>
          <ul className="divide-y divide-border rounded-[20px] border border-border bg-card">
            {suggestions.activities.map(activity => <li key={activity.kind} className="flex items-center justify-between gap-3 px-4 py-3">
              <div><div className="text-sm font-semibold">{activity.label} · {activity.minutes} min</div><div className="type-caption">{activity.personalPace ? `At your usual ${activity.paceMinPerKm} min/km` : `At a typical ${activity.paceMinPerKm} min/km`}</div></div>
              <div className="text-sm tabular-nums text-muted-foreground">≈ {activity.kcal} kcal</div>
            </li>)}
          </ul>
          <p className="type-caption mt-2">{suggestions.activityNote}</p>
        </section>}
      </>}
    </div>
  </MainLayout>;
}
