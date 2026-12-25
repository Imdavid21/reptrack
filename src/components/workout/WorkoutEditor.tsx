import { useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { format } from 'date-fns';
import { Plus } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useWorkoutDetails, type StoredSet, type StoredWorkout } from '@/hooks/useWorkoutDetails';
import { useWorkouts } from '@/hooks/useWorkouts';
import { exerciseOf } from '@/lib/avatar/timelineRows';
import { needConnection } from '@/lib/connection';
import { plural } from '@/lib/dataroom/format';
import { parseDateKey } from '@/lib/dateKey';
import { exerciseLibrary } from '@/lib/exerciseLibrary';
import { getCanonicalName } from '@/lib/exerciseMatching';
import { toast } from '@/lib/toast';
import { byExercise, isSameExercise } from '@/lib/workoutComparison';
import { changedDetails, problemWithDetails, readDetails, type WorkoutDetails } from '@/lib/workoutDetails';
import { EXERCISE_NAMES, LiftEditor, NewLift, UndoLine, type NewLiftForm, type SetText } from './LiftEditor';

const LIBRARY = Object.values(exerciseLibrary).flat();
const KNOWN_NAMES = [...new Set(LIBRARY.map(option => option.name))].sort();
/** Heavy lifts cost more energy than small ones. The exercise list knows which is which. */
const categoryOf = (name: string) => LIBRARY.find(option => option.name === getCanonicalName(name))?.category ?? 'accessory';
const spelledAsKnown = (name: string) => KNOWN_NAMES.find(known => known.toLowerCase() === name.toLowerCase()) ?? name;

interface WorkoutEditorProps { workout: StoredWorkout; onDone: () => void; onDeleted: () => void }

