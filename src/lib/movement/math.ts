/** Vectors and rotations for the movement figure. Angles are in degrees. Quaternions are [x, y, z, w]. */
export type Vec = [number, number, number];
export type Quat = [number, number, number, number];

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => scale(a, 1 / (length(a) || 1));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixVec = (a: Vec, b: Vec, t: number): Vec => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
export const radians = (degrees: number) => degrees * Math.PI / 180;
export const sin = (degrees: number) => Math.sin(radians(degrees));
export const cos = (degrees: number) => Math.cos(radians(degrees));

export const NO_TURN: Quat = [0, 0, 0, 1];

export function multiply(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

export function turn(axis: Vec, degrees: number): Quat {
  const half = radians(degrees) / 2, [x, y, z] = scale(unit(axis), Math.sin(half));
  return [x, y, z, Math.cos(half)];
}
/** Pitch leans forward, yaw turns to the figure's left, roll tips it onto its left side. Pitch is applied first. */
export const facing = (pitch: number, yaw = 0, roll = 0): Quat => multiply(turn([0, 1, 0], yaw), multiply(turn([0, 0, 1], -roll), turn([1, 0, 0], pitch)));

export function rotate(q: Quat, v: Vec): Vec {
  const axis: Vec = [q[0], q[1], q[2]], t = scale(cross(axis, v), 2);
  return add(v, add(scale(t, q[3]), cross(axis, t)));
}

export function blend(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = d < 0 ? -1 : 1;
  d = Math.min(1, Math.abs(d));
  const angle = Math.acos(d), s = Math.sin(angle);
  const [p, q] = s < 1e-4 ? [1 - t, t * sign] : [Math.sin((1 - t) * angle) / s, sign * Math.sin(t * angle) / s];
  const out = a.map((x, i) => x * p + b[i] * q) as Quat, size = Math.hypot(...out);
  return out.map(x => x / size) as Quat;
}

/** The part of a rotation that turns about an axis, leaving out how far it tips that axis. */
export function twistAbout(q: Quat, axis: Vec): Quat {
  const k = q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2], size = Math.hypot(k, q[3]);
  if (size < 1e-6) return NO_TURN;
  const sign = q[3] < 0 ? -1 : 1;
  return [axis[0] * k * sign / size, axis[1] * k * sign / size, axis[2] * k * sign / size, q[3] * sign / size];
}

/** Two directions at right angles span a frame; the second is straightened to fit. */
type Frame = [Vec, Vec, Vec];
export function frame(along: Vec, across: Vec): Frame {
  const a = unit(along), b = unit(sub(across, scale(a, dot(across, a))));
  return [a, b, cross(a, b)];
}

/** The rotation that takes one frame to another. */
export function between(from: Frame, to: Frame): Quat {
  const m = (r: number, c: number) => from[0][c] * to[0][r] + from[1][c] * to[1][r] + from[2][c] * to[2][r];
  const trace = m(0, 0) + m(1, 1) + m(2, 2);
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4];
  }
  const i = m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2) ? 0 : m(1, 1) > m(2, 2) ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3;
  const s = Math.sqrt(1 + m(i, i) - m(j, j) - m(k, k)) * 2, out: Quat = [0, 0, 0, (m(k, j) - m(j, k)) / s];
  out[i] = s / 4;
  out[j] = (m(j, i) + m(i, j)) / s;
  out[k] = (m(k, i) + m(i, k)) / s;
  return out;
}

/** The rotation that takes one direction to another by the shortest way. */
export function aim(from: Vec, to: Vec): Quat {
  const a = unit(from), b = unit(to), d = dot(a, b);
  if (d < -0.9999) return turn(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]), 180);
  const c = cross(a, b), size = Math.hypot(...c, 1 + d);
  return [c[0] / size, c[1] / size, c[2] / size, (1 + d) / size];
}
