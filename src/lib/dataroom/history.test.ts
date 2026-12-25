import { describe, expect, it } from 'vitest';
import { buildBodyTimeline, type BodyTimeline, type TimelineInput } from '@/lib/avatar/timeline';
import { localDateKey } from '@/lib/dateKey';
import { buildHistory, dayLabel, dayLine, entriesOf, entryLine, kindsIn, monthsOf, readSleep, readWeight, splitHours, type DayLog, type WorkoutRow } from './history';

const day = (offset: number) => new Date(Date.UTC(2030, 0, 1 + offset)).toISOString().slice(0, 10);
const nothing: Omit<TimelineInput, 'today'> = { metrics: [], checkins: [], sets: [], workouts: [], activities: [], meals: [], water: [] };
const weighIn = (offset: number, kg = 80) => ({ date: day(offset), bodyweight: kg, sleepHours: null, extras: 0 });
const workout = (id: string, offset: number, more: Partial<WorkoutRow> = {}): WorkoutRow => ({ id, date: day(offset), day_name: 'Push A', is_skipped: false, workout_duration_minutes: null, estimated_net_kcal: null, ...more });
const setsOf = (workoutId: string, offset: number, count: number) => Array.from({ length: count }, () => ({ date: day(offset), exercise: 'Lat Pulldown', weight: 50, reps: 10, workoutId }));
const build = (input: Partial<TimelineInput>, workouts: WorkoutRow[] = [], last = 40) => buildHistory(buildBodyTimeline({ ...nothing, today: day(last), heightCm: 180, ...input }) as BodyTimeline, workouts);
const on = (history: DayLog[], offset: number) => history.find(log => log.date === day(offset))!;

describe('buildHistory', () => {
  it('lists the days with an entry, newest first, and today in any case', () => {
    expect(build({ metrics: [weighIn(3), weighIn(5)] }).map(log => log.date)).toEqual([day(40), day(5), day(3)]);
    expect(build({ metrics: [weighIn(40)] }).map(log => log.date)).toEqual([day(40)]);
  });

  it('says how many days are missing before a day once there are three', () => {
    const history = build({ metrics: [weighIn(10), weighIn(13), weighIn(17), weighIn(18)] }, [], 19);
    expect(history.map(log => [log.date, log.gap])).toEqual([[day(19), 0], [day(18), 0], [day(17), 3], [day(13), 0], [day(10), 0]]);
  });

  it('tells workouts from empty and skipped ones and puts them last', () => {
    const rows = [workout('skipped', 2, { is_skipped: true }), workout('empty', 2), workout('timed', 2, { workout_duration_minutes: 45 }), workout('lifted', 2, { estimated_net_kcal: 301.4 })];
    const { sessions } = on(build({ sets: setsOf('lifted', 2, 3) }, rows), 2);
    expect(sessions.map(({ id, state, sets, minutes }) => [id, state, sets, minutes])).toEqual([['timed', 'done', 0, 45], ['lifted', 'done', 3, 0], ['empty', 'empty', 0, 0], ['skipped', 'skipped', 0, 0]]);
    expect(sessions.map(session => session.kcal)).toEqual([null, 301.4, null, null]);
  });

  it('never turns something that was not recorded into zero', () => {
    const history = build({ meals: [{ date: day(1), calories: 500 }, { date: day(1), calories: 700, protein: 20 }, { date: day(2), calories: 0, protein: 0 }] });
    expect(on(history, 1)).toMatchObject({ food: { kcal: 1200, protein: null, foods: 2 }, waterLitres: null, weightKg: null, sleepHours: null, checkin: null });
    expect(on(history, 2).food).toEqual({ kcal: 0, protein: 0, foods: 1 });
  });
});

describe('kinds and months', () => {
  it('offer only what was ever logged', () => {
    expect(kindsIn(build({ metrics: [weighIn(1)] })).map(kind => kind.value)).toEqual(['all', 'body']);
    expect(kindsIn(build({ metrics: [weighIn(1)] }, [workout('skipped', 1, { is_skipped: true })])).map(kind => kind.label)).toEqual(['All', 'Workouts', 'Body']);
  });

  it('name the year when it is another one', () => {
    const history = build({ metrics: [weighIn(-1), weighIn(0)] });
    expect(monthsOf(history, 'body').map(month => [month.key, month.title, month.count])).toEqual([['2030-01', 'January', '1 weigh-in'], ['2029-12', 'December 2029', '1 weigh-in']]);
  });

  it('open the newest months until a week of rows is in view', () => {
    const history = build({ metrics: [40, 39, 20, 19, 18, 17, 16, 15, -5].map(offset => weighIn(offset)) });
    expect(monthsOf(history, 'body').map(month => [month.logs.length, month.recent])).toEqual([[2, true], [6, true], [1, false]]);
  });

  it('count what took place, and leave out days without the kind', () => {
    const rows = [workout('a', 1), workout('b', 1), workout('empty', 2), workout('skipped', 3, { is_skipped: true })];
    const history = build({ sets: [...setsOf('a', 1, 2), ...setsOf('b', 1, 1)], activities: [{ date: day(1), type: 'walking', minutes: 20, km: 2 }, { date: day(1), type: 'cycling', minutes: 60, km: 20 }], metrics: [weighIn(4)] }, rows);
    expect(monthsOf(history, 'workouts')).toMatchObject([{ count: '2 workouts', logs: [{ date: day(3) }, { date: day(2) }, { date: day(1) }] }]);
    expect(monthsOf(history, 'activity')).toMatchObject([{ count: '2 activities' }]);
    expect(monthsOf(history, 'all').map(month => month.count)).toEqual(['', '4 days logged']);
    expect(monthsOf(history, 'sleep')).toEqual([]);
  });
});

