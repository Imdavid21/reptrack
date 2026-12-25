import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline } from '@/lib/avatar/timeline';
import { findings } from './findings';
import { readGoals } from './goals';

const DAYS = 120;
const date = (day: number) => new Date(Date.UTC(2030, 0, 1 + day)).toISOString().slice(0, 10);
const everyDay = Array.from({ length: DAYS }, (_, day) => day);
type Input = Parameters<typeof buildBodyTimeline>[0];
const timeline = (input: Partial<Input>) => buildBodyTimeline({
  today: date(DAYS - 1), metrics: [], checkins: [], workouts: [], activities: [], meals: [], water: [], sets: [], ...input,
}) as BodyTimeline;
const weighed = (kilos: (day: number) => number, sleptOn: (day: number) => boolean = () => false): Input['metrics'] =>
  everyDay.map(day => ({ date: date(day), bodyweight: kilos(day), sleepHours: sleptOn(day) ? 7 : null, extras: 0 }));
const titles = (input: Partial<Input>, goals = {}, energy: Parameters<typeof findings>[2] = null) => findings(timeline(input), readGoals(goals), energy).map(finding => finding.title);

describe('what stands out', () => {
  it('says nothing when nothing does', () => {
    expect(titles({ metrics: weighed(() => 80) })).toEqual([]);
  });

  it('tells where weight is going, seen from the goal', () => {
    const at = (kilos: (day: number) => number, goalWeightKg: number) => findings(timeline({ metrics: weighed(kilos), goalWeightKg }), readGoals({}), null)[0];
    expect(at(() => 80, 75)).toEqual({ title: 'Your weight is holding steady', detail: 'No change in 3 months, 5.0 kg above your goal of 75 kg.', to: '/app/dataroom/body', range: '3M' });
    expect(at(day => 80 - day * 0.05, 70)?.title).toBe('Your weight is moving toward your goal');
    expect(at(day => 80 + day * 0.05, 70)?.title).toBe('Your weight is moving away from your goal');
    expect(at(day => 60 + day * 0.05, 70)?.detail).toMatch(/kg below your goal of 70 kg/);
    expect(at(() => 75, 75)?.detail).toBe('No change in 3 months, at your goal of 75 kg.');
  });

  it('notices a food log that does not fit the scale, beyond what water explains', () => {
    const input = { metrics: weighed(day => (day < 70 ? 80 : 80.5)), meals: everyDay.map(day => ({ date: date(day), calories: 2000 })) };
    const burning = (expenditure: number) => everyDay.map(day => ({ date: date(day), expenditure }));
    const [finding] = findings(timeline(input), readGoals({}), burning(2340));
    expect(finding).toMatchObject({ detail: 'By the log you would have lost 4.0 kg in 13 weeks. On the scale you gained 0.5 kg.', to: '/app/dataroom/nutrition', range: '3M' });
    expect(titles(input, {}, burning(2080))).toEqual([]);
    expect(titles(input, {}, null)).toEqual([]);
  });

  describe('lifts', () => {
    const names = ['Barbell Row', 'Leg Press', 'Lat Pulldown', 'Hammer Curl', 'Seated Calf Raise'];
    /** Six sessions each inside the last three months, going from 50 kg to the given weight. */
    const lifted = (ends: number[]) => ends.flatMap((end, lift) => [40, 50, 60, 100, 110, 119].map((day, i) => ({ date: date(day), exercise: names[lift], weight: i < 3 ? 50 : end, reps: 8 })));

    it('counts how many moved and names examples', () => {
      const [finding] = findings(timeline({ sets: lifted([60, 55, 50, 40, 65]) }), readGoals({}), null);
      expect(finding.title).toBe('3 of 5 lifts went up in 3 months');
      expect(finding.detail).toMatch(/\+\d+%.*\. Down: Hammer Curl −20%\.$/);
    });

    it('turns around when most of them slip, and is silent with too few or too little change', () => {
      expect(titles({ sets: lifted([40, 45, 50, 40, 65]) })[0]).toBe('3 of 5 lifts went down in 3 months');
      expect(titles({ sets: lifted([60, 60, 60, 60]) }).join()).not.toContain('lifts went');
      expect(titles({ sets: lifted([51, 50, 51, 50, 50]) }).join()).not.toContain('lifts went');
    });
  });

  it('names the muscles furthest below a useful amount of work', () => {
    const finding = findings(timeline({ sets: [115, 117].flatMap(day => Array.from({ length: 40 }, () => ({ date: date(day), exercise: 'Leg Press', weight: 100, reps: 10 }))) }), readGoals({}), null)[0];
    expect(finding.title).toMatch(/ and \d+ more get too little work$/);
    expect(finding.title).not.toMatch(/quads/i);
    expect(finding.detail).toMatch(/^No sets in the last 4 weeks\. Growth takes at least \d+, \d+ and \d+ a week\.$/);
  });

  it('compares food with the goals once enough days have a full log', () => {
    // Today is not over, so its small breakfast says nothing yet.
    const meals = (days: number, protein: number, calories: number) => [...everyDay.slice(-days - 1, -1).map(day => ({ date: date(day), calories, protein })), { date: date(DAYS - 1), calories: 300, protein: 5 }];
    expect(titles({ meals: meals(20, 100, 2000) }, { daily_protein_goal: 150, daily_calorie_goal: 2000 })).toEqual(['Protein is 50 g a day short']);
    expect(titles({ meals: meals(20, 148, 2500) }, { daily_protein_goal: 150, daily_calorie_goal: 2000 })).toEqual(['You eat 500 kcal a day more than planned']);
    expect(titles({ meals: meals(20, 148, 2100) }, { daily_protein_goal: 150, daily_calorie_goal: 2000 })).toEqual([]);
    expect(titles({ meals: meals(5, 100, 3000) }, { daily_protein_goal: 150, daily_calorie_goal: 2000 })).toEqual([]);
  });

  it('asks for sleep only from someone who logs it', () => {
    expect(titles({ metrics: weighed(() => 80, day => day % 4 === 0) })).toEqual(['Most nights are missing from your log']);
    expect(titles({ metrics: weighed(() => 80, day => day % 4 !== 0) })).toEqual([]);
    expect(titles({ metrics: weighed(() => 80) })).toEqual([]);
  });
});
