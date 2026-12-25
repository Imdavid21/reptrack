import { forwardRef, useImperativeHandle, useRef, useState, type FocusEvent, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { StoredSet } from '@/hooks/useWorkoutDetails';
import { liftKind, type LiftKind } from '@/lib/avatar/timeline';
import { getBodyPart } from '@/lib/exerciseClassification';
import { cn } from '@/lib/utils';
import { readSet } from '@/lib/workoutComparison';

/** Lists the exercises that are known already, so a name is not misspelled into a new one. */
export const EXERCISE_NAMES = 'exercise-names';

/** What a set says, as it is stored. */
export type SetText = Pick<StoredSet, 'actual_weight' | 'actual_reps'>;
interface Typed { weight: string; reps: string }

const LOAD_LABELS: Record<LiftKind, string> = { weight: 'Weight (kg)', added: 'Added weight (kg)', reps: 'Added weight (kg)', assisted: 'Help (kg)', timed: 'Weight (kg)' };
const countLabel = (kind: LiftKind) => (kind === 'timed' ? 'Seconds' : 'Reps');

const clean = (text: string) => text.trim().replace(',', '.');
/** Holds are stored with their unit, the way the workout logger writes them. */
const asStored = (kind: LiftKind, { weight, reps }: Typed): SetText => ({ actual_weight: clean(weight), actual_reps: `${clean(reps)}${kind === 'timed' ? 's' : ''}` });

function problemWith(kind: LiftKind, { weight, reps }: Typed): { field: keyof Typed; text: string } | null {
  if (!(Number(clean(reps)) > 0)) return { field: 'reps', text: kind === 'timed' ? 'Enter how many seconds you held it.' : 'Enter how many reps you did.' };
  const isSetting = Boolean(readSet({ actual_weight: weight.trim(), actual_reps: null }).setting);
  if (!isSetting && !(Number(clean(weight)) >= 0)) return { field: 'weight', text: 'Enter the weight as a number, or leave it empty.' };
  return null;
}

/** The numbers of a stored set, without what else its text says. */
function numbersOf(set: SetText): Typed {
  const { weight, reps, setting } = readSet(set);
  return { weight: setting ?? (weight ? String(weight) : ''), reps: reps ? String(reps) : '' };
}

/** A change that a button starts. The button waits for it, or a second tap would make the change twice. */
function useOneAtATime(change: () => Promise<unknown>): [isBusy: boolean, start: () => void] {
  const [isBusy, setIsBusy] = useState(false);
  return [isBusy, () => { setIsBusy(true); void change().finally(() => setIsBusy(false)); }];
}

interface LiftEditorProps {
  name: string;
  sets: StoredSet[];
  /** Offered where a set was just removed. */
  onUndo?: () => Promise<unknown>;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => void;
  onAddSet: () => Promise<unknown>;
  onSaveSet: (set: StoredSet, text: SetText) => Promise<boolean>;
  onDeleteSet: (set: StoredSet) => Promise<unknown>;
}

/** One exercise of a workout with everything about it open to change. Sets are saved as soon as their row is left. */
export function LiftEditor({ name, sets, onUndo, onRename, onDelete, onAddSet, onSaveSet, onDeleteSet }: LiftEditorProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [isAdding, addSet] = useOneAtATime(onAddSet);
  const kind = liftKind(name);
  const hasLoad = kind !== 'timed' || sets.some(set => readSet(set).weight > 0);
  const columns = cn('-mr-3 grid gap-x-2', hasLoad ? 'grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem]' : 'grid-cols-[1.25rem_minmax(0,1fr)_2.75rem]');

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    const next = renaming?.trim();
    if (!next || next === name || await onRename(next)) setRenaming(null);
  };

  return (
    <li className="surface-card break-inside-avoid p-4">
      {renaming !== null ? (
        <form onSubmit={rename} className="mb-2 flex items-center gap-1">
          <Input autoFocus autoComplete="off" list={EXERCISE_NAMES} aria-label={`New name for ${name}`} value={renaming} onChange={event => setRenaming(event.target.value)} />
          <Button type="submit" size="icon" variant="ghost" className="shrink-0" aria-label="Save the new name"><Check /></Button>
          <Button type="button" size="icon" variant="ghost" className="-mr-3 shrink-0 text-muted-foreground" aria-label="Keep the old name" onClick={() => setRenaming(null)}><X /></Button>
        </form>
      ) : (
        <div className="flex min-h-11 items-center">
          <h3 className="min-w-0 flex-1 text-base font-semibold leading-snug">{name}</h3>
          <Button type="button" size="icon" variant="ghost" className="shrink-0 text-muted-foreground" aria-label={`Rename ${name}`} onClick={() => setRenaming(name)}><Pencil /></Button>
          <Button type="button" size="icon" variant="ghost" className="-mr-3 shrink-0 text-muted-foreground" aria-label={`Delete ${name}`} onClick={onDelete}><Trash2 /></Button>
        </div>
      )}
      <div className={cn('type-caption mt-1', columns)} aria-hidden>
        <span />
        {hasLoad && <span>{LOAD_LABELS[kind]}</span>}
        <span>{countLabel(kind)}</span>
      </div>
      <ol>
        {sets.map((set, i) => (
          <SetRow key={set.id} set={set} kind={kind} hasLoad={hasLoad} columns={columns} place={i + 1} of={name} onSave={text => onSaveSet(set, text)} onDelete={() => onDeleteSet(set)} />
        ))}
      </ol>
      {onUndo && <UndoLine label="Set removed" onUndo={onUndo} />}
      <Button type="button" variant="ghost" className="-mb-2 -ml-3 mt-1 px-3 text-muted-foreground" disabled={isAdding} onClick={addSet}><Plus />{isAdding ? 'Adding' : 'Add set'}</Button>
    </li>
  );
}

