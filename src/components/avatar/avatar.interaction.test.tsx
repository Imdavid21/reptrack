import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type TimelineInput } from '@/lib/avatar/timeline';
import { LogGrid } from './LogGrid';
import { TimeScrubber } from './TimeScrubber';
import { WeekTiles } from './WeekTiles';

const day = (offset: number) => new Date(Date.UTC(2030, 0, 21 + offset)).toISOString().slice(0, 10);
const build = (input: Partial<TimelineInput>, last = 60) => buildBodyTimeline({
  today: day(last), heightCm: 175, age: 30, gender: 'male', metrics: [], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [], ...input,
}) as BodyTimeline;
const weighIn = (offset: number, bodyweight: number) => ({ date: day(offset), bodyweight, sleepHours: null, extras: 0 });

beforeAll(() => {
  // jsdom lays nothing out, so the chart is told its width.
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly notify: ResizeObserverCallback) {}
    observe() { this.notify([{ contentRect: { width: 300 } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
    disconnect() {}
  });
});

describe('time scrubber', () => {
  const timeline = build({ goalWeightKg: 70, metrics: [weighIn(0, 80), weighIn(60, 76)] });

  it('says the date and weight, and moves by day, month and to either end', () => {
    const onScrub = vi.fn();
    render(<TimeScrubber timeline={timeline} position={30} onScrub={onScrub} onJump={vi.fn()} />);
    const slider = screen.getByRole('slider', { name: 'Date' });
    expect(slider).toHaveAttribute('aria-valuetext', 'Feb 20, 2030, 78.0 kg');
    for (const key of ['ArrowLeft', 'ArrowRight', 'PageDown', 'PageUp', 'Home', 'End']) fireEvent.keyDown(slider, { key });
    expect(onScrub.mock.calls.flat()).toEqual([29, 31, 0, 60, 0, 60]);
  });

  it('has the goal one step past today', () => {
    const onScrub = vi.fn();
    const { rerender } = render(<TimeScrubber timeline={timeline} position={60} onScrub={onScrub} onJump={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(onScrub).toHaveBeenLastCalledWith(61);
    rerender(<TimeScrubber timeline={timeline} position={61} onScrub={onScrub} onJump={vi.fn()} />);
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Goal, 70.0 kg');
  });

  it('stops at today without a goal', () => {
    const onScrub = vi.fn();
    render(<TimeScrubber timeline={build({ metrics: [weighIn(0, 80)] })} position={60} onScrub={onScrub} onJump={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(onScrub).toHaveBeenLastCalledWith(60);
  });
});

describe('week tiles', () => {
  it('say what is missing instead of showing a zero', () => {
    const timeline = build({ metrics: [weighIn(0, 80)], meals: [{ date: day(3), calories: 2000, protein: 150 }] });
    render(<MemoryRouter><WeekTiles timeline={timeline} day={60} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /No food.*last logged Jan 24/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /No sleep.*nothing logged yet/ })).toBeInTheDocument();
    expect(screen.queryByText(/^0/)).toBeNull();
  });

  it('average the full days, and say so while there is none', () => {
    const meals = [{ date: day(57), calories: 1800, protein: 120 }, { date: day(58), calories: 2200, protein: 160 }, { date: day(60), calories: 300, protein: 10 }];
    const { unmount } = render(<MemoryRouter><WeekTiles timeline={build({ metrics: [weighIn(0, 80)], meals })} day={60} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /2,000 kcal a\sday/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /140 g protein a\sday/ })).toBeInTheDocument();
    unmount();
    render(<MemoryRouter><WeekTiles timeline={build({ metrics: [weighIn(0, 80)], meals: meals.slice(2) })} day={60} /></MemoryRouter>);
    expect(screen.getAllByRole('button', { name: /Too little logged.*last logged Mar 22/ })).toHaveLength(2);
  });
});

describe('log grid', () => {
  it('reads out a month with the keyboard', () => {
    render(<LogGrid timeline={build({ metrics: [weighIn(0, 80), weighIn(20, 79), weighIn(21, 79)] }, 30)} />);
    const table = screen.getByRole('table', { name: 'Entries per month' });
    fireEvent.keyDown(table, { key: 'ArrowLeft' });
    expect(screen.getByText('Weight, February 2030').parentElement).toHaveTextContent('2 of 20 days | 2 weigh-ins');
  });
});
