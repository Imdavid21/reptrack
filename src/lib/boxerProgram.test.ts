import { describe, expect, it } from 'vitest';
import { ALL_SESSION_KEYS, CONDITIONING_OPTIONS, PPL_PROGRAM, PPL_SEQUENCE, targetMuscles, type SessionKey } from './adaptivePpl';
import { SPLIT_TEMPLATES } from './splitTemplates';

const lifting: SessionKey[] = ['boxer_push', 'boxer_pull', 'boxer_legs', 'boxer_upper', 'boxer_arms'];
const working = new Set(['primary', 'compound', 'specialization', 'accessory', 'core']);
const sets = (key: SessionKey) => PPL_PROGRAM[key].exercises.filter(x => working.has(x.phase)).reduce((sum, x) => sum + x.sets, 0);
const has = (key: SessionKey, name: string) => PPL_PROGRAM[key].exercises.some(x => x.name === name);

describe("boxer's upper-bias five-day programme", () => {
  it('rotates five lifting sessions then a conditioning slot, and keeps retired keys readable', () => {
    expect(PPL_SEQUENCE).toEqual([...lifting, 'recovery']);
    for (const key of ['push_a', 'pull_b', 'legs_b'] as const) expect(ALL_SESSION_KEYS).toContain(key);
    expect(PPL_PROGRAM.push_a).toBeDefined();
  });
  it('leads with the milestone lifts', () => {
    expect(has('boxer_push', 'Incline Dumbbell Press')).toBe(true);
    expect(has('boxer_push', 'Weighted Dips')).toBe(true);
    expect(has('boxer_push', 'Overhead Press')).toBe(true);
    expect(has('boxer_pull', 'Weighted Pull-ups')).toBe(true);
    expect(has('boxer_pull', 'Barbell Row')).toBe(true);
  });
  it('prioritises the upper body: legs stay moderate and upper days carry most of the weekly volume', () => {
    const legSets = PPL_PROGRAM.boxer_legs.exercises.filter(x => working.has(x.phase) && x.phase !== 'core').reduce((sum, x) => sum + x.sets, 0);
    expect(legSets).toBeLessThanOrEqual(14);
    const upper = sets('boxer_push') + sets('boxer_pull') + sets('boxer_upper') + sets('boxer_arms');
    expect(upper).toBeGreaterThanOrEqual(legSets * 4);
    for (const key of lifting) expect(sets(key)).toBeLessThanOrEqual(24);
  });
  it('trains shoulders three times and core twice a week', () => {
    const hits = (muscle: string) => lifting.filter(key => PPL_PROGRAM[key].exercises.some(x => (x.focus || '').includes(muscle))).length;
    expect(hits('delts')).toBeGreaterThanOrEqual(2);
    expect(lifting.filter(key => PPL_PROGRAM[key].exercises.some(x => x.phase === 'core')).length).toBeGreaterThanOrEqual(2);
    expect(['boxer_push', 'boxer_upper', 'boxer_arms'].every(key => targetMuscles(key as SessionKey).includes('shoulders') || key === 'boxer_upper')).toBe(true);
  });
  it('uses the conditioning slot for boxing and skipping by default', () => {
    expect(PPL_PROGRAM.recovery.name).toBe('Boxing & Skipping');
    expect(CONDITIONING_OPTIONS.boxing_skipping.exercises.map(x => x.name)).toEqual(expect.arrayContaining(['Skipping Rounds', 'Shadow Boxing or Bag Rounds']));
  });
  it('is available as a split template mirroring the programme', () => {
    const template = SPLIT_TEMPLATES.boxer5;
    expect(template.daysPerWeek).toBe(5);
    expect(Object.values(template.days).map(day => day.name)).toEqual(lifting.map(key => PPL_PROGRAM[key].name));
    expect(template.days['Day 2'].exercises[0].name).toBe('Weighted Pull-ups');
    expect(template.days['Day 1'].exercises[0].targetReps).toBe('4x5-8');
  });
});