/** A stored workout with its name, times and sets open to change. */
export function WorkoutEditor({ workout, onDone, onDeleted }: WorkoutEditorProps) {
  const { addSet, saveSet, deleteSets, renameSets, settled } = useWorkoutDetails(workout.id);
  const { updateWorkout, deleteWorkout } = useWorkouts();
  const page = useRef<HTMLDivElement>(null);
  const newLift = useRef<NewLiftForm>(null);
  /** Changes on their way to the account. */
  const underway = useRef(new Set<Promise<boolean>>());
  const before = useMemo(() => readDetails(workout), [workout]);
  const [typed, setTyped] = useState<Partial<WorkoutDetails>>({});
  const [problem, setProblem] = useState<ReturnType<typeof problemWithDetails>>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [removed, setRemoved] = useState<StoredSet | null>(null);
  const [asking, setAsking] = useState<{ name: string; ids: string[] } | 'workout' | null>(null);
  const details = { ...before, ...typed };
  const lifts = useMemo(() => byExercise(workout.exercises), [workout.exercises]);
  const nextPlace = Math.max(0, ...workout.exercises.map(set => set.sort_order ?? 0)) + 1;

  const run = async (change: () => Promise<unknown>, failure: string) => {
    try { needConnection(); await change(); return true; } catch { toast.error(`${failure} Check your connection and try again.`); return false; }
  };
  /** Runs a change and says so when it did not get through. */
  const attempt = (change: () => Promise<unknown>, failure: string) => {
    const result = run(change, failure);
    underway.current.add(result);
    return result.finally(() => underway.current.delete(result));
  };

  /** Closes the editor once everything in it is saved. */
  const finish = async (event: FormEvent) => {
    event.preventDefault();
    // Leaving a set saves it, and a phone may keep the field in use when a button is tapped.
    const inUse = document.activeElement;
    if (inUse instanceof HTMLInputElement && !event.currentTarget.contains(inUse)) flushSync(() => inUse.blur());
    const wrong = page.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (wrong) { wrong.focus(); return; }
    const found = problemWithDetails(details, before);
    setProblem(found);
    if (found) return;
    setIsSaving(true);
    const changes = changedDetails(workout, details);
    const isSaved = (await Promise.all(underway.current)).every(Boolean)
      && (!newLift.current || await newLift.current.finish())
      && (!Object.keys(changes).length || await attempt(() => settled().then(() => updateWorkout({ id: workout.id, ...changes })), 'The name and times were not saved.'));
    setIsSaving(false);
    if (isSaved) onDone();
  };

  const rename = (lift: { name: string; rows: StoredSet[] }, name: string) => {
    const next = spelledAsKnown(name);
    // Renamed to another exercise of this workout, its sets are counted on from there.
    const already = lifts.find(other => other !== lift && isSameExercise(other.name, next))?.rows.length ?? 0;
    return attempt(() => renameSets(lift.rows.map((set, i) => ({ id: set.id, name: `${next} (Set ${already + i + 1})` }))), 'The exercise was not renamed.');
  };
  const addNext = (name: string, last: StoredSet, count: number) => attempt(() => addSet({
    name: `${name} (Set ${count + 1})`, category: last.category, set_kind: last.set_kind, sort_order: nextPlace, completed: Boolean(last.completed),
    target_weight: last.target_weight, target_reps: last.target_reps, actual_weight: last.actual_weight, actual_reps: last.actual_reps,
  }), 'The set was not added.');
  const addLift = (typedName: string, text: SetText) => {
    const name = spelledAsKnown(typedName);
    const count = lifts.find(lift => isSameExercise(lift.name, name))?.rows.length ?? 0;
    return attempt(() => addSet({ name: `${name} (Set ${count + 1})`, category: categoryOf(name), sort_order: nextPlace, completed: true, ...text, target_weight: text.actual_weight, target_reps: text.actual_reps }), 'The exercise was not added.');
  };
  const removeSet = async (set: StoredSet) => { if (await attempt(() => deleteSets([set.id]), 'The set was not deleted.')) setRemoved(set); };
  const undo = async () => {
    if (!removed) return;
    const { workout_id: _, ...set } = removed;
    if (await attempt(() => addSet(set), 'The set was not restored.')) setRemoved(null);
  };
  const deleteAsked = async () => {
    if (asking === 'workout') { if (await attempt(() => deleteWorkout(workout.id), 'The workout was not deleted.')) onDeleted(); }
    else if (asking) await attempt(() => deleteSets(asking.ids), 'The exercise was not deleted.');
  };

  const field = (name: keyof WorkoutDetails, label: string, props: React.ComponentProps<typeof Input>) => (
    <label className="type-caption block min-w-0">{label}
      <Input
        {...props} autoComplete="off" className="mt-1 font-normal tabular-nums text-foreground aria-[invalid=true]:border-destructive"
        aria-invalid={problem?.field === name} aria-describedby={problem?.field === name ? 'details-problem' : undefined}
        value={details[name]} onChange={event => { setTyped(current => ({ ...current, [name]: event.target.value })); setProblem(null); }}
      />
    </label>
  );

  return (
    <div ref={page}>
      <datalist id={EXERCISE_NAMES}>{KNOWN_NAMES.map(name => <option key={name} value={name} />)}</datalist>
      <form onSubmit={finish} noValidate>
        <header className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="type-page-title">Edit workout</h1>
            <p className="type-supporting mt-1">{format(parseDateKey(workout.date), 'EEEE, MMM d, yyyy')}</p>
          </div>
          <Button type="submit" className="shrink-0" disabled={isSaving}>{isSaving ? 'Saving' : 'Done'}</Button>
        </header>
        <div className="surface-card grid grid-cols-2 gap-x-2 gap-y-3 p-4 sm:grid-cols-4">
          <div className="col-span-2">{field('name', 'Name', {})}</div>
          {field('start', 'Started at', { type: 'time' })}
          {field('minutes', 'Minutes', { inputMode: 'numeric' })}
          {problem && <p id="details-problem" role="alert" className="col-span-full text-sm text-destructive">{problem.text}</p>}
        </div>
      </form>
      <section className="mt-8" aria-label="Exercises">
        <h2 className="mb-3 text-xl font-bold">Exercises</h2>
        <ul className="space-y-3 lg:columns-2 lg:gap-4 lg:space-y-4">
          {lifts.map(lift => (
            <LiftEditor
              // Not a set of it: when that one is deleted, what is being typed in the others would be lost.
              key={exerciseOf(lift.name).toLowerCase()} name={lift.name} sets={lift.rows}
              onUndo={removed && isSameExercise(removed.name, lift.name) ? undo : undefined}
              onRename={name => rename(lift, name)}
              onDelete={() => setAsking({ name: lift.name, ids: lift.rows.map(set => set.id) })}
              onAddSet={() => addNext(lift.name, lift.rows[lift.rows.length - 1], lift.rows.length)}
              onSaveSet={(set, text) => attempt(() => saveSet(set.id, text), 'The set was not saved.')}
              onDeleteSet={removeSet}
            />
          ))}
        </ul>
        {removed && !lifts.some(lift => isSameExercise(lift.name, removed.name)) && <div className="surface-card mt-3 px-4"><UndoLine label="Exercise removed with its last set" onUndo={undo} /></div>}
        <div className="mt-3">
          {isAdding
            ? <NewLift ref={newLift} onAdd={addLift} onClose={() => setIsAdding(false)} />
            : <Button type="button" variant="outline" size="lg" className="w-full" onClick={() => setIsAdding(true)}><Plus />Add exercise</Button>}
        </div>
      </section>
      <Button type="button" variant="ghost" className="mt-8 w-full text-destructive" onClick={() => setAsking('workout')}>Delete workout</Button>

      <AlertDialog open={asking !== null} onOpenChange={isOpen => { if (!isOpen) setAsking(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === 'workout' ? 'Delete this workout?' : `Delete ${asking?.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === 'workout'
                ? `${workout.day_name} on ${format(parseDateKey(workout.date), 'MMM d')} will be removed with its ${plural(workout.exercises.length, 'set')} and the energy it counted for. This cannot be undone.`
                : `Its ${plural(asking?.ids.length ?? 0, 'set')} will be removed from this workout. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={deleteAsked}>{asking === 'workout' ? 'Delete workout' : 'Delete exercise'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
