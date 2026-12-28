/**
 * Turns scale and tape readings into a body.
 *
 * The figure is solved, not styled: its volume matches the logged weight at the estimated body density, and a tape
 * laid around its neck, chest, waist, arms, wrists, thighs and calves reads the logged centimetres.
 */
import { enclosedVolume, type BodyCage, type Subdivision, type TapeName } from './bodyMesh';

export interface ShapeParams {
  /** -1 slight, 0 average, 1 very muscular. */
  muscle: number;
  /** -1 thin, 0 average, 1 solid. From 1 to 2 the build softens towards the heaviest sculpt. */
  weight: number;
  waist: number;
  chest: number;
  neck: number;
  armLeft: number;
  armRight: number;
  forearmLeft: number;
  forearmRight: number;
  wrist: number;
  thighLeft: number;
  thighRight: number;
  calfLeft: number;
  calfRight: number;
  /** 0 hidden, 1 clearly visible. */
  abs: number;
  /** Depth of the grooves between muscles, in mesh units. */
  definition: number;
}

/** Each tape reading, the morph that answers it and the side it is taken on. Wide parts come first, so the parts next to them settle on top. */
const GIRTH_MORPH = {
  waist: { morph: 'waist', side: 'both' },
  chest: { morph: 'chest', side: 'both' },
  neck: { morph: 'neck', side: 'both' },
  armLeft: { morph: 'arm', side: 'left' },
  armRight: { morph: 'arm', side: 'right' },
  forearmLeft: { morph: 'forearm', side: 'left' },
  forearmRight: { morph: 'forearm', side: 'right' },
  wrist: { morph: 'wrist', side: 'both' },
  thighLeft: { morph: 'thigh', side: 'left' },
  thighRight: { morph: 'thigh', side: 'right' },
  calfLeft: { morph: 'calf', side: 'left' },
  calfRight: { morph: 'calf', side: 'right' },
} as const satisfies Record<string, { morph: TapeName; side: 'both' | 'left' | 'right' }>;

export type Girth = keyof typeof GIRTH_MORPH;
export const GIRTHS = Object.keys(GIRTH_MORPH) as Girth[];
export type Girths = Record<Girth, number>;
export type TapeOffsets = Pick<ShapeParams, Girth>;

export const NO_OFFSETS = Object.fromEntries(GIRTHS.map(girth => [girth, 0])) as TapeOffsets;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Morph weights for a shape. Left and right differ only for limbs. */
function morphWeights(shape: ShapeParams): { name: string; left: number; right: number }[] {
  const out: { name: string; left: number; right: number }[] = [];
  const add = (name: string, left: number, right = left) => { if (left || right) out.push({ name, left, right }); };

  // Muscle and weight blend across a 3 × 3 grid of sculpted builds; the average build is the cage itself.
  // Past the solid build, extra weight is mostly fat, so it heads for the heavy sculpt with the least muscle.
  const soft = clamp(shape.weight - 1, 0, 1), solid = Math.min(1, shape.weight);
  const muscle = [['muscle-', Math.max(0, -shape.muscle)], ['', 1 - Math.abs(shape.muscle)], ['muscle+', Math.max(0, shape.muscle)]] as const;
  const weight = [['weight-', Math.max(0, -solid)], ['', 1 - Math.abs(solid)], ['weight+', Math.max(0, solid)]] as const;
  for (const [m, mShare] of muscle) {
    for (const [w, wShare] of weight) {
      const isHeaviest = m === 'muscle-' && w === 'weight+';
      if (m || w) add([m, w].filter(Boolean).join(' '), mShare * wShare * (1 - soft) + (isHeaviest ? soft : 0));
    }
  }

  for (const girth of GIRTHS) {
    const { morph, side } = GIRTH_MORPH[girth];
    const amount = shape[girth];
    add(`${morph}${amount < 0 ? '-' : '+'}`, side === 'right' ? 0 : Math.abs(amount), side === 'left' ? 0 : Math.abs(amount));
  }
  add('abs', shape.abs);
  return out;
}

/** Cage positions for a shape. */
export function morphCage(cage: BodyCage, shape: ShapeParams, out = new Float32Array(cage.positions.length)): Float32Array {
  out.set(cage.positions);
  for (const { name, left, right } of morphWeights(shape)) {
    const delta = cage.morphs[name];
    if (!delta) continue;
    const split = cage.half * 3, middle = cage.midline * 3, centre = (left + right) / 2;
    for (let i = 0; i < middle; i++) out[i] += delta[i] * centre;
    if (left) for (let i = middle; i < split; i++) out[i] += delta[i] * left;
    if (right) for (let i = split; i < out.length; i++) out[i] += delta[i] * right;
  }
  return out;
}

