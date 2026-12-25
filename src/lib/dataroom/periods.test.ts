import { describe, expect, it } from 'vitest';
import { formatPeriod, inOrder, phaseOf, weekOf } from './periods';

const period = (startsOn: string, endsOn: string | null, status = 'active') => ({ startsOn, endsOn, status });

describe('a period', () => {
  it('is over after its last day, even when it was saved as running', () => {
    const block = period('2030-03-01', '2030-03-28');
    expect(phaseOf(block, '2030-02-28')).toBe('planned');
    expect(phaseOf(block, '2030-03-01')).toBe('running');
    expect(phaseOf(block, '2030-03-28')).toBe('running');
    expect(phaseOf(block, '2030-03-29')).toBe('ended');
    expect(phaseOf({ ...block, status: 'completed' }, '2030-03-10')).toBe('ended');
    expect(phaseOf(period('2030-03-01', null), '2031-01-01')).toBe('running');
  });

  it('is written with the year only when it is not this one', () => {
    expect(formatPeriod(period('2030-03-01', '2030-04-11'), '2030-06-01')).toBe('Mar 1 to Apr 11');
    expect(formatPeriod(period('2029-12-20', '2030-01-30'), '2030-06-01')).toBe('Dec 20, 2029 to Jan 30');
    expect(formatPeriod(period('2030-03-01', '2030-03-01'), '2030-06-01')).toBe('Mar 1');
    expect(formatPeriod(period('2030-03-01', null), '2030-06-01')).toBe('from Mar 1');
  });

  it('counts its weeks from the first day', () => {
    const block = period('2030-03-01', '2030-04-11');
    expect(weekOf(block, '2030-03-01')).toBe('Week 1 of 6');
    expect(weekOf(block, '2030-03-08')).toBe('Week 2 of 6');
    expect(weekOf(block, '2030-04-11')).toBe('Week 6 of 6');
    expect(weekOf(period('2030-03-01', null), '2030-03-20')).toBe('Week 3');
  });

  it('comes before planned and past ones while it runs', () => {
    const past = period('2030-01-01', '2030-01-28'), older = period('2029-11-01', '2029-11-28'), running = period('2030-02-01', '2030-03-01'), planned = period('2030-04-01', '2030-04-28');
    expect(inOrder([planned, older, running, past], '2030-02-10')).toEqual([running, planned, past, older]);
  });
});
