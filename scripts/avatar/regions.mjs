/**
 * Outlines of the 17 muscle regions the app tracks, drawn on the A-pose body.
 *
 * Each outline lives in a flat domain (front/back of the torso, or a limb unrolled around its axis) and is turned
 * into a signed distance per vertex: positive inside the muscle, negative outside, in mesh units (about 10 cm).
 * Distances interpolate cleanly across the mesh, so the renderer can draw crisp edges at any zoom.
 */
import { smoothstep } from './source.mjs';

/** Same names as LANDMARKS in src/lib/muscleInsights.ts. */
export const REGIONS = [
  'Upper Chest', 'Mid Chest', 'Lower Chest', 'Lats', 'Traps', 'Lower Back', 'Front Delts', 'Side Delts', 'Rear Delts',
  'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core',
];

const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalise = a => { const length = Math.hypot(...a) || 1; return a.map(x => x / length); };

/** Third item on a point keeps that corner sharp; every other corner is rounded with a Hermite curve. */
const SHARP = 1;

function roundCorners(points, steps = 6) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(offset => points[(i + offset + points.length) % points.length]);
    for (let j = 0; j < steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(axis => {
        const leave = b[2] ? c[axis] - b[axis] : (c[axis] - a[axis]) / 2;
        const arrive = c[2] ? c[axis] - b[axis] : (d[axis] - b[axis]) / 2;
        return (2 * t3 - 3 * t2 + 1) * b[axis] + (t3 - 2 * t2 + t) * leave + (3 * t2 - 2 * t3) * c[axis] + (t3 - t2) * arrive;
      }));
    }
  }
  return out;
}

/** Signed distance to a closed outline. `sx`/`sy` convert domain units to mesh units. */
function outline(points, sx = 1, sy = 1) {
  const polygon = roundCorners(points).map(([x, y]) => [x * sx, y * sy]);
  return (px, py) => {
    const x = px * sx, y = py * sy;
    let nearest = Infinity, inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [ax, ay] = polygon[j], [bx, by] = polygon[i];
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside ? nearest : -nearest;
  };
}

// Torso seen flat, in (x, y). x is mirrored, so one side is drawn.
const FLAT = {
  upperChest: outline([[.05, 5.98, SHARP], [.45, 6.02], [1.05, 6.12], [1.52, 6.06], [1.9, 5.62], [2.0, 5.42, SHARP], [1.1, 5.43], [.05, 5.4, SHARP]]),
  midChest: outline([[.05, 5.4, SHARP], [1.1, 5.43], [2.0, 5.42, SHARP], [1.93, 5.12, SHARP], [1.2, 4.88], [.05, 4.76, SHARP]]),
  lowerChest: outline([[.05, 4.76, SHARP], [1.2, 4.88], [1.93, 5.12, SHARP], [1.74, 4.66], [1.45, 4.3], [1.0, 4.12], [.5, 4.13], [.05, 4.36, SHARP]]),
  abs: outline([[-.3, 4.2, SHARP], [.05, 4.24], [.45, 4.02], [.68, 3.7], [.74, 3.0], [.72, 2.2], [.6, 1.5], [.34, .98], [.05, .8], [-.3, .8, SHARP]]),
  traps: outline([[-.4, 7.35, SHARP], [.3, 7.4], [.52, 7.15], [.8, 6.95], [1.3, 6.75], [1.86, 6.6], [1.94, 6.12], [1.5, 5.96], [1.02, 5.5], [.66, 4.8], [.34, 4.15], [.06, 3.72], [-.4, 3.72, SHARP]]),
  lowerBack: outline([[-.4, 3.35, SHARP], [.1, 3.38], [.38, 3.2], [.6, 2.75], [.66, 2.25], [.5, 1.82], [.22, 1.5], [-.4, 1.4, SHARP]]),
  glutes: outline([[.06, 1.42], [.35, 1.72], [.9, 1.92], [1.4, 1.75], [1.68, 1.15], [1.7, .5], [1.45, .08], [1.0, -.1], [.45, -.06], [.1, .2]]),
};

