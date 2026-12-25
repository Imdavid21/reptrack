import { describe, expect, it } from 'vitest';
import type { LoggedActivity } from '@/lib/avatar/timeline';
import { byType, describeDifference, describeDistances, describeGrowth, describeSessions, describeSpeed, readTimings, weekly } from './activity';

/** A value for each day of a log, zero unless the function gives one. */
const log = (days: number, value: (day: number) => number) => Array.from({ length: days }, (_, day) => value(day));
const session = (day: number, type: string, minutes: number, km = 0): LoggedActivity => ({ day, id: `${type}-${day}`, type, minutes, km, calories: 100 });

describe('weekly average', () => {
  it('starts counting at the first entry, not at the start of the range', () => {
    const minutes = log(100, day => (day >= 72 ? 30 : 0));
    expect(weekly(minutes, { from: 0, to: 99 })).toEqual({ total: 840, perWeek: 210, counted: { from: 72, to: 99 } });
  });

  it('counts a pause after the first entry', () => {
    expect(weekly(log(28, day => (day < 7 ? 40 : 0)), { from: 0, to: 27 })?.perWeek).toBe(70);
  });

  it('does not turn one walk into a week of walks', () => {
    expect(weekly(log(30, day => (day === 29 ? 45 : 0)), { from: 0, to: 29 })?.perWeek).toBe(45);
  });

  it('is unknown when the range has no entry', () => {
    const minutes = log(60, day => (day < 10 ? 30 : 0));
    expect(weekly(minutes, { from: 30, to: 59 })).toBeNull();
    expect(weekly(log(60, day => (day > 40 ? 30 : 0)), { from: 0, to: 29 })).toBeNull();
    expect(weekly([], { from: 0, to: 0 })).toBeNull();
  });
});

describe('growth', () => {
  const now = { from: 60, to: 119 }, before = { from: 0, to: 59 };

  it('compares weekly averages, also when logging began within the earlier period', () => {
    expect(describeGrowth(log(120, day => (day < 60 ? 20 : 25)), now, before, '60 days')).toBe('25% more than in the 60 days before');
    expect(describeGrowth(log(120, day => (day < 20 ? 0 : 20)), now, before, '60 days')).toBe('About the same as in the 60 days before');
  });

  it('is withheld when the earlier period was mostly not logged', () => {
    expect(describeGrowth(log(120, day => (day < 40 ? 0 : 20)), now, before, '60 days')).toBeNull();
    expect(describeGrowth(log(120, day => (day < 60 ? 0 : 20)), now, before, '60 days')).toBeNull();
  });

  it('holds the newer weeks of a log against its older ones when nothing lies before it', () => {
    const minutes = log(120, day => (day < 20 ? 0 : day < 71 ? 20 : 30));
    expect(describeGrowth(minutes, { from: 0, to: 119 }, null, 'year')).toBe('Last 7 weeks: 50% more than the 7 before');
    expect(describeGrowth(log(120, () => 20), { from: 0, to: 119 }, null, 'year')).toBe('Last 8 weeks: about the same as the 8 before');
    expect(describeGrowth(minutes.slice(0, 60), { from: 0, to: 59 }, null, 'year')).toBeNull();
  });
});

describe('difference', () => {
  it('ignores what is too small to matter and needs something to hold it against', () => {
    expect(describeDifference(67, 76)).toBe('12% less');
    expect(describeDifference(102, 100)).toBe('about the same');
    expect(describeDifference(10, 0)).toBeNull();
  });
});

describe('activities by type', () => {
  const activities = [session(0, 'walking', 200), session(1, 'cycling', 60, 20), session(2, 'walking', 60, 5), session(3, 'cycling', 90, 26), session(4, 'boxing', 20), session(5, 'walking', 50, 5)];

  it('lists the type with most time first and names its farthest session', () => {
    const [walking, cycling, boxing] = byType(activities, new Map());
    expect(walking).toMatchObject({ type: 'walking', sessions: 3, minutes: 310, km: 10 });
    expect(walking.longest.day).toBe(5);
    expect(cycling.longest.day).toBe(3);
    expect(boxing).toMatchObject({ km: 0, speed: null, longest: { day: 4 } });
  });

  it('takes speed only from sessions with an entered time and a distance', () => {
    const timings = new Map([['cycling-1', 'entered'], ['cycling-3', 'assumed'], ['walking-0', 'entered'], ['boxing-4', 'entered']] as const);
    const speeds = Object.fromEntries(byType(activities, timings).map(({ type, speed }) => [type, speed]));
    expect(speeds).toEqual({ walking: null, cycling: 20, boxing: null });
  });

  it('knows an entered time from an assumed one, also after an edit', () => {
    const timings = readTimings([
      { id: 'timed', intensity_source: 'actual_timing', calculation_inputs: {} },
      { id: 'distance only', intensity_source: 'personal_recent', calculation_inputs: { paceSource: 'personal_recent' } },
      { id: 'time added later', intensity_source: 'generic_fallback', calculation_inputs: { paceSource: 'actual_timing' } },
      { id: 'old', intensity_source: null, calculation_inputs: null },
    ]);
    expect([...timings]).toEqual([['timed', 'entered'], ['distance only', 'assumed'], ['time added later', 'entered']]);
  });
});

describe('wording', () => {
  it('gives a pace for runs and a speed for the rest', () => {
    expect(describeSpeed('cycling', 18.55)).toBe('18.6 km/h');
    expect(describeSpeed('running', 10)).toBe('6:00 min/km');
    expect(describeSpeed('running', 3600 / 479.6)).toBe('8:00 min/km');
  });

  it('names the most frequent sessions first', () => {
    const walks = [session(1, 'walking', 30), session(2, 'walking', 30)], ride = session(0, 'cycling', 30), run = session(3, 'running', 30), boxing = session(4, 'boxing', 30);
    expect(describeSessions([ride, ...walks])).toBe('2 walks, 1 ride');
    expect(describeSessions([run, ride])).toBe('1 ride, 1 run');
    expect(describeSessions([boxing])).toBe('1 boxing session');
    expect(describeSessions([boxing, run, ride, ...walks])).toBe('2 walks, 3 more');
    expect(describeSessions([])).toBe('');
  });

  it('says what a distance leaves out', () => {
    const near = session(0, 'walking', 30, 2), unknown = session(1, 'walking', 30), boxing = session(1, 'boxing', 30);
    expect(describeDistances([near, near, boxing])).toBe('2 walks, 1 boxing session');
    expect(describeDistances([near, unknown, boxing])).toBe('1 of 2 without distance');
    expect(describeDistances([unknown])).toBe('1 walk, no distance');
  });
});
