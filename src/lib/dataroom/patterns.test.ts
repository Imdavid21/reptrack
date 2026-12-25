import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { readGoals } from './goals';
import { comparableDays, COMPARISONS, findPatterns, judge, liftsAgainstUsual, type Pattern } from './patterns';

type Input = Parameters<typeof buildBodyTimeline>[0];
/** Jan 7, 2030 is a Monday. */
const date = (day: number) => new Date(Date.UTC(2030, 0, 7 + day)).toISOString().slice(0, 10);
const range = (days: number) => Array.from({ length: days }, (_, day) => day);
const timeline = (days: number, input: Partial<Input>) => buildBodyTimeline({
  today: date(days - 1), metrics: [], checkins: [], workouts: [], activities: [], meals: [], water: [], sets: [], ...input,
}) as BodyTimeline;
const goals = readGoals({ daily_calorie_goal: 2000, daily_protein_goal: 160 });

/** The same numbers on every run: uniform from 0 to 1, and normal around 0. */
function random(seed: number) {
  let state = seed * 7919;
  const uniform = () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  return { uniform, normal: () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform()) };
}

const points = (first: number[], second: number[]) => [...first.map((value, i) => ({ day: i * 100, first: true, value })), ...second.map((value, i) => ({ day: i * 100 + 50, first: false, value }))].sort((a, b) => a.day - b.day);
const noise = (count: number, random: () => number, shift = 0) => range(count).map(() => shift + random());

describe('judging a difference', () => {
  it('calls noise a link about four times in a thousand', () => {
    const { normal } = random(1), runs = 6000;
    const found = range(runs).filter(() => judge(points(noise(12, normal), noise(30, () => normal() * 2)), 0) === 'clear').length;
    expect(found / runs).toBeGreaterThan(0.002);
    expect(found / runs).toBeLessThan(0.007);
  });

  it('does not take two phases that happen to fall together for a link', () => {
    const { uniform, normal } = random(2), runs = 200;
    const phased = (days: number) => {
      let level = 0, left = 0;
      return range(days).map(() => {
        if (left-- <= 0) [level, left] = [normal(), 35 + Math.floor(uniform() * 40)];
        return level;
      });
    };
    const found = range(runs).filter(() => {
      const cause = phased(350), effect = phased(350);
      return judge(cause.map((level, day) => ({ day, first: level + normal() > 0, value: effect[day] + normal() })), 0) === 'clear';
    }).length;
    expect(found / runs).toBeLessThan(0.02);
  });

  it('finds a difference that is there, also when the days follow a strict weekly plan', () => {
    const { normal } = random(3);
    expect(judge(points(noise(20, normal, 2), noise(20, normal)), 1)).toBe('clear');
    expect(judge(range(120).map(day => ({ day, first: day % 7 < 5, value: (day % 7 < 5 ? 1.5 : 0) + normal() })), 1)).toBe('clear');
  });

  it('says that there is no difference only when one that matters is ruled out', () => {
    const { normal } = random(4), few = points(noise(10, normal), noise(10, normal)), many = points(noise(400, normal), noise(400, normal));
    expect(judge(few, 0.5)).toBe('open');
    expect(judge(many, 0.5)).toBe('same');
    expect(judge(many, 0.05)).toBe('open');
    // The averages of 100 values of 1 and -1 are certain to about 0.4, so a difference of 0.3 may still be one of 0.7.
    const swings = (shift: number) => range(100).map(i => shift + (i % 2 ? 1 : -1));
    expect(judge(points(swings(0), swings(0)), 0.6)).toBe('same');
    expect(judge(points(swings(0.3), swings(0)), 0.6)).toBe('open');
  });

  it('needs enough on both sides, and copes with values that never vary', () => {
    const flat = (count: number, value: number) => Array<number>(count).fill(value);
    expect(judge(points(flat(7, 5), flat(100, 1)), 1)).toBe('thin');
    expect(judge(points(flat(8, 5), flat(100, 1)), 1)).toBe('clear');
    expect(judge(points(flat(8, 5), flat(8, 5)), 1)).toBe('same');
    expect(judge([], 1)).toBe('thin');
  });
});