export function UndoLine({ label, onUndo }: { label: string; onUndo: () => Promise<unknown> }) {
  const [isBusy, undo] = useOneAtATime(onUndo);
  return (
    <p role="status" className="flex min-h-11 items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Button type="button" variant="ghost" className="-mr-3 px-3" disabled={isBusy} onClick={undo}>{isBusy ? 'Restoring' : 'Undo'}</Button>
    </p>
  );
}

interface SetRowProps { set: StoredSet; kind: LiftKind; hasLoad: boolean; columns: string; place: number; of: string; onSave: (text: SetText) => Promise<boolean>; onDelete: () => Promise<unknown> }

function SetRow({ set, kind, hasLoad, columns, place, of, onSave, onDelete }: SetRowProps) {
  const stored = numbersOf(set);
  const planned = numbersOf({ actual_weight: set.target_weight, actual_reps: set.target_reps });
  const [typed, setTyped] = useState<Partial<Typed>>({});
  const [saved, setSaved] = useState(stored);
  const [problem, setProblem] = useState<ReturnType<typeof problemWith>>(null);
  const [isLost, setIsLost] = useState(false);
  const [isDeleting, remove] = useOneAtATime(onDelete);
  const shown = { ...stored, ...typed };

  const save = async () => {
    setIsLost(false);
    if (shown.weight === saved.weight && shown.reps === saved.reps) { setProblem(null); return; }
    const wrong = problemWith(kind, shown);
    setProblem(wrong);
    if (wrong) return;
    const text = asStored(kind, shown);
    // A number that was not touched keeps the words around it, such as "20 kg plates" or "10 each".
    const isSaved = await onSave({
      actual_weight: shown.weight === stored.weight && stored.reps ? set.actual_weight : text.actual_weight,
      actual_reps: shown.reps === stored.reps ? set.actual_reps : text.actual_reps,
    });
    setIsLost(!isSaved);
    if (isSaved) setSaved(shown);
  };
  const leave = (event: FocusEvent<HTMLLIElement>) => { if (!event.currentTarget.contains(event.relatedTarget)) void save(); };

  const field = (name: keyof Typed, label: string) => (
    <Input
      inputMode="decimal" autoComplete="off" enterKeyHint="done" className="tabular-nums aria-[invalid=true]:border-destructive"
      // A number that did not get through is marked as well, so the editor does not close over it.
      aria-label={`${label}, set ${place} of ${of}`} aria-invalid={problem?.field === name || (isLost && shown[name] !== saved[name])}
      value={shown[name]} placeholder={planned[name]}
      onChange={event => { setTyped(current => ({ ...current, [name]: event.target.value })); setProblem(null); }}
      onFocus={event => event.target.select()}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    />
  );

  return (
    <li onBlur={leave} className="py-1">
      <div className={cn('items-center', columns)}>
        <span className="text-sm tabular-nums text-muted-foreground" aria-hidden>{place}</span>
        {hasLoad && field('weight', LOAD_LABELS[kind])}
        {field('reps', countLabel(kind))}
        <Button type="button" size="icon" variant="ghost" className="text-muted-foreground" aria-label={`Delete set ${place} of ${of}`} disabled={isDeleting} onClick={remove}><Trash2 /></Button>
      </div>
      {problem && <p role="alert" className="ml-7 mt-1 text-xs text-destructive">{problem.text}</p>}
      {isLost && !problem && <p role="alert" className="ml-7 flex items-center gap-2 text-xs text-destructive">Not saved. Check your connection.<Button type="button" variant="ghost" size="sm" className="px-2" onClick={save}>Try again</Button></p>}
    </li>
  );
}