// Torso unrolled around its vertical axis, in (turn, y). turn: 0 front, 1 side, 2 back.
const WRAPPED = {
  obliques: outline([[.36, 3.9], [.62, 3.96], [.88, 3.9], [1.02, 3.4], [1.1, 2.7], [1.1, 2.15], [.95, 1.78], [.7, 1.55], [.45, 1.15], [.3, 1.6], [.34, 2.8]], 1.75),
  lats: outline([[1.0, 4.7], [1.14, 5.0], [1.36, 4.92], [1.56, 4.5], [1.72, 3.95], [1.86, 3.5], [1.84, 3.1], [1.68, 2.62], [1.46, 2.42], [1.26, 2.7], [1.1, 3.3], [.98, 4.0]], 1.7),
};

// Upper arm unrolled, in (turn, share of the way from shoulder to elbow). turn: 0 front, 1 outer, 2 back, 3 inner.
const ARM = {
  sideDelt: outline([[.66, -.55, SHARP], [1.32, -.55, SHARP], [1.4, 0], [1.24, .32], [1.02, .56], [.86, .36], [.66, .05]], 1, 2.5),
  frontDelt: outline([[.66, -.55, SHARP], [.66, .05], [.84, .34], [.92, .46], [.7, .42], [.3, .26], [-.1, .1], [-.4, -.1], [-.35, -.5, SHARP]], 1, 2.5),
  rearDelt: outline([[1.36, -.55, SHARP], [1.42, 0], [1.27, .32], [1.14, .47], [1.4, .42], [1.8, .2], [2.2, .02], [2.45, -.2], [2.2, -.55, SHARP]], 1, 2.5),
  biceps: outline([[-.7, .32], [-.2, .24], [.3, .32], [.74, .52], [.8, .76], [.5, .94], [0, 1.02], [-.5, .96], [-.86, .7]], .95, 2.5),
  triceps: outline([[1.12, .62], [1.36, .5], [1.75, .28], [2.3, .12], [2.8, .22], [3.05, .48], [3.02, .78], [2.6, .96], [2.05, .86], [1.55, .98], [1.2, .88]], .95, 2.5),
};

// Thigh and lower leg unrolled, in (turn, y).
const LEG = {
  quads: outline([[-.78, -1.0], [-.45, -.1], [-.12, .5], [.3, .98], [.8, 1.0], [1.12, .4], [1.2, -.6], [1.16, -1.8], [.98, -2.72], [.55, -2.98], [.18, -2.62], [-.18, -2.82], [-.62, -3.1], [-.86, -2.6], [-.84, -1.8]], 1.3),
  hamstrings: outline([[1.3, -.4], [1.6, -.2], [2.1, -.16], [2.6, -.2], [2.78, -.8], [2.8, -1.8], [2.72, -2.8], [2.5, -3.35], [2.2, -2.95], [2.0, -2.55], [1.78, -2.95], [1.52, -3.35], [1.34, -2.7], [1.28, -1.5]], 1.15),
  calves: outline([[1.08, -4.3], [1.4, -3.75], [1.75, -3.6], [2.0, -3.8], [2.3, -3.6], [2.68, -3.75], [3.0, -4.3], [3.08, -5.05], [2.85, -5.75], [2.4, -6.35], [2.0, -6.55], [1.6, -6.35], [1.2, -5.7], [1.0, -5.0]], .85),
};

