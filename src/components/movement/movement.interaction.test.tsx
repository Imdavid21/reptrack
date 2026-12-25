// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MovementToggle } from './MovementToggle';

const panel = vi.hoisted(() => ({ fails: false }));
vi.mock('./MovementPanel', () => ({ MovementPanel: ({ exercise }: { exercise: string }) => { if (panel.fails) throw new Error('No figure'); return <p>Figure: {exercise}</p>; } }));

afterEach(() => { cleanup(); panel.fails = false; vi.restoreAllMocks(); });

describe('showing the movement of an exercise', () => {
  it('stays closed until asked for, and closes again', async () => {
    render(<MovementToggle exercise="Barbell Bench Press" />);
    expect(screen.queryByText(/Figure/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show the movement', expanded: false }));
    await screen.findByText('Figure: Barbell Bench Press');
    fireEvent.click(screen.getByRole('button', { name: 'Hide the movement', expanded: true }));
    expect(screen.queryByText(/Figure/)).toBeNull();
  });

  it('offers nothing for an exercise without a movement', () => {
    render(<MovementToggle exercise="My own exercise" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps the workout usable when the figure breaks', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    panel.fails = true;
    render(<><MovementToggle exercise="Pull-ups" /><button>Complete set</button></>);
    fireEvent.click(screen.getByRole('button', { name: 'Show the movement' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be shown/);
    expect(screen.getByRole('button', { name: 'Complete set' })).toBeTruthy();
    panel.fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Hide the movement' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show the movement' }));
    await screen.findByText('Figure: Pull-ups');
  });
});