export interface NewLiftForm {
  /** Adds what was typed. False while there is something that could not be added. */
  finish: () => Promise<boolean>;
}

/** Adds an exercise with its first set. More sets are added to its card, which copies the last one. */
export const NewLift = forwardRef<NewLiftForm, { onAdd: (name: string, text: SetText) => Promise<boolean>; onClose: () => void }>(function NewLift({ onAdd, onClose }, ref) {
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [typed, setTyped] = useState<Typed>({ weight: '', reps: '' });
  const [problem, setProblem] = useState<{ field: 'name' | keyof Typed; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const adding = useRef<Promise<boolean> | null>(null);
  const kind = liftKind(name);
  const isUnknown = name.trim().length > 3 && getBodyPart(name) === 'Other';

  const tryToAdd = async () => {
    const wrong = name.trim() ? problemWith(kind, typed) : { field: 'name' as const, text: 'Enter the name of the exercise.' };
    setProblem(wrong);
    if (wrong) { form.current?.querySelector<HTMLElement>(`[name=${wrong.field}]`)?.focus(); return false; }
    setIsSaving(true);
    const isAdded = await onAdd(name.trim(), asStored(kind, typed));
    if (isAdded) onClose();
    else setIsSaving(false);
    return isAdded;
  };
  /** Asked twice, by its own button and by the editor's, it still adds the exercise once. */
  const add = () => (adding.current ??= tryToAdd().then(isAdded => {
    if (!isAdded) adding.current = null;
    return isAdded;
  }));
  useImperativeHandle(ref, () => ({ finish: async () => ![name, typed.weight, typed.reps].some(text => text.trim()) || add() }));

  const field = (key: keyof Typed, label: string) => (
    <label className="type-caption min-w-0">{label}
      <Input inputMode="decimal" autoComplete="off" className="mt-1 font-normal tabular-nums text-foreground aria-[invalid=true]:border-destructive" name={key} aria-invalid={problem?.field === key} value={typed[key]} onChange={event => { setTyped(current => ({ ...current, [key]: event.target.value })); setProblem(null); }} />
    </label>
  );
  return (
    <form ref={form} onSubmit={event => { event.preventDefault(); void add(); }} noValidate className="surface-card space-y-3 p-4">
      <label className="type-caption block">Exercise
        <Input autoFocus autoComplete="off" list={EXERCISE_NAMES} className="mt-1 font-normal text-foreground aria-[invalid=true]:border-destructive" name="name" aria-invalid={problem?.field === 'name'} value={name} onChange={event => { setName(event.target.value); setProblem(null); }} />
      </label>
      {isUnknown && <p className="type-supporting">This name is not in the exercise list, so its sets will not count for any muscle.</p>}
      <div className="grid grid-cols-2 gap-2">
        {field('weight', LOAD_LABELS[kind])}
        {field('reps', countLabel(kind))}
      </div>
      {problem && <p role="alert" className="text-sm text-destructive">{problem.text}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={isSaving}>{isSaving ? 'Adding' : 'Add exercise'}</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
});
