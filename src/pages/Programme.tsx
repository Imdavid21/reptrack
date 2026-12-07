import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useProgrammeHistory } from '@/hooks/useProgrammeHistory';
import { useUserPreferences } from '@/hooks/useUserPreferences';
import { CONDITIONING_OPTIONS, PPL_PROGRAM, type PrescriptionExercise } from '@/lib/adaptivePpl';
import { baselineFor, LIFTING_ORDER, MILESTONE_LIFTS, milestoneTarget, PHASES, WEEK_SCHEDULE, weeklySets } from '@/lib/programmeDetail';
import { localDateKey } from '@/lib/dateKey';

const PREP_PHASES = new Set(['mobility', 'activation', 'warmup', 'cooldown']);
const kg = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)} kg`;
const shortDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export default function Programme() {
  const { sets, bodyweight, isLoading } = useProgrammeHistory();
  const { preferences } = useUserPreferences();
  const [open, setOpen] = useState<string | null>(LIFTING_ORDER[0]);
  const today = localDateKey();

  const baselines = useMemo(() => {
    const map = new Map<string, ReturnType<typeof baselineFor>>();
    for (const key of LIFTING_ORDER) for (const exercise of PPL_PROGRAM[key].exercises) {
      if (!PREP_PHASES.has(exercise.phase)) map.set(`${key}:${exercise.name}`, baselineFor(exercise, sets, bodyweight, today));
    }
    return map;
  }, [sets, bodyweight, today]);

  const volume = useMemo(() => Object.entries(weeklySets()).sort((a, b) => b[1] - a[1]), []);
  const milestones = useMemo(() => MILESTONE_LIFTS.map(name => {
    const entry = [...baselines.entries()].find(([id]) => id.endsWith(`:${name}`));
    const start = entry?.[1].startKg ?? null;
    return { name, start, target: milestoneTarget(start, name), bodyweightBasis: entry?.[1].basis === 'bodyweight' };
  }), [baselines]);

  const render = (key: string, exercise: PrescriptionExercise) => {
    const base = baselines.get(`${key}:${exercise.name}`);
    const timed = exercise.timed;
    return <li key={exercise.name} className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold">{exercise.name}</div>
          <div className="type-caption tabular-nums">{exercise.sets} × {exercise.reps}{exercise.rir ? ` · ${exercise.rir} RIR` : ''}{exercise.rest ? ` · rest ${Math.round(exercise.rest / 60 * 10) / 10} min` : ''}{exercise.focus ? ` · ${exercise.focus}` : ''}</div>
        </div>
        {base?.startKg != null && <div className="shrink-0 text-right"><div className="text-sm font-semibold tabular-nums">{base.basis === 'bodyweight' ? `+${kg(base.startKg)}` : kg(base.startKg)}</div><div className="type-caption">start</div></div>}
      </div>
      {!timed && base && <p className="type-caption mt-1">{base.last ? `Last: ${kg(base.last.weight)} × ${base.last.reps} (${shortDate(base.last.date)}). ` : ''}{base.note}</p>}
      {exercise.progression && <p className="type-caption mt-1">Progress: {exercise.progression}</p>}
      {exercise.substitutions?.length ? <p className="type-caption mt-1">Swap: {exercise.substitutions.join(' · ')}</p> : null}
    </li>;
  };

  const conditioning = CONDITIONING_OPTIONS.boxing_skipping;
  return <MainLayout showBack backTo="/app/plan">
    <div className="space-y-6 pb-8">
      <header>
        <h1 className="type-page-title">Your programme</h1>
        <p className="type-caption mt-1">Boxer's upper-bias split. Starting loads come from your own logged sets{isLoading ? ' (loading…)' : ''}.</p>
      </header>

      <section className="rounded-[20px] border border-border bg-card p-4">
        <div className="type-eyebrow">The goal</div>
        <p className="mt-1 text-sm">Lean, powerful boxer, not a bodybuilder. Bodyweight {bodyweight ? kg(bodyweight) : 'now'} → {preferences?.weight_goal ?? 66.5} kg over 12 weeks, about {preferences?.daily_calorie_goal ?? 2000} kcal and {preferences?.daily_protein_goal ?? 180} g protein a day.</p>
      </section>

      <section aria-labelledby="week-heading">
        <h2 id="week-heading" className="type-section-title mb-3">The week</h2>
        <ul className="divide-y divide-border rounded-[20px] border border-border bg-card">
          {WEEK_SCHEDULE.map(item => <li key={item.day} className="flex items-center justify-between px-4 py-2.5 text-sm"><span className="font-semibold">{item.day}</span><span className="text-muted-foreground">{item.label}</span></li>)}
        </ul>
        <p className="type-caption mt-2">The app rotates sessions by what you finished last, so a missed day shifts the week instead of skipping a session.</p>
      </section>

      <section aria-labelledby="sessions-heading">
        <h2 id="sessions-heading" className="type-section-title mb-3">Sessions</h2>
        <div className="space-y-3">
          {LIFTING_ORDER.map((key, index) => {
            const session = PPL_PROGRAM[key];
            const working = session.exercises.filter(exercise => !PREP_PHASES.has(exercise.phase));
            const isOpen = open === key;
            return <div key={key} className="rounded-[20px] border border-border bg-card">
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                <div><div className="type-eyebrow">Day {index + 1} · about {session.duration} min</div><div className="text-base font-semibold">{session.name}</div><div className="type-caption">{session.objective}</div></div>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {isOpen && <ul className="divide-y divide-border border-t border-border">{working.map(exercise => render(key, exercise))}</ul>}
            </div>;
          })}
          <div className="rounded-[20px] border border-border bg-card p-4">
            <div className="type-eyebrow">Day 6 · about {conditioning.duration} min</div>
            <div className="text-base font-semibold">{conditioning.name}</div>
            <p className="type-caption">{conditioning.objective}. Log it from Today as Boxing or Other so the energy totals count it.</p>
            <ul className="mt-2 space-y-1">{conditioning.exercises.map(exercise => <li key={exercise.name} className="text-sm">{exercise.name} <span className="text-muted-foreground">· {exercise.sets} × {exercise.reps}</span></li>)}</ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="volume-heading">
        <h2 id="volume-heading" className="type-section-title mb-3">Hard sets per week</h2>
        <ul className="divide-y divide-border rounded-[20px] border border-border bg-card">
          {volume.map(([group, count]) => <li key={group} className="flex items-center justify-between px-4 py-2.5 text-sm"><span>{group}</span><span className="tabular-nums font-semibold">{count}</span></li>)}
        </ul>
        <p className="type-caption mt-2">Upper body carries most of the volume. Legs stay moderate because boxing and skipping already train them.</p>
      </section>

      <section aria-labelledby="milestones-heading">
        <h2 id="milestones-heading" className="type-section-title mb-3">12-week milestones</h2>
        <ul className="divide-y divide-border rounded-[20px] border border-border bg-card">
          {milestones.map(item => <li key={item.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span>{item.name}</span>
            <span className="tabular-nums text-muted-foreground">{item.start == null ? 'Set a baseline' : `${item.bodyweightBasis ? '+' : ''}${kg(item.start)} → ${item.bodyweightBasis ? '+' : ''}${kg(item.target ?? item.start)}`}</span>
          </li>)}
        </ul>
        <p className="type-caption mt-2">Targets are about +10% on your starting load, a realistic gain while cutting.</p>
      </section>

      <section aria-labelledby="phases-heading">
        <h2 id="phases-heading" className="type-section-title mb-3">The 12 weeks</h2>
        <ul className="divide-y divide-border rounded-[20px] border border-border bg-card">
          {PHASES.map(phase => <li key={phase.name} className="px-4 py-3"><div className="text-sm font-semibold">{phase.weeks} · {phase.name}</div><p className="type-caption mt-1">{phase.detail}</p></li>)}
        </ul>
      </section>

      <Link to="/app/train" className="block rounded-2xl bg-foreground py-4 text-center text-sm font-semibold text-background">Start next session</Link>
    </div>
  </MainLayout>;
}