describe('a day', () => {
  const full = on(build({
    metrics: [{ date: day(2), bodyweight: 80.25, sleepHours: 7.33, extras: 0 }], water: [{ date: day(2), litres: 1.5 }], sets: setsOf('push', 2, 12),
    meals: [{ date: day(2), calories: 1200, protein: 60 }, { date: day(2), calories: 834.6, protein: 41.2 }],
    activities: [{ id: 'walk', date: day(2), type: 'walking', minutes: 24, km: 2, calories: 70 }, { id: 'boxing', date: day(2), type: 'boxing', minutes: 65, km: 0, calories: 0 }],
    checkins: [{ date: day(2), bodyFatPercent: 18, waist_cm: 85, chest_cm: 100 }],
  }, [workout('push', 2, { workout_duration_minutes: 75, estimated_net_kcal: 401.5 }), workout('skipped', 2, { is_skipped: true })]), 2);

  it('holds every record with where it leads', () => {
    expect(entriesOf(full).map(({ name, facts, value }) => [name, facts, value])).toEqual([
      ['Push A', ['12 sets', '1 h 15 m'], 'about 402 kcal'],
      ['Push A', ['Skipped'], undefined],
      ['Boxing', [null, '1 h 5 m'], undefined],
      ['Walking', ['2 km', '24 min'], 'about 70 kcal'],
      ['Food', ['101 g protein', '2 foods'], '2,035 kcal'],
      ['Water', [], '1.5 L'],
      ['Weight', [], '80.25 kg'],
      ['Sleep', [], '7 h 20 m'],
      ['Measurements', ['Waist 85 cm, chest 100 cm, body fat 18%'], undefined],
    ]);
    expect(entriesOf(full).map(({ to, edit }) => to ?? edit?.what)).toEqual([
      '/app/dataroom/workout/push', undefined, 'activity', 'activity', `/app/dataroom/nutrition?day=${day(2)}`, undefined, 'weight', 'sleep', 'measurements',
    ]);
  });

  it('can be narrowed to a kind', () => {
    expect(entriesOf(full, 'body').map(entryLine)).toEqual([{ name: '80.25 kg', facts: [] }, { name: 'Measurements', facts: ['Waist 85 cm, chest 100 cm, body fat 18%'] }]);
    expect(entriesOf(full, 'activity').map(entryLine)).toEqual([{ name: 'Boxing', facts: [null, '1 h 5 m', null] }, { name: 'Walking', facts: ['2 km', '24 min', 'about 70 kcal'] }]);
    expect(entriesOf(full, 'food').map(entryLine)).toEqual([{ name: '2,035 kcal', facts: ['101 g protein', '2 foods'] }]);
  });

  it('is summed up in a line', () => {
    expect(dayLine(full)).toEqual({ name: 'Push A', facts: ['2,035 kcal eaten', '80.25 kg', '7 h 20 m sleep', 'Boxing 1 h 5 m, walking 2 km, measurements'] });
  });

  it('names a workout done more than once, and an empty or skipped one only when there is nothing else', () => {
    const rows = [workout('a', 1), workout('b', 1), workout('c', 1, { day_name: 'Legs' }), workout('empty', 1), workout('d', 2, { day_name: ' ' }), workout('e', 3, { is_skipped: true })];
    const history = build({ sets: ['a', 'b', 'c'].flatMap(id => setsOf(id, 1, 1)) }, rows);
    expect([1, 2, 3].map(offset => dayLine(on(history, offset)).name)).toEqual(['Push A twice, Legs', 'Workout, no sets', 'Push A, skipped']);
  });

  it('mentions water only when there is nothing else, and says when there is nothing at all', () => {
    const history = build({ water: [{ date: day(1), litres: 0.25 }, { date: day(2), litres: 2 }], metrics: [weighIn(2)] });
    expect(dayLine(on(history, 1))).toEqual({ name: '', facts: ['0.25 L water'] });
    expect(dayLine(on(history, 2)).facts.filter(Boolean)).toEqual(['80 kg']);
    expect(dayLine(on(history, 40)).facts).toEqual(['Nothing logged yet']);
  });

  it('is called today or by its weekday', () => {
    expect(dayLabel(localDateKey())).toBe('Today');
    expect(dayLabel(day(2))).toBe('Thu, Jan 3');
  });
});

describe('what is typed', () => {
  it('is read as a weight to 0.01 kg, or not at all', () => {
    expect(['80', '80.456', '80,45', '25', '350'].map(readWeight)).toEqual([80, 80.46, 80.45, 25, 350]);
    expect(['', 'abc', '0', '24.9', '350.1', '-80'].map(readWeight)).toEqual([null, null, null, null, null, null]);
  });

  it('is read as sleep above 0 and up to 24 hours, or not at all', () => {
    expect([readSleep('7', '20'), readSleep('', '45'), readSleep('7.5', ''), readSleep('24', '0')]).toEqual([7.33, 0.75, 7.5, 24]);
    expect([readSleep('', ''), readSleep('0', '0'), readSleep('24', '1'), readSleep('-1', '90')]).toEqual([null, null, null, null]);
  });

  it('comes back to the minute after it was stored', () => {
    for (let total = 1; total <= 1440; total++) {
      const typed = { hours: Math.floor(total / 60), minutes: total % 60 };
      expect(splitHours(readSleep(String(typed.hours), String(typed.minutes))!)).toEqual(typed);
    }
  });
});