/** Length of a tape pulled tight around a set of points in a plane: the perimeter of their convex hull. */
export function tapeLength(points: [number, number][]): number {
  if (points.length < 3) return 0;
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list: [number, number][]) => {
    const hull: [number, number][] = [];
    for (const point of list) {
      while (hull.length > 1 && turn(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) hull.pop();
      hull.push(point);
    }
    hull.pop();
    return hull;
  };
  const hull = [...chain(sorted), ...chain(sorted.reverse())];
  return hull.reduce((sum, point, i) => {
    const next = hull[(i + 1) % hull.length];
    return sum + Math.hypot(point[0] - next[0], point[1] - next[1]);
  }, 0);
}

interface TapePoint { base: [number, number]; morphs: Map<string, [number, number]> }

export interface BodyModel {
  cage: BodyCage;
  surface: Subdivision;
  /** Standing height of the average build, in mesh units, and the level of its soles. */
  height: number;
  floor: number;
  measure(shape: ShapeParams, heightCm: number): Girths;
  /** Litres. */
  volume(shape: ShapeParams, heightCm: number): number;
}

export function createBodyModel(cage: BodyCage, surface: Subdivision): BodyModel {
  const skin = surface.apply(cage.positions, 3);
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < skin.length; i += 3) { low = Math.min(low, skin[i]); high = Math.max(high, skin[i]); }
  const height = high - low;

  // Where each tape crosses the skin, as fixed points that move with the morphs.
  const tapePoints = (name: TapeName): TapePoint[] => {
    const { part, point, normal } = cage.tapes[name];
    const size = Math.hypot(...normal);
    const n = normal.map(x => x / size);
    const helper = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = [n[1] * helper[2] - n[2] * helper[1], n[2] * helper[0] - n[0] * helper[2], n[0] * helper[1] - n[1] * helper[0]];
    const uSize = Math.hypot(...u);
    for (let k = 0; k < 3; k++) u[k] /= uSize;
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const flatten = (p: number[]): [number, number] => [p[0] * u[0] + p[1] * u[1] + p[2] * u[2], p[0] * v[0] + p[1] * v[1] + p[2] * v[2]];

    // Cage part labels carry over to the smooth surface; limbs are measured on the figure's left.
    const partOf = surfaceParts(cage, surface);
    const distance = (i: number) => (skin[i * 3] - point[0]) * n[0] + (skin[i * 3 + 1] - point[1]) * n[1] + (skin[i * 3 + 2] - point[2]) * n[2];
    const allowed = (i: number) => (part < 0 ? partOf[i] !== 1 : partOf[i] === part) && (part <= 0 || skin[i * 3] > 0);
    const seen = new Set<string>();
    const out: TapePoint[] = [];
    const { triangles } = surface;
    for (let t = 0; t < triangles.length; t += 3) {
      const ids = [triangles[t], triangles[t + 1], triangles[t + 2]];
      if (!ids.every(allowed)) continue;
      const d = ids.map(distance);
      for (let k = 0; k < 3; k++) {
        const next = (k + 1) % 3;
        if ((d[k] < 0) === (d[next] < 0)) continue;
        const [a, b] = ids[k] < ids[next] ? [k, next] : [next, k];
        const key = `${ids[a]}_${ids[b]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const share = d[a] / (d[a] - d[b]);
        const along = (values: Float32Array) => {
          const from = surface.at(ids[a], values, 3), to = surface.at(ids[b], values, 3);
          return flatten(from.map((x, c) => x + (to[c] - x) * share));
        };
        out.push({ base: along(cage.positions), morphs: new Map(Object.entries(cage.morphs).map(([morph, delta]) => [morph, along(delta)])) });
      }
    }
    return out;
  };
  const tapes = new Map([...new Set(GIRTHS.map(girth => GIRTH_MORPH[girth].morph))].map(name => [name, tapePoints(name)]));

  const lay = (points: TapePoint[], weights: { name: string; amount: number }[]) => tapeLength(points.map(({ base, morphs }) => {
    let [x, y] = base;
    for (const { name, amount } of weights) {
      const delta = morphs.get(name);
      if (!delta) continue;
      x += delta[0] * amount;
      y += delta[1] * amount;
    }
    return [x, y];
  }));

  const smoothing = skinVolume(skin, surface.triangles) / enclosedVolume(cage.positions, cage.quads);
  const scratch = new Float32Array(cage.positions.length);

  return {
    cage,
    surface,
    height,
    floor: low,
    measure(shape, heightCm) {
      const cm = heightCm / height;
      const weights = morphWeights(shape);
      const left = weights.map(({ name, left: amount }) => ({ name, amount }));
      const right = weights.map(({ name, right: amount }) => ({ name, amount }));
      return Object.fromEntries(GIRTHS.map(girth => {
        const { morph, side } = GIRTH_MORPH[girth];
        return [girth, lay(tapes.get(morph) as TapePoint[], side === 'right' ? right : left) * cm];
      })) as Girths;
    },
    volume(shape, heightCm) {
      const cm = heightCm / height;
      return enclosedVolume(morphCage(cage, shape, scratch), cage.quads) * smoothing * cm ** 3 / 1000;
    },
  };
}

/** Part label for every smooth vertex: the label of a cage vertex it sits on or between. */
const partCache = new WeakMap<Subdivision, Uint8Array>();
function surfaceParts(cage: BodyCage, surface: Subdivision): Uint8Array {
  const cached = partCache.get(surface);
  if (cached) return cached;
  const isArm = surface.apply(Float32Array.from(cage.part, part => (part === 1 ? 1 : 0)), 1);
  const isLeg = surface.apply(Float32Array.from(cage.part, part => (part === 2 ? 1 : 0)), 1);
  const out = Uint8Array.from({ length: surface.count }, (_, i) => (isArm[i] > 0.5 ? 1 : isLeg[i] > 0.5 ? 2 : 0));
  partCache.set(surface, out);
  return out;
}

function skinVolume(positions: Float32Array, triangles: Uint32Array): number {
  let volume = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3, b = triangles[t + 1] * 3, c = triangles[t + 2] * 3;
    volume += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
      - positions[a + 1] * (positions[b] * positions[c + 2] - positions[b + 2] * positions[c])
      + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
  }
  return volume / 6;
}

export interface BodyTarget {
  heightCm: number;
  weightKg: number;
  bodyFatPercent: number;
  /** Tape readings to honour, in cm. Leave a girth out when it was not measured. */
  girths?: Partial<Girths>;
  /** Tape offsets to carry over when nothing was measured on this date. */
  offsets?: TapeOffsets;
}

/** Litres for a weight at a body fat percentage, from the Siri equation. */
export function bodyVolume(weightKg: number, bodyFatPercent: number): number {
  const density = 495 / (bodyFatPercent + 450);
  return weightKg / density;
}

/** Fat-free mass per height squared: about 17 slight, 19 average, 25 very muscular for a man. */
export function leanMassIndex(weightKg: number, bodyFatPercent: number, heightCm: number): number {
  return weightKg * (1 - bodyFatPercent / 100) / (heightCm / 100) ** 2;
}

/** How visible muscle is at a body fat percentage. */
export function definitionFor(bodyFatPercent: number): Pick<ShapeParams, 'abs' | 'definition'> {
  return {
    abs: clamp((26 - bodyFatPercent) / 14, 0, 1),
    definition: clamp(0.125 - bodyFatPercent * 0.0036, 0.012, 0.09),
  };
}

const TAPE_LIMIT = 1.8;
const VOLUME_TOLERANCE = 0.02; // litres

/** Finds the body whose volume and tape readings match the target. */
export function fitBody(model: BodyModel, target: BodyTarget): ShapeParams {
  const { heightCm, weightKg, bodyFatPercent, girths = {} } = target;
  const litres = bodyVolume(weightKg, bodyFatPercent);
  const index = leanMassIndex(weightKg, bodyFatPercent, heightCm);
  const shape: ShapeParams = {
    muscle: clamp((index - 19) / (index < 19 ? 3 : 6), -1, 1),
    weight: 0.4,
    ...NO_OFFSETS,
    ...target.offsets,
    ...definitionFor(bodyFatPercent),
  };
  const measured = GIRTHS.filter(girth => girths[girth] != null);

  // Volume rises steadily with the weight blend, so a secant search inside a shrinking bracket settles in a few steps.
  const solveWeight = () => {
    const errorAt = (weight: number) => model.volume({ ...shape, weight }, heightCm) - litres;
    let low = -1, high = 2;
    let previous = shape.weight, previousError = errorAt(previous);
    let current = clamp(previous - previousError / 8, low, high);
    for (let i = 0; i < 12 && Math.abs(previousError) > VOLUME_TOLERANCE; i++) {
      const error = errorAt(current);
      if (error > 0) high = current; else low = current;
      const next = current - error * (current - previous) / (error - previousError);
      previous = current;
      previousError = error;
      current = next > low && next < high ? next : (low + high) / 2;
    }
    shape.weight = previous;
  };

  solveWeight();
  for (let round = 0; round < (measured.length ? 10 : 0); round++) {
    const now = model.measure(shape, heightCm);
    let worst = 0;
    for (const girth of measured) {
      const error = (girths[girth] as number) - now[girth];
      worst = Math.max(worst, Math.abs(error));
      const probe = error < 0 ? -0.1 : 0.1;
      const slope = (model.measure({ ...shape, [girth]: shape[girth] + probe }, heightCm)[girth] - now[girth]) / probe;
      if (slope > 0.05) shape[girth] = clamp(shape[girth] + error / slope, -TAPE_LIMIT, TAPE_LIMIT);
    }
    solveWeight();
    if (worst < 0.05) break;
  }
  return shape;
}
