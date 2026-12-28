import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { LANDMARKS } from '@/lib/muscleInsights';
import { BODY_REGIONS, decodeBody, enclosedVolume, subdivide } from './bodyMesh';
import { bodyVolume, createBodyModel, fitBody, GIRTHS, morphCage, NO_OFFSETS, tapeLength } from './bodyShape';

const file = zlib.gunzipSync(fs.readFileSync(path.resolve(__dirname, '../../assets/avatar/body.bin')));
const cage = decodeBody(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
const surface = subdivide(cage.count, cage.quads);
const model = createBodyModel(cage, surface);
const average = { muscle: 0, weight: 0, ...NO_OFFSETS, abs: 0, definition: 0 };

describe('body mesh', () => {
  it('draws the same muscles the rest of the app tracks', () => {
    expect([...BODY_REGIONS].sort()).toEqual(Object.keys(LANDMARKS).sort());
    BODY_REGIONS.forEach((region, r) => expect(cage.fields[r].some(value => value > 0), region).toBe(true));
  });

  it('is closed, with every face pointing out', () => {
    const edges = new Set<number>();
    for (let i = 0; i < cage.quads.length; i++) {
      const next = i % 4 === 3 ? i - 3 : i + 1;
      const edge = cage.quads[i] * cage.count + cage.quads[next];
      expect(edges.has(edge)).toBe(false);
      edges.add(edge);
    }
    for (const edge of edges) expect(edges.has((edge % cage.count) * cage.count + Math.floor(edge / cage.count))).toBe(true);
    expect(enclosedVolume(cage.positions, cage.quads)).toBeGreaterThan(0);
  });

  it('mirrors the stored half', () => {
    for (let i = cage.midline; i < cage.half; i++) {
      const other = cage.half + i - cage.midline;
      expect(cage.positions[other * 3]).toBe(-cage.positions[i * 3]);
      expect(cage.positions[other * 3 + 1]).toBe(cage.positions[i * 3 + 1]);
    }
  });

  it('smooths without shifting or scaling values', () => {
    const ones = surface.apply(new Float32Array(cage.count).fill(1), 1);
    expect(Math.min(...ones)).toBeCloseTo(1, 4);
    expect(Math.max(...ones)).toBeCloseTo(1, 4);
    const all = surface.apply(cage.positions, 3);
    surface.at(20_000, cage.positions, 3).forEach((value, k) => expect(value).toBeCloseTo(all[60_000 + k], 4));
  });
});

describe('tape measure', () => {
  it('follows the outside of a shape', () => {
    expect(tapeLength([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1]])).toBeCloseTo(8);
    const circle = Array.from({ length: 360 }, (_, i): [number, number] => [Math.cos(i * Math.PI / 180), Math.sin(i * Math.PI / 180)]);
    expect(tapeLength(circle)).toBeCloseTo(2 * Math.PI, 2);
  });
});

describe('fitting a body', () => {
  const person = { heightCm: 180, weightKg: 82, bodyFatPercent: 18 };

  it('matches the logged weight at the estimated density', () => {
    for (const target of [person, { ...person, weightKg: 68, bodyFatPercent: 12 }, { ...person, weightKg: 100, bodyFatPercent: 30 }]) {
      expect(model.volume(fitBody(model, target), target.heightCm)).toBeCloseTo(bodyVolume(target.weightKg, target.bodyFatPercent), 1);
    }
  });

  it('reads the logged centimetres on its own tape', () => {
    const girths = {
      waist: 86, chest: 103, neck: 39, armLeft: 36, armRight: 35, forearmLeft: 29.5, forearmRight: 29, wrist: 17.5,
      thighLeft: 58, thighRight: 57, calfLeft: 38.5, calfRight: 38,
    };
    const shape = fitBody(model, { ...person, girths });
    const measured = model.measure(shape, person.heightCm);
    for (const girth of GIRTHS) expect(Math.abs(measured[girth] - girths[girth]), girth).toBeLessThan(0.2);
    expect(model.volume(shape, person.heightCm)).toBeCloseTo(bodyVolume(82, 18), 1);
  });

  it('leaves alone what was not measured', () => {
    const plain = model.measure(fitBody(model, person), person.heightCm);
    const shape = fitBody(model, { ...person, girths: { forearmLeft: plain.forearmLeft + 3, neck: plain.neck + 2 } });
    const measured = model.measure(shape, person.heightCm);
    expect(measured.forearmLeft).toBeCloseTo(plain.forearmLeft + 3, 0);
    expect(measured.neck).toBeCloseTo(plain.neck + 2, 0);
    for (const girth of ['forearmRight', 'armLeft', 'wrist', 'thighLeft', 'calfLeft'] as const) expect(Math.abs(measured[girth] - plain[girth]), girth).toBeLessThan(0.5);
  });

  it('lays each tape where a person would', () => {
    const tape = model.measure(average, 175);
    const between = (girth: keyof typeof tape, low: number, high: number) => { expect(tape[girth], girth).toBeGreaterThan(low); expect(tape[girth], girth).toBeLessThan(high); };
    between('neck', 33, 40);
    between('forearmLeft', 23, 29);
    between('wrist', 14, 18);
    between('thighLeft', 48, 60);
    expect(tape.wrist).toBeLessThan(tape.forearmLeft);
    expect(tape.forearmLeft).toBeLessThan(tape.armLeft + 2);
  });

  it('keeps left and right apart', () => {
    const positions = morphCage(cage, { ...average, armLeft: 1 });
    expect(positions.some((value, i) => i < cage.half * 3 && value !== cage.positions[i])).toBe(true);
    expect(positions.some((value, i) => i >= cage.half * 3 && value !== cage.positions[i])).toBe(false);
  });

  it('grows with weight and never breaks at the extremes', () => {
    const waist = (weightKg: number, bodyFatPercent: number) => model.measure(fitBody(model, { heightCm: 170, weightKg, bodyFatPercent }), 170).waist;
    expect(waist(60, 12)).toBeLessThan(waist(75, 20));
    expect(waist(75, 20)).toBeLessThan(waist(95, 32));
    for (const weightKg of [35, 220]) {
      for (const value of Object.values(fitBody(model, { heightCm: 170, weightKg, bodyFatPercent: 45 }))) expect(Number.isFinite(value)).toBe(true);
    }
  });
});