describe('a lift against its usual', () => {
  const row = (kilos: (session: number) => number, days: number[]) => days.map((day, session) => ({ date: date(day), exercise: 'Barbell Row', weight: kilos(session), reps: 8 }));

  it('does not take steady progress for a run of good days', () => {
    const values = liftsAgainstUsual(timeline(120, { sets: row(session => 50 + session, range(30).map(i => i * 4)) }));
    expect(values).toHaveLength(26);
    for (const { value } of values) expect(Math.abs(value)).toBeLessThan(0.001);
  });

  it('measures one good day, and leaves out what cannot be the same lift', () => {
    const days = range(9).map(i => i * 4), on = (kilos: number) => liftsAgainstUsual(timeline(40, { sets: row(session => (session === 4 ? kilos : 100), days) }));
    expect(on(110).find(({ day }) => day === 16)?.value).toBeCloseTo(0.1);
    expect(on(110).filter(({ day }) => day !== 16).every(({ value }) => value === 0)).toBe(true);
    expect(on(130).some(({ day }) => day === 16)).toBe(false);
  });

  it('waits for two sessions on either side, within eight weeks', () => {
    expect(liftsAgainstUsual(timeline(60, { sets: row(() => 50, [0, 4, 8, 12]) }))).toEqual([]);
    expect(liftsAgainstUsual(timeline(60, { sets: row(() => 50, [0, 4, 8, 12, 16]) })).map(({ day }) => day)).toEqual([8]);
    expect(liftsAgainstUsual(timeline(200, { sets: row(() => 50, [0, 4, 100, 180, 184]) }))).toEqual([]);
  });

  it('counts rest from any lift that trains the same muscle', () => {
    const pulldown = [6, 6, 6, 9, 9, 9].map(day => ({ date: date(day), exercise: 'Lat Pulldown', weight: 40, reps: 8 }));
    const [value] = liftsAgainstUsual(timeline(60, { sets: [...row(() => 50, [0, 4, 11, 15, 19]), ...pulldown] }));
    expect(value).toMatchObject({ day: 11, rest: 2 });
  });
});

