import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredSet, StoredWorkout } from '@/hooks/useWorkoutDetails';
import { WorkoutEditor } from './WorkoutEditor';

/** The sets as the account has them. Changes wait for `answer` when `isSlow`, and are refused when `refuse`. */
const account = vi.hoisted(() => ({ sets: [] as { id: string; name: string }[], details: [] as unknown[], refuse: false, isSlow: false, answer: () => {}, redraw: () => {} }));

vi.mock('@/lib/toast', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/hooks/useWorkouts', () => ({ useWorkouts: () => ({ updateWorkout: async (details: unknown) => { account.details.push(details); }, deleteWorkout: async () => {} }) }));
vi.mock('@/hooks/useWorkoutDetails', () => {
  const change = async (next: () => { id: string; name: string }[]) => {
    if (account.isSlow) await new Promise<void>(resolve => { account.answer = resolve; });
    if (account.refuse) throw new Error('refused');
    account.sets = next();
    account.redraw();
  };
  return {
    useWorkoutDetails: () => ({
      settled: async () => {},
      addSet: (set: { name: string }) => change(() => [...account.sets, { ...set, id: `new-${account.sets.length}` }]),
      saveSet: (id: string, text: object) => change(() => account.sets.map(set => (set.id === id ? { ...set, ...text } : set))),
      deleteSets: (ids: string[]) => change(() => account.sets.filter(set => !ids.includes(set.id))),
      renameSets: async () => {},
    }),
  };
});

const row = (id: string, name: string, weight: string, reps: string, place: number) => ({ id, name, actual_weight: weight, actual_reps: reps, sort_order: place, completed: true, category: 'primary' }) as unknown as StoredSet;
const stored = () => (account.sets as StoredSet[]).map(set => `${set.name}: ${set.actual_weight} × ${set.actual_reps}`);
const onDone = vi.fn();

function Page() {
  const sets = useSyncExternalStore(redraw => { account.redraw = redraw; return () => {}; }, () => account.sets) as unknown as StoredSet[];
  const workout = { id: 'workout', date: '2024-03-12', day_name: 'Morning lifts', started_at: '2024-03-12T06:00:00Z', completed_at: '2024-03-12T07:00:00Z', workout_duration_minutes: 60, exercises: sets, oldSets: [] } as unknown as StoredWorkout;
  return <WorkoutEditor workout={workout} onDone={onDone} onDeleted={vi.fn()} />;
}

const reps = (place: number) => screen.getByLabelText(new RegExp(`Reps, set ${place} of`));
const enter = (field: HTMLElement, text: string) => { fireEvent.focus(field); act(() => field.focus()); fireEvent.change(field, { target: { value: text } }); };
const done = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done' })); }); };

beforeEach(() => {
  onDone.mockClear();
  Object.assign(account, { refuse: false, isSlow: false, details: [], sets: [row('a', 'Bench Press (Set 1)', '40', '10', 1), row('b', 'Bench Press (Set 2)', '45', '8', 2)] });
  render(<Page />);
});

describe('the workout editor', () => {
  it('saves the set being typed before it closes, and stays open when that fails', async () => {
    account.refuse = true;
    enter(reps(1), '12');
    await done();
    expect(onDone).not.toHaveBeenCalled();
    expect(reps(1)).toHaveValue('12');
    expect(reps(1)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Not saved. Check your connection.')).toBeVisible();

    account.refuse = false;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(reps(1)).toHaveAttribute('aria-invalid', 'false');
    await done();
    expect(onDone).toHaveBeenCalledOnce();
    expect(stored()[0]).toBe('Bench Press (Set 1): 40 × 12');
  });

  it('waits for a change that is still on its way', async () => {
    account.isSlow = true;
    fireEvent.click(screen.getByRole('button', { name: 'Add set' }));
    await done();
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => account.answer());
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(stored()).toHaveLength(3);
  });

  it('adds one set however often the button is tapped', async () => {
    account.isSlow = true;
    fireEvent.click(screen.getByRole('button', { name: 'Add set' }));
    const busy = screen.getByRole('button', { name: 'Adding' });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    await act(async () => account.answer());
    expect(stored()).toEqual(['Bench Press (Set 1): 40 × 10', 'Bench Press (Set 2): 45 × 8', 'Bench Press (Set 3): 45 × 8']);
  });

  it('keeps what is typed in a set when the first one is deleted', async () => {
    account.isSlow = true;
    fireEvent.click(screen.getByRole('button', { name: 'Delete set 1 of Bench Press' }));
    enter(reps(2), '9');
    await act(async () => account.answer());
    expect(stored()).toEqual(['Bench Press (Set 2): 45 × 8']);
    expect(reps(1)).toHaveValue('9');
    expect(reps(1)).toHaveFocus();
  });

  it('adds an exercise that was filled in but not added, and asks for what is missing', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add exercise' }));
    await done();
    expect(onDone).toHaveBeenCalledOnce();

    const form = within(screen.getByRole('button', { name: 'Cancel' }).closest('form')!);
    fireEvent.change(form.getByLabelText('Exercise'), { target: { value: 'Lat Pulldown' } });
    fireEvent.change(form.getByLabelText('Weight (kg)'), { target: { value: '50' } });
    await done();
    expect(onDone).toHaveBeenCalledOnce();
    expect(form.getByLabelText('Reps')).toHaveFocus();
    expect(form.getByLabelText('Reps')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(form.getByLabelText('Reps'), { target: { value: '10' } });
    await done();
    expect(onDone).toHaveBeenCalledTimes(2);
    expect(stored().at(-1)).toBe('Lat Pulldown (Set 1): 50 × 10');
  });

  it('saves whole minutes', async () => {
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '45,5' } });
    await done();
    expect(account.details).toEqual([expect.objectContaining({ workout_duration_minutes: 46 })]);
  });
});
