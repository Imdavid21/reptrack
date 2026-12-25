import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeBody } from '../avatar/bodyMesh';
import { exerciseLibrary } from '../exerciseLibrary';
import { findMovement, MOVEMENT_NAMES } from './catalog';
import type { Movement } from './families';
import { outlineOf } from './framing';
import { length, sub } from './math';
import { decodeRig } from './rig';
import { isDrawn, muscleFill, workedMuscles } from './muscles';
import { SIDES, Skeleton } from './skeleton';
import { cycleSeconds, progressAt } from './timing';
import { bestView } from './viewpoint';

const unpack = (name: string) => { const data = gunzipSync(readFileSync(`src/assets/avatar/${name}.bin`)); return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer; };
const cage = decodeBody(unpack('body'));
const lowest = cage.positions.reduce((low, value, i) => (i % 3 === 1 ? Math.min(low, value) : low), Infinity);
const body = new Skeleton(decodeRig(unpack('rig'), cage, lowest));
const PHASES = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const movements: [string, Movement][] = MOVEMENT_NAMES.map(name => [name, findMovement(name)!]);

describe('the catalogue', () => {
  it('has a movement for every exercise in the library', () => {
    expect(Object.values(exerciseLibrary).flat().map(exercise => exercise.name).filter(name => !findMovement(name))).toEqual([]);
  });
  it('finds names as they are written in plans and old logs', () => {
    for (const name of ['push ups', 'Lateral raise', 'Half-Kneeling Hip Flexor Stretch (60 sec/side)', 'Rear Delt Fly + Lat Raise', 'leg press (high & wide)']) expect(findMovement(name), name).not.toBeNull();
  });
  it('shows nothing for an exercise it does not know', () => {
    expect(findMovement('Underwater basket weaving')).toBeNull();
    expect(findMovement('')).toBeNull();
  });
});

describe.each(movements)('%s', (_, movement) => {
  const frames = PHASES.map(phase => { const { pose, gear } = movement.at(body, phase); return { phase, pose, gear, placed: body.place(pose) }; });

  it('keeps hands and feet where the exercise needs them', () => {
    for (const { phase, pose, placed } of frames) for (const side of SIDES) {
      expect(length(sub(body.handAt(placed, side), pose.hands[side].at)), `hand ${side} at ${phase}`).toBeLessThan(0.3);
      const foot = pose.feet[side], ankle = placed[`foot.${side}`].at;
      if (foot.follow !== undefined) expect(length(sub(ankle, foot.at)), `ankle ${side} at ${phase}`).toBeLessThan(0.35);
      else expect(length(sub(placed[`toes.${side}`].at, foot.at)), `foot ${side} at ${phase}`).toBeLessThan(0.9);
    }
  });

  it('stays above the floor', () => {
    for (const { phase, placed } of frames) for (const [name, { at }] of Object.entries(placed)) {
      expect(at.every(Number.isFinite), `${name} at ${phase}`).toBe(true);
      expect(at[1], `${name} at ${phase}`).toBeGreaterThan(name.startsWith('toes') ? 0 : 0.14);
    }
  });

  it('moves without jumps', () => {
    const total = cycleSeconds(movement), step = total / 120;
    let before = body.place(movement.at(body, progressAt(movement, 0)).pose);
    for (let i = 1; i <= 120; i++) {
      const now = body.place(movement.at(body, progressAt(movement, i * step)).pose);
      for (const name of ['hand.L', 'hand.R', 'forearm.L', 'forearm.R', 'shin.L', 'shin.R', 'foot.L', 'foot.R', 'head'] as const) {
        expect(length(sub(now[name].at, before[name].at)) / step, `${name} after ${(i * step).toFixed(2)} s`).toBeLessThan(30);
      }
      before = now;
    }
  });

  it('gives equipment real sizes and says what to look out for', () => {
    for (const { gear } of frames) for (const part of gear) {
      const numbers = part.kind === 'rod' ? [...part.a, ...part.b, part.radius] : [...part.at, ...part.size, ...part.turn];
      expect(numbers.every(Number.isFinite)).toBe(true);
      expect(part.kind === 'rod' ? part.radius : Math.min(...part.size)).toBeGreaterThan(0);
    }
    expect(movement.cues).toHaveLength(2);
    expect(outlineOf(body, movement).length).toBeGreaterThan(20);
  });
});

describe('the muscles', () => {
  it('are known for every movement, each named once', () => {
    for (const [name] of movements) {
      const worked = workedMuscles(name), all = [...worked?.main ?? [], ...worked?.assisting ?? []];
      expect(worked?.main.length, name).toBeGreaterThan(0);
      expect(new Set(all).size, name).toBe(all.length);
    }
  });
  it('fit the kind of exercise', () => {
    const main = (name: string) => workedMuscles(name)?.main;
    expect(main('Machine Chest Press')).toEqual(['Mid Chest']);
    expect(main('Smith Machine Incline Press')).toEqual(['Upper Chest']);
    expect(main('Machine Dip')).toContain('Lower Chest');
    expect(main('Cable Kickback')).toEqual(['Glutes']);
    expect(main('Tricep Kickback')).toEqual(['Triceps']);
    expect(main('Reverse Nordic')).toEqual(['Quads']);
    expect(main('Machine Row')).toContain('Lats');
    expect(main('Knitting')).toBeUndefined();
  });
  it('are coloured more strongly the more they work', () => {
    const fill = muscleFill(workedMuscles('Lat Pulldown')).filter(Boolean);
    expect(new Set(fill).size).toBe(2);
    expect(muscleFill(null).every(value => value === 0)).toBe(true);
  });
  it('decide the side the figure is seen from', () => {
    const view = (name: string) => bestView(body, findMovement(name)!, workedMuscles(name)).view;
    for (const name of ['Lat Pulldown', 'Barbell Row', 'Romanian Deadlift', 'Standing Calf Raise']) expect(view(name), name).toBeGreaterThan(90);
    for (const name of ['Barbell Curl', 'Pec Deck', 'Barbell Squat']) expect(view(name), name).toBeLessThan(90);
    expect(isDrawn('Shins')).toBe(false);
  });
});

describe('the pace', () => {
  it('goes out, pauses, comes back and starts again', () => {
    const press = findMovement('Barbell Bench Press')!, total = cycleSeconds(press);
    expect(progressAt(press, 0)).toBe(0);
    expect(progressAt(press, press.pace![0] + 0.01)).toBe(1);
    expect(progressAt(press, total - 0.01)).toBe(0);
    expect(progressAt(press, total + 0.4)).toBeCloseTo(progressAt(press, 0.4), 6);
  });
  it('holds still where nothing moves', () => {
    expect(progressAt(findMovement('Plank')!, 3)).toBe(0);
  });
});