describe('the comparisons', () => {
  const DAYS = 150;
  const trainingDays = range(DAYS).filter(day => day % 2 === 0);
  const workouts = trainingDays.map(day => ({ id: `w${day}`, date: date(day), name: 'Pull', minutes: 60, rated: false }));
  /** One lift every other day: a little up and down, and better by `gain` on the days the test picks. */
  const lifted = (gain: number, better: (day: number) => boolean) => trainingDays.map((day, i) => ({ date: date(day), exercise: 'Barbell Row', weight: 100 * (1 + (better(day) ? gain : 0) + (i % 5 - 2) * 0.004), reps: 8, workoutId: `w${day}` }));
  const nights = (hours: (day: number) => number | null) => range(DAYS).map(day => ({ date: date(day), bodyweight: null, sleepHours: hours(day), extras: 0 }));
  const meals = (kcal: (day: number) => number, more: object = {}) => range(DAYS).filter(day => kcal(day)).map(day => ({ date: date(day), calories: kcal(day), protein: 100, ...more }));
  const find = (input: Partial<Input>, topic: number, days = DAYS): Pattern => findPatterns(timeline(days, input), goals)[topic];
  const [NIGHT, CALORIES, PROTEIN, CAFFEINE, IN_A_ROW, , ACTIVITY, WEEKS, ACTIVE_WEEKS, TRAINING_FOOD, , TRAINING_SLEEP] = range(COMPARISONS);
  const counts = (pattern: Pattern) => pattern.sides.map(side => side.count);

  it('splits the level among exactly the comparisons on the page', () => {
    const patterns = findPatterns(timeline(DAYS, { workouts }), goals);
    expect(patterns).toHaveLength(COMPARISONS);
    expect(new Set(patterns.map(pattern => pattern.title)).size).toBe(COMPARISONS);
  });

  it('has nothing to say about an account with one entry', () => {
    const patterns = findPatterns(timeline(1, { workouts: [{ id: 'w', date: date(0), name: 'Pull', minutes: 60, rated: false }] }), goals);
    expect(patterns.every(({ verdict, sides }) => verdict === 'thin' && sides.every(side => side.count === 0 && side.mean === null))).toBe(true);
    expect(comparableDays(timeline(1, { workouts }), goals)).toEqual([{ need: 'nights', label: 'Nights', count: 0, of: 1 }]);
  });

  it('finds lifts that follow the night before', () => {
    const long = (day: number) => Math.floor(day / 2) % 3 === 0;
    const input = { workouts, sets: lifted(0.08, long), metrics: nights(day => (long(day) ? 8 : 6)) };
    const pattern = find(input, NIGHT);
    expect(pattern).toMatchObject({ verdict: 'clear', title: 'You lift more after a long night' });
    expect(pattern.sides[0].mean! - pattern.sides[1].mean!).toBeCloseTo(0.08, 1);
    expect(find({ ...input, sets: lifted(-0.08, long) }, NIGHT).title).toBe('You lift less after a long night');
    expect(find({ ...input, sets: lifted(0, long) }, NIGHT)).toMatchObject({ verdict: 'same', title: 'You lift the same after a short night' });
  });

  it('puts a night exactly at the line on the long side and leaves the middle out', () => {
    const at = (hours: number) => counts(find({ workouts, sets: lifted(0, () => false), metrics: nights(() => hours) }, NIGHT));
    expect(at(8)).toEqual([71, 0]);
    expect(at(7)).toEqual([0, 0]);
    expect(at(6.9)).toEqual([0, 71]);
  });

  it('reads the food of the day before, without days that were only partly logged', () => {
    const sets = lifted(0, () => false);
    // Training is on even days, so only the food of odd days counts.
    expect(counts(find({ workouts, sets, meals: meals(day => (day % 2 ? 2000 : 1200)) }, CALORIES))).toEqual([71, 0]);
    expect(counts(find({ workouts, sets, meals: meals(day => (day % 2 ? 1200 : 2000)) }, CALORIES))).toEqual([0, 71]);
    expect(counts(find({ workouts, sets, meals: meals(() => 900) }, CALORIES))).toEqual([0, 0]);
  });

  it('counts protein only on days when every meal recorded it', () => {
    const sets = lifted(0, () => false), food = meals(() => 1200, { protein: 180 });
    expect(counts(find({ workouts, sets, meals: food }, PROTEIN))).toEqual([71, 0]);
    expect(counts(find({ workouts, sets, meals: [...food, ...range(DAYS).map(day => ({ date: date(day), calories: 800 }))] }, PROTEIN))).toEqual([0, 0]);
  });

  it('leaves out today, which is not over', () => {
    const food = (days: number) => counts(find({ workouts, meals: meals(() => 2000) }, TRAINING_FOOD, days))[0];
    expect(food(101)).toBe(50);
    expect(food(102)).toBe(51);
  });

  it('takes a day without an entry for a day without only while such entries are made', () => {
    const activities = [20, 24, 28].map(day => ({ date: date(day + 1), type: 'walking', minutes: 90, km: 5 }));
    // Within a week of the walks on days 21 to 29 lie days 14 to 36.
    expect(counts(find({ workouts, sets: lifted(0, () => false), activities }, ACTIVITY))).toEqual([3, 8]);
    expect(counts(find({ workouts: workouts.slice(0, 10), meals: meals(() => 2000) }, TRAINING_FOOD))).toEqual([10, 16]);
    expect(counts(find({ workouts: workouts.slice(0, 10), metrics: nights(() => 8) }, TRAINING_SLEEP))).toEqual([10, 16]);
  });

  it('does not read the 0 that every meal stores as a day without caffeine', () => {
    const sets = lifted(0, () => false);
    expect(counts(find({ workouts, sets, meals: meals(() => 2000, { caffeine: 0 }) }, CAFFEINE))).toEqual([0, 0]);
    const drinks = { date: date(60), calories: 0, caffeine: 120 };
    expect(counts(find({ workouts, sets, meals: [...meals(() => 2000, { caffeine: 0 }), drinks] }, CAFFEINE))).toEqual([1, 6]);
  });

  it('counts days in a row from the last day off', () => {
    const threeOfFour = range(DAYS).filter(day => day % 4 !== 3);
    const input = { workouts: threeOfFour.map(day => ({ id: `w${day}`, date: date(day), name: 'Pull', minutes: 60, rated: false })), sets: threeOfFour.map(day => ({ date: date(day), exercise: 'Barbell Row', weight: day % 4 === 0 ? 108 : 100, reps: 8 })) };
    expect(find(input, IN_A_ROW)).toMatchObject({ verdict: 'clear', title: 'You lift more after a day off' });
  });

  describe('weeks on the scale', () => {
    const low = (day: number) => '1001110100010110100101'[Math.floor(day / 7)] === '1';
    /** Loses half a kilo in the weeks with less food and nothing in the others. */
    const kilos = (day: number) => 90 - 0.5 / 7 * range(day).filter(low).length;
    const weighed = (every: (day: number) => boolean) => range(DAYS).filter(every).map(day => ({ date: date(day), bodyweight: kilos(day), sleepHours: null, extras: 0 }));
    const food = meals(day => (low(day) ? 1500 : 2300));

    it('finds weight that follows the food of the week', () => {
      const pattern = find({ metrics: weighed(() => true), meals: food }, WEEKS);
      expect(pattern).toMatchObject({ verdict: 'clear', title: 'The scale ends lower in weeks with fewer calories' });
      expect(counts(pattern)).toEqual([10, 10]);
      expect(pattern.sides[0].mean!).toBeLessThan(pattern.sides[1].mean!);
    });

    it('does not let one reading decide where a week starts or ends', () => {
      expect(counts(find({ metrics: weighed(day => day % 7 === 0), meals: food }, WEEKS))).toEqual([0, 0]);
      expect(counts(find({ metrics: weighed(day => day % 7 === 0 || day % 7 === 2), meals: food }, WEEKS))).toEqual([10, 10]);
    });

    it('needs four full days of food in a week', () => {
      const daysOfFood = (count: number) => find({ metrics: weighed(() => true), meals: food.filter((_, day) => day % 7 < count) }, WEEKS);
      expect(counts(daysOfFood(3))).toEqual([0, 0]);
      expect(counts(daysOfFood(4))).toEqual([10, 10]);
    });

    it('adds workouts to the active time of a week, and leaves out weeks where one has no minutes', () => {
      // Seven walks of 60 minutes and three workouts of 60 make 10 hours.
      const activities = range(DAYS).map(day => ({ date: date(day), type: 'walking', minutes: 60, km: 5 }));
      const lifting = range(DAYS).filter(day => day % 7 < (low(day) ? 3 : 2)).map(day => ({ id: `w${day}`, date: date(day), name: 'Pull', minutes: 60, rated: false }));
      const active = (sessions: typeof lifting) => counts(find({ metrics: weighed(() => true), activities, workouts: sessions }, ACTIVE_WEEKS));
      expect(active(lifting)).toEqual([10, 10]);
      expect(active(lifting.map((workout, i) => (i ? workout : { ...workout, minutes: 0 })))).toEqual([9, 10]);
      expect(counts(find({ metrics: weighed(() => true), workouts: lifting }, ACTIVE_WEEKS))).toEqual([0, 0]);
    });

    it('says how much of the log can be compared, the largest gap first', () => {
      expect(comparableDays(timeline(DAYS, { metrics: weighed(day => day < 60), meals: food.slice(0, 90) }), goals)).toEqual([
        { need: 'nights', label: 'Nights', count: 0, of: 150 }, { need: 'weighIns', label: 'Weeks with weigh-ins', count: 8, of: 20 }, { need: 'food', label: 'Full days of food', count: 90, of: 149 },
      ]);
    });
  });

  it('rarely shows a link to a person who has none', () => {
    const lifts = [['Barbell Row', 'Lat Pulldown'], ['Incline Barbell Bench Press', 'Tricep Pushdown'], ['Leg Press', 'Seated Calf Raise']];
    const year = (seed: number) => {
      const { uniform, normal } = random(seed), days = range(350), trained = days.filter(() => uniform() < 0.55), some = (share: number) => days.filter(() => uniform() < share);
      return timeline(350, {
        workouts: trained.map(day => ({ id: `w${day}`, date: date(day), name: 'Day', minutes: 60, rated: false })),
        sets: trained.flatMap((day, i) => lifts[i % 3].map(exercise => ({ date: date(day), exercise, weight: 50 * (1 + day / 700) * (1 + 0.05 * normal()), reps: 8 }))),
        metrics: some(0.6).map(day => ({ date: date(day), bodyweight: 80 + 0.5 * normal(), sleepHours: 7.5 + normal(), extras: 0 })),
        meals: some(0.8).map(day => ({ date: date(day), calories: 1900 + 450 * normal(), protein: 140 + 40 * normal(), caffeine: uniform() < 0.3 ? 150 : 0 })),
        activities: some(0.5).map(day => ({ date: date(day), type: 'walking', minutes: 20 + 80 * uniform(), km: 3 })),
      });
    };
    const pages = range(80).map(seed => findPatterns(year(seed + 1), goals));
    expect(pages.filter(patterns => patterns.some(({ verdict }) => verdict === 'clear')).length / pages.length).toBeLessThan(0.075);
    // The rate means something only when most comparisons could be made.
    expect(pages.flat().filter(({ verdict }) => verdict === 'thin').length / pages.flat().length).toBeLessThan(0.15);
  });
});
