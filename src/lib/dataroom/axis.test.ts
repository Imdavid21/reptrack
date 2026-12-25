import { describe, expect, it } from 'vitest';
import { dateLabels, niceTicks } from './axis';

const daysFrom = (start: string, count: number) => Array.from({ length: count }, (_, i) => new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

describe('niceTicks', () => {
  it('covers the values with round steps', () => {
    expect(niceTicks(0, 2985)).toEqual([0, 1000, 2000, 3000]);
    expect(niceTicks(0, 13)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(68.4, 71.2)).toEqual([68, 69, 70, 71, 72]);
    expect(niceTicks(0, 0.9)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it('counts in whole steps', () => {
    expect(niceTicks(0, 1, 4, true)).toEqual([0, 1]);
    expect(niceTicks(0, 3, 4, true)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(0, 9, 4, true)).toEqual([0, 5, 10]);
    expect(niceTicks(0, 90, 4, true)).toEqual([0, 25, 50, 75, 100]);
  });

  it('still gives a scale when every value is the same', () => {
    const ticks = niceTicks(70, 70);
    expect(ticks[0]).toBeLessThan(70);
    expect(ticks.at(-1)).toBeGreaterThan(70);
  });
});

describe('dateLabels', () => {
  it('names each day of a week', () => {
    const labels = dateLabels(daysFrom('2030-01-07', 7), { from: 0, to: 6 }, 45);
    expect(labels.map(label => label.text)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  });

  it('dates a month in weeks, counted back from the last day', () => {
    const labels = dateLabels(daysFrom('2030-01-01', 30), { from: 0, to: 29 }, 10.6);
    expect(labels.map(label => label.text)).toEqual(['Jan 9', 'Jan 16', 'Jan 23', 'Jan 30']);
  });

  it('names months over longer ranges, thinned out when they get narrow', () => {
    const days = daysFrom('2029-06-10', 365);
    expect(dateLabels(days, { from: 0, to: 364 }, 3).map(label => label.text)).toEqual(['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', "'30", 'Feb', 'Mar', 'Apr', 'May', 'Jun']);
    expect(dateLabels(days, { from: 0, to: 364 }, 0.9).map(label => label.text)).toEqual(['J', 'A', 'S', 'O', 'N', 'D', "'30", 'F', 'M', 'A', 'M']);
    expect(dateLabels(days, { from: 0, to: 364 }, 0.4)).toHaveLength(6);
  });
});