/** Signed distance to a line in (x, y); positive on the arm side. */
const armSideOf = (ax, ay, bx, by) => (x, y) => -((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / Math.hypot(bx - ax, by - ay);
const chestToDelt = armSideOf(1.62, 6.35, 2.06, 5.1);
const backToDelt = armSideOf(1.72, 6.35, 2.02, 5.0);

function limb(from, to) {
  const axis = normalise(subtract(to, from));
  const front = normalise(subtract([0, 0, 1], axis.map(x => x * axis[2])));
  const outer = cross(front, axis);
  return {
    length: Math.hypot(...subtract(to, from)),
    /** [turn, distance along the limb]; turn runs front 0, outer 1, back ±2, inner -1. */
    locate(point) {
      const d = subtract(point, from);
      return [Math.atan2(dot(d, outer), dot(d, front)) / (Math.PI / 2), dot(d, axis)];
    },
  };
}
const fullTurn = turn => (turn < 0 ? turn + 4 : turn);

/** One Float32Array per region, for the A-pose `positions`. `joints` are on the +x side. */
export function regionFields(positions, joints, share) {
  const count = positions.length / 3;
  const fields = REGIONS.map(() => new Float32Array(count).fill(-1));
  const upperArm = limb(joints.shoulder, joints.elbow), forearm = limb(joints.elbow, joints.wrist);
  const thigh = limb(joints.hip, joints.knee), shin = limb(joints.knee, joints.ankle);

  for (let i = 0; i < count; i++) {
    const point = [Math.abs(positions[i * 3]), positions[i * 3 + 1], positions[i * 3 + 2]];
    const [x, y, z] = point;
    const arm = share.arm[i];
    const mark = (region, distance) => {
      const field = fields[REGIONS.indexOf(region)];
      if (distance > field[i]) field[i] = distance;
    };

    if (y > .3 && y < 8 && share.head[i] < .6) {
      const front = Math.min((z - .3) * 1.2, .55 - arm, .02 - chestToDelt(x, y));
      mark('Upper Chest', Math.min(FLAT.upperChest(x, y), front));
      mark('Mid Chest', Math.min(FLAT.midChest(x, y), front));
      mark('Lower Chest', Math.min(FLAT.lowerChest(x, y), front));
      mark('Core', Math.min(FLAT.abs(x, y), z - .4));
    }
    if (y > 3 && y < 7.6) {
      // The traps roll over the top of the shoulder, so their front edge follows the collarbone.
      const frontEdge = y > 6.7 ? .12 : y > 5.7 ? .12 + (6.7 - y) * .55 : .1;
      mark('Traps', Math.min(FLAT.traps(x, y), frontEdge - z, .5 - arm));
    }
    if (y > 1 && y < 4) mark('Lower Back', Math.min(FLAT.lowerBack(x, y), -z));
    if (y < 2.4) mark('Glutes', Math.min(FLAT.glutes(x, y), .12 - z));
    if (y > .8 && y < 5.6) {
      const turn = Math.atan2(x, z - .25) / (Math.PI / 2);
      mark('Core', Math.min(WRAPPED.obliques(turn, y), .5 - arm));
      mark('Lats', Math.min(WRAPPED.lats(turn, y), .55 - arm));
    }

    const [armTurn, alongArm] = upperArm.locate(point);
    const armShare = alongArm / upperArm.length;
    if (x > 1.5 && y > 1 && (arm > .25 || armShare < .35)) {
      const capShare = Math.max(armShare, -.5);
      const outsideTorso = z > .15 ? chestToDelt(x, y) : backToDelt(x, y);
      mark('Side Delts', Math.min(ARM.sideDelt(armTurn, capShare), outsideTorso));
      mark('Front Delts', Math.min(ARM.frontDelt(armTurn, capShare), outsideTorso));
      mark('Rear Delts', Math.min(ARM.rearDelt(armTurn < -1.2 ? armTurn + 4 : armTurn, capShare), outsideTorso));
      const [forearmTurn, alongForearm] = forearm.locate(point);
      if (alongForearm < .35) {
        const onArm = (arm - .5) * 1.4;
        mark('Biceps', Math.min(ARM.biceps(armTurn, armShare), onArm));
        mark('Triceps', Math.min(ARM.triceps(fullTurn(armTurn), armShare), onArm));
      }
      if (arm > .5) mark('Forearms', Math.min(alongForearm - .22 - .16 * Math.cos(forearmTurn * Math.PI / 2), forearm.length * .8 - alongForearm));
    }

    if (y < 1.4) {
      const [turn] = thigh.locate(point);
      if (y > -3.6) {
        mark('Quads', LEG.quads(turn, y));
        mark('Hamstrings', LEG.hamstrings(fullTurn(turn), y));
      }
      if (y < -3) mark('Calves', LEG.calves(fullTurn(shin.locate(point)[0]), y));
    }
  }
  return fields;
}

/** Fitted shorts: positive between the waistband and the mid-thigh hem. */
export function shortsField(positions, share) {
  const out = new Float32Array(positions.length / 3).fill(-1);
  for (let i = 0; i < out.length; i++) {
    const x = Math.abs(positions[i * 3]), y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (share.arm[i] > .3 || y > 4 || y < -4) continue;
    const waistband = 1.62 + .22 * (1 - smoothstep(-.6, 1.1, z));
    const hem = -1.12 + .16 * (x - 1);
    out[i] = Math.min(waistband - y, y - hem);
  }
  return out;
}
