/** Gym equipment, drawn from round bars and padded boxes. Lengths are in units of about 10 cm. */
import { add, cross, rotate, scale, sub, turn, unit, NO_TURN, type Quat, type Vec } from './math';

export type Tone = 'steel' | 'dark' | 'pad' | 'cord';
export type Part =
  | { kind: 'rod'; a: Vec; b: Vec; radius: number; tone: Tone }
  | { kind: 'box'; at: Vec; size: Vec; turn: Quat; tone: Tone; round: number };

export const rod = (a: Vec, b: Vec, radius: number, tone: Tone = 'steel'): Part => ({ kind: 'rod', a, b, radius, tone });
export const box = (at: Vec, size: Vec, tone: Tone = 'steel', turned: Quat = NO_TURN, round = 0.12): Part => ({ kind: 'box', at, size, turn: turned, tone, round });
export const pad = (at: Vec, size: Vec, turned: Quat = NO_TURN): Part => box(at, size, 'pad', turned, 0.32);
export const cord = (a: Vec, b: Vec): Part => rod(a, b, 0.045, 'cord');

/** A disc on a bar, seen as a short thick rod. */
const disc = (at: Vec, axis: Vec, radius: number, thickness: number): Part => rod(sub(at, scale(axis, thickness / 2)), add(at, scale(axis, thickness / 2)), radius, 'dark');

/** A loaded bar through a point. `plate` is the radius of the plates; 2.25 is the size that rests on the floor. */
export function barbell(at: Vec, { axis = [1, 0, 0] as Vec, plate = 2.25, half = 10, inner = 6.6 } = {}): Part[] {
  const along = unit(axis), point = (x: number) => add(at, scale(along, x));
  const parts = [rod(point(-half), point(half), 0.14), rod(point(inner - 0.1), point(half), 0.25), rod(point(-half), point(0.1 - inner), 0.25)];
  if (plate > 0) for (const s of [1, -1]) parts.push(disc(point(s * (inner + 0.3)), along, plate, 0.4), disc(point(s * (inner + 0.68)), along, plate * 0.72, 0.28));
  return parts;
}
/** The short zigzag bar for curls and extensions. `up` is the side its middle rises to. */
export function ezBar(at: Vec, up: Vec = [0, 1, 0], plate = 1.1): Part[] {
  const p = (x: number, y: number): Vec => add(at, add([x, 0, 0], scale(up, y)));
  const line = [p(-4.6, 0), p(-2.5, 0), p(-1.1, -0.25), p(-0.4, 0.2), p(0.4, 0.2), p(1.1, -0.25), p(2.5, 0), p(4.6, 0)];
  const parts: Part[] = line.slice(1).map((point, i) => rod(line[i], point, 0.13));
  for (const s of [1, -1]) parts.push(disc(p(s * 3.6, 0), [1, 0, 0], plate, 0.45));
  return parts;
}
export function dumbbell(at: Vec, axis: Vec, size = 1): Part[] {
  const along = unit(axis), point = (x: number) => add(at, scale(along, x));
  return [rod(point(-0.7), point(0.7), 0.15), ...[1, -1].map(s => disc(point(s * 0.98 * size), along, 0.62 * size, 0.62 * size))];
}
export const handle = (at: Vec, axis: Vec, half = 0.62): Part => rod(sub(at, scale(unit(axis), half)), add(at, scale(unit(axis), half)), 0.15, 'dark');

/**
 * A bench: a flat seat and a back rest that leans by `incline` degrees from flat. `head` is the top of the seat where both meet;
 * the back rest runs from there towards -z.
 */
export function bench(join: Vec, incline: number, { seat = 3.2, back = 8.2, seatTilt = 0, width = 2.7 } = {}): Part[] {
  const thick = 0.55, backTurn = turn([1, 0, 0], incline), seatTurn = turn([1, 0, 0], -seatTilt);
  const backAt = add(join, rotate(backTurn, [0, -thick / 2, -back / 2])), seatAt = add(join, rotate(seatTurn, [0, -thick / 2, seat / 2]));
  const parts = [pad(backAt, [width, thick, back], backTurn)];
  if (seat > 0.1) parts.push(pad(seatAt, [width, thick, seat], seatTurn));
  const under = join[1] - thick, far = join[2] - (incline > 5 ? 3.4 : back * 0.85), front = join[2] + Math.max(0.2, seat * 0.7);
  if (under > 0.5) {
    parts.push(box([join[0], under - 0.18, (far + front) / 2], [0.55, 0.36, front - far]));
    for (const z of [far, front]) parts.push(box([join[0], under / 2, z], [0.4, under, 0.4]), box([join[0], 0.14, z], [3.2, 0.28, 0.45]));
    if (incline > 5) {
      const brace = add(join, rotate(backTurn, [0, -thick, -back * 0.55]));
      parts.push(rod(brace, [join[0], under - 0.2, far], 0.18));
    }
  }
  return parts;
}

/** Two posts with a cross bar, for pull-ups. */
export const pullUpBar = (at: Vec, half = 6): Part[] => [
  rod([-half, at[1], at[2]], [half, at[1], at[2]], 0.16),
  ...[1, -1].flatMap(s => [box([s * half, at[1] / 2 + 0.2, at[2]], [0.5, at[1] + 0.4, 0.5]), box([s * half, 0.12, at[2]], [0.7, 0.24, 5])]),
];

/** A cable column. The cord leaves the pulley at `pulley`; the weight stack rises as it is pulled. */
export function column(foot: Vec, pulley: Vec, to: Vec, lifted: number, { height = 21 } = {}): Part[] {
  const [x, , z] = foot, away = Math.sign(z - to[2]) || 1;
  const stack = 1.2 + lifted;
  return [
    ...[1, -1].map(s => box([x + s * 1.15, height / 2, z], [0.32, height, 0.42])),
    box([x, height - 0.2, z], [2.7, 0.4, 0.6]), box([x, 0.18, z], [3.4, 0.36, 2.6]),
    ...[1, -1].map(s => rod([x + s * 0.55, 0.3, z], [x + s * 0.55, height - 0.4, z], 0.06)),
    box([x, stack + 2.2, z], [1.8, 4.2, 0.9], 'dark', NO_TURN, 0.06),
    cord([x, stack + 4.3, z], [x, height - 0.4, z]),
    rod([pulley[0], pulley[1], pulley[2] + away * 0.02], [x, pulley[1], z], 0.1),
    disc(pulley, unit(cross(unit(sub(to, pulley)), [0, 1, 0.001])), 0.42, 0.2),
    cord(pulley, to),
  ];
}

/** Two upright rails that keep a bar on one line. */
export const rails = (z: number, half = 7.4, height = 21, lean = 0): Part[] => [1, -1].flatMap(s => [
  rod([s * half, 0, z], [s * half, height, z - height * lean], 0.16), box([s * half, 0.15, z], [0.7, 0.3, 6]), box([s * half, height / 2, z - 1.6 - height * lean / 2], [0.5, height, 0.5], 'steel', turn([1, 0, 0], -Math.atan(lean) * 180 / Math.PI)),
]);

/** A platform with its top at `top`. */
export const block = (at: Vec, size: [number, number, number]): Part => box([at[0], size[1] / 2 + at[1], at[2]], size, 'dark', NO_TURN, 0.1);
