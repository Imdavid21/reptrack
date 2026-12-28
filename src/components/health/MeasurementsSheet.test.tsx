import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TAPE_FIELDS } from '@/lib/physique';
import { MeasurementsSheet } from './MeasurementsSheet';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, writes: [] as [string, string, Record<string, unknown>][], refuse: false }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'someone' } }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      let rows = db.tables[table] ?? [], write: [string, Row] | null = null;
      const query = {
        select: () => query, order: () => query, limit: () => query, not: () => query, gte: () => query,
        lte: (field: string, value: string) => { rows = rows.filter(row => String(row[field]) <= value); return query; },
        eq: (field: string, value: unknown) => { if (field !== 'user_id') rows = rows.filter(row => row[field] === value); return query; },
        insert: (values: Row) => { write = ['insert', values]; return query; },
        update: (values: Row) => { write = ['update', values]; return query; },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (result: unknown) => void) => {
          if (write && !db.refuse) db.writes.push([write[0], table, write[1]]);
          resolve(write && db.refuse ? { data: null, error: { message: 'refused' } } : { data: rows, error: null });
        },
      };
      return query;
    },
  },
}));

const onOpenChange = vi.fn();
const open = (date: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MeasurementsSheet open onOpenChange={onOpenChange} date={date} /></QueryClientProvider>,
);
const type = (label: string, text: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value: text } }); fireEvent.blur(screen.getByLabelText(label)); };
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save measurements' }));

beforeEach(() => {
  localStorage.clear(); onOpenChange.mockClear();
  Object.assign(db, {
    writes: [], refuse: false,
    tables: {
      physique_checkins: [{ id: 'inches', checkin_date: '2024-03-10', waist_cm: 33, chest_cm: 40 }, { id: 'first', checkin_date: '2024-02-01', waist_cm: 88, calf_left_cm: 37 }],
      daily_metrics: [{ date: '2024-03-19', bodyweight: 80 }, { date: '2024-03-18', bodyweight: 81 }],
    },
  });
});

describe('body measurements', () => {
  it('stores a day measured in inches as centimetres, with the average weight', async () => {
    open('2024-03-20');
    await screen.findByLabelText('Waist (cm)');
    expect(screen.getByText('83.8 cm on Mar 10')).toBeVisible();
    type('Waist (cm)', '32,5');
    expect(screen.getByText('Too small for centimetres')).toBeVisible();
    save();
    expect(db.writes).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Use inches' }));
    expect(screen.getByLabelText('Waist (in)')).toHaveValue('32,5');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(db.writes).toEqual([['insert', 'physique_checkins', expect.objectContaining({ checkin_date: '2024-03-20', waist_cm: 82.6, chest_cm: null, bodyweight: 80.5 })]]);
  });

  it('opens a day that was measured and corrects that entry', async () => {
    open('2024-03-10');
    expect(await screen.findByLabelText('Waist (cm)')).toHaveValue('83.8');
    expect(screen.getByText(/saved with inches in place of centimetres/)).toBeVisible();
    type('Chest (cm)', '');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const untouched = Object.fromEntries(TAPE_FIELDS.map(field => [field, null]));
    expect(db.writes).toEqual([['update', 'physique_checkins', { ...untouched, waist_cm: 83.8, body_fat_percentage: null }]]);
  });

  it('stays open with what was typed when it cannot be saved', async () => {
    db.refuse = true;
    open('2024-03-20');
    await screen.findByLabelText('Waist (cm)');
    save();
    expect(screen.getByText('Enter at least one measurement.')).toBeVisible();
    type('Waist (cm)', '82');
    save();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save measurements' })).toBeEnabled());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Waist (cm)')).toHaveValue('82');
  });
});
