/**
 * The movements. Each function describes one family of exercises from its start (0) to its end (1); options turn it into the
 * variations. Positions follow skeleton.ts: units of about 10 cm, x to the figure's left, z ahead, floor at 0.
 */
import { barbell, bench, block, box, column, cord, dumbbell, ezBar, handle, pad, pullUpBar, rails, rod, type Part } from './equipment';
import { add, clamp, cos, facing, length, mix, mixVec, NO_TURN, rotate, scale, sin, sub, turn, unit, type Vec } from './math';
import type { HandShape, Side } from './rig';
import { SIDES, sign, type FootPose, type HandPose, type Pose, type Skeleton, type Trunk } from './skeleton';

export interface Frame { pose: Pose; gear: Part[] }
export interface Movement {
  at(body: Skeleton, progress: number): Frame;
  hands: HandShape;
  /** Where the viewer stands: degrees around the figure from its front, towards its left side. */
  view: number;
  /** How high the viewer stands, in degrees. */
  above?: number;
  /** Seconds for the way out, the pause, the way back and the pause at the start. */
  pace?: [number, number, number, number];
  /** Runs round without turning back, in this many seconds. */
  loop?: number;
  /** Nothing moves: a position to hold. */
  hold?: boolean;
  cues: string[];
}
type Make<Options> = (options?: Options) => Movement;
type Tool = 'barbell' | 'dumbbell' | 'smith' | 'ez' | 'cable' | 'machine' | 'none';

const both = <T>(make: (s: number, side: Side) => T): Record<Side, T> => ({ L: make(1, 'L'), R: make(-1, 'R') });
const hipHeight = (k: Skeleton) => k.rig.joints['thigh.L'][1];
const shoulderHeight = (k: Skeleton) => k.rig.joints['upperArm.L'][1];
/** A direction given relative to the chest. */
const local = (k: Skeleton, trunk: Trunk, v: Vec) => rotate(k.trunk(trunk).chest.turn, v);
const middleOf = (k: Skeleton, trunk: Trunk): Vec => scale(add(k.shoulder(trunk, 'L'), k.shoulder(trunk, 'R')), 0.5);
const middle = (hands: Record<Side, HandPose>): Vec => scale(add(hands.L.at, hands.R.at), 0.5);
/** From 0 to 1 with a soft start and end. */
export const ease = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const DOWN: Vec = [0, -1, 0], UP: Vec = [0, 1, 0], AHEAD: Vec = [0, 0, 1], BACK: Vec = [0, 0, -1];

const planted = (width = 1.5, out = 10, z = 1.45, knee: number = 0.25) => both((s): FootPose => ({ at: [s * width, 0, z], out, knee: [s * knee, 0, 1] }));
const upright = (k: Skeleton, more: Partial<Trunk> & { drop?: number; back?: number } = {}): Trunk => {
  const { drop = 0.12, back = 0.08, ...rest } = more;
  return { hips: [0, hipHeight(k) - drop, -back], lean: 1, ...rest };
};
/** An arm that hangs straight down from the shoulder. */
const hanging = (k: Skeleton, trunk: Trunk, side: Side, { out = 0.75, ahead = 0.2, bend = 0.99 } = {}): Vec => {
  const s = sign(side), from = k.shoulder(trunk, side), reach = k.armLength * bend;
  return [from[0] + s * out, from[1] - Math.sqrt(reach * reach - out * out - ahead * ahead), from[2] + ahead];
};
const atSides = (k: Skeleton, trunk: Trunk) => both((s, side): HandPose => ({ at: hanging(k, trunk, side, { out: 0.95, ahead: 0.35, bend: 0.97 }), thumb: [-s * 0.3, 0, 1], elbow: BACK }));
const onHips = (k: Skeleton, trunk: Trunk, side: Side): HandPose => { const s = sign(side); return { at: k.carried(trunk, 'pelvis', [s * 1.75, hipHeight(k) + 1.3, 0.3]), thumb: BACK, elbow: [s, 0, -0.4] }; };
const pairOf = (hands: Record<Side, HandPose>, size = 1, axis?: (s: number) => Vec): Part[] => SIDES.flatMap(side => dumbbell(hands[side].at, axis ? axis(sign(side)) : hands[side].thumb, size));

/** Seated upright on a pad with its top at `top`. */
const seated = (k: Skeleton, { top = 4.3, lean = -4, z = 0, ...more }: Partial<Trunk> & { top?: number; z?: number } = {}): Trunk => ({ hips: [0, top + 1.02, z], lean, ...more });
const seatedFeet = (z = 4.6, width = 1.7, y = 0) => both((s): FootPose => ({ at: [s * width, y, z], out: 8, knee: [s * 0.2, 1, 0.6] }));

/** Lying or leaning on a bench. `incline` is the back rest from flat; the head is towards -z. */
function onBench(incline: number, y = 4.4): { trunk: Trunk; join: Vec; gear: Part[]; feet: Record<Side, FootPose> } {
  const join: Vec = [0, y, 0], up: Vec = [0, sin(incline), -cos(incline)], out: Vec = [0, cos(incline), sin(incline)];
  const hips = add(add(join, scale(out, 1.0)), scale(up, incline > 5 ? 0.75 : -0.2));
  const decline = incline < -5;
  return {
    join, trunk: { hips, lean: incline - 90, round: -5, nod: incline > 5 ? 8 : 0 },
    gear: [...bench(join, incline, { seatTilt: incline > 5 ? 8 : 0, seat: decline ? 1.2 : incline > 5 ? 3 : 1 }), ...(decline ? [rod([-1.9, y + 0.7, 5.1], [1.9, y + 0.7, 5.1], 0.42, 'pad'), rod([0, 0.3, 4.9], [0, y + 0.6, 5.0], 0.2)] : [])],
    feet: decline ? both((s): FootPose => ({ at: [s * 1.1, y - 0.6, 5.0], knee: [0, 1, 0.4], follow: 5 })) : both((s): FootPose => ({ at: [s * 2.3, 0, incline > 5 ? 4.9 : 4.6], out: 14, knee: [s * 0.5, 1, 0.7] })),
  };
}

// ─── Pressing ────────────────────────────────────────────────────────────────

interface PressOptions { incline?: number; tool?: Tool; grip?: number; neutral?: boolean; floor?: boolean; legsUp?: boolean; pause?: boolean }
export const benchPress: Make<PressOptions> = ({ incline = 0, tool = 'barbell', grip = 2.9, neutral = false, floor = false, legsUp = false, pause = false } = {}) => ({
  hands: 'grip', view: 56, above: 20, pace: [1.5, pause ? 1 : 0.15, 1.1, 0.4],
  cues: ['Shoulder blades pulled together and down', floor ? 'Touch the floor softly with your upper arms' : grip < 2.4 ? 'Elbows close to your sides' : 'Lower to the chest with elbows about 45 to 60 degrees out'],
  at(k, p) {
    const y = floor ? 0 : 4.4, base = onBench(incline, y), { trunk, join } = base, S = shoulderHeight(k);
    const wide = tool === 'dumbbell' ? mix(2.0, 3.5, p) : grip;
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), out = s * wide - from[0];
      const top: Vec = [s * wide, from[1] + Math.sqrt((k.armLength * 0.985) ** 2 - out * out - 0.09), from[2] + 0.3];
      const low = k.carried(trunk, 'chest', [s * wide, S - (grip < 2.4 ? 2.6 : incline > 5 ? 1.1 : 1.8), tool === 'dumbbell' ? 1.5 : 1.75]);
      const at = mixVec(top, floor ? [s * wide, from[1] + 3.1, from[2] + 1.6] : low, p);
      return { at: tool === 'smith' ? [at[0], at[1], mix(low[2], top[2], 0.5)] : at, thumb: neutral ? local(k, trunk, [0, 1, 0]) : [-s, 0, 0], elbow: local(k, trunk, [s * (grip < 2.4 ? 0.35 : 1), -0.75, -0.5]) };
    });
    const bar = middle(hands), rackZ = join[2] - 8.2 * cos(incline) + 0.2;
    const gear = floor ? [] : base.gear;
    if (tool === 'barbell') {
      gear.push(...barbell(bar));
      if (!floor) gear.push(...[1, -1].flatMap(s => [box([s * 5, 5.2, rackZ - 0.9], [0.5, 10.4, 0.5]), box([s * 5, 0.15, rackZ - 0.3], [0.6, 0.3, 4]), box([s * 5, 10, rackZ - 0.4], [0.3, 0.3, 0.8], 'dark')]));
    } else if (tool === 'smith') gear.push(...barbell(bar), ...rails(bar[2]));
    else gear.push(...pairOf(hands, 1.15));
    const feet = floor ? both((s): FootPose => ({ at: [s * 1.5, 0, 6.6], knee: [0, 1, 0.4] })) : legsUp ? both((s): FootPose => ({ at: [s * 0.9, 5.0, 8.6], knee: UP, follow: 10 })) : base.feet;
    return { pose: { ...trunk, hands, feet, protract: -6 }, gear };
  },
});

export const machinePress: Make<{ incline?: boolean }> = ({ incline = false } = {}) => ({
  hands: 'grip', view: 55, cues: ['Back flat against the pad', 'Push without locking your elbows hard'],
  at(k, p) {
    const lean = incline ? -28 : -8, trunk = seated(k, { lean }), S = shoulderHeight(k), slope = incline ? 0.55 : 0;
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), near = k.carried(trunk, 'chest', [s * 2.9, S - 1.4, 1.7]), way = unit([0, slope, 1]);
      return { at: mixVec(near, add([s * 2.3, from[1] - (incline ? 0.3 : 1), from[2]], scale(way, k.armLength * 0.93)), p), thumb: [-s, 0, 0], elbow: [s, -0.5, -0.6] };
    });
    const gear = [...bench([0, 4.3, -0.7], 90 + lean, { seat: 3.6, back: 8.4 }), box([0, 7, -3.4], [0.7, 14, 0.7]), box([0, 0.2, -2.6], [5, 0.4, 0.7]),
      ...SIDES.flatMap(side => { const s = sign(side), h = hands[side].at, pivot: Vec = [s * 3.7, 14.4, -2.4]; return [handle(h, [1, 0, 0], 0.8), rod(add(h, [s * 0.8, 0, 0]), pivot, 0.16), rod(pivot, [0, 14, -3.4], 0.2)]; })];
    return { pose: { ...trunk, hands, feet: seatedFeet() }, gear };
  },
});

interface FlyOptions { incline?: number }
export const dumbbellFly: Make<FlyOptions> = ({ incline = 0 } = {}) => ({
  hands: 'grip', view: 40, above: 20, pace: [1.8, 0.2, 1.4, 0.3], cues: ['Keep a soft bend in the elbows', 'Open until you feel the chest stretch, no lower than the bench'],
  at(k, p) {
    const base = onBench(incline), { trunk } = base;
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), a = mix(3, 80, p), r = k.armLength * mix(0.97, 0.92, p);
      return { at: [from[0] * mix(0.6, 1, p) + s * r * sin(a), from[1] + r * cos(a), from[2] + 0.3], thumb: local(k, trunk, [0, 1, 0]), elbow: [s * 0.4, -1, 0.1] };
    });
    return { pose: { ...trunk, hands, feet: base.feet }, gear: [...base.gear, ...pairOf(hands)] };
  },
});

export const cableFly: Make<{ from?: 'high' | 'mid' | 'low' }> = ({ from = 'mid' } = {}) => ({
  hands: 'grip', view: 28, pace: [1.2, 0.4, 1.6, 0.2], cues: ['Hug a barrel: elbows stay slightly bent', 'Squeeze the chest where your hands meet'],
  at(k, p) {
    const trunk = upright(k, { lean: 10, back: 0.5 }), S = shoulderHeight(k), pulley = from === 'high' ? 18.5 : from === 'low' ? 1.2 : 13.2;
    const hands = both((s): HandPose => {
      const open: Vec = [s * 6, from === 'high' ? S + 1.6 : from === 'low' ? S - 4 : S - 0.6, 0.3], shut: Vec = [s * 0.45, from === 'high' ? S - 4.4 : from === 'low' ? S + 0.4 : S - 1.3, from === 'high' ? 3.8 : 5.0];
      const at = mixVec(open, shut, p), bow = Math.sin(p * Math.PI);
      return { at: [at[0], at[1], at[2] + bow * 1.6], thumb: from === 'low' ? [s, 0.35, 0.2] : [0, 1, 0.3], elbow: [s, from === 'low' ? -0.6 : 0.35, -0.7] };
    });
    const gear = SIDES.flatMap(side => { const s = sign(side), h = hands[side].at; return [...column([s * 11, 0, 0], [s * 10.2, pulley, 0], h, mix(0.4, 3, p)), handle(h, hands[side].thumb)]; });
    return { pose: { ...trunk, hands, feet: { L: { at: [1.2, 0, 3], knee: AHEAD }, R: { at: [-1.2, 0, -0.6], knee: AHEAD, heel: 18 } } }, gear };
  },
});

export const pecDeck: Make<{ reverse?: boolean }> = ({ reverse = false } = {}) => ({
  hands: 'grip', view: reverse ? 140 : 35, pace: [1.2, 0.4, 1.6, 0.2],
  cues: reverse ? ['Lead with your elbows, not your hands', 'Stop when your arms are in line with your shoulders'] : ['Back and head against the pad', 'Bring the handles together slowly'],
  at(k, p) {
    const trunk = seated(k, { lean: reverse ? 3 : -4 }), q = reverse ? 1 - p : p;
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), a = mix(reverse ? 92 : 98, reverse ? -4 : -15, q), r = k.armLength * 0.9;
      return { at: [from[0] + s * r * sin(a), from[1] - 0.5, from[2] + r * cos(a)], thumb: UP, elbow: [s * 0.5, reverse ? 0.4 : -0.5, reverse ? 0.3 : -0.8] };
    });
    const spine = reverse ? 2.6 : -2.6;
    const gear = [pad([0, 4.02, 0.2], [2.8, 0.55, 3.6]), pad([0, 10, reverse ? 1.65 : -1.45], [2.4, 7.5, 0.6]), box([0, 9, spine], [0.8, 18, 0.8]), box([0, 0.2, 0], [4, 0.4, 7]), box([0, 2, 0], [0.7, 3.6, 0.7]),
      ...SIDES.flatMap(side => { const s = sign(side), h = hands[side].at, top: Vec = [s * 1.6, 17.6, 0], out: Vec = [h[0], 17.6, h[2]]; return [handle(h, UP, 1), rod(add(h, [0, 1, 0]), out, 0.14), rod(top, out, 0.18), rod(top, [0, 17.6, spine], 0.2)]; })];
    return { pose: { ...trunk, hands, feet: seatedFeet(3.6, 2.4) }, gear };
  },
});

interface OverheadOptions { tool?: Tool; sit?: boolean | 'floor'; arnold?: boolean; behind?: boolean; neutral?: boolean; grip?: number }
export const overheadPress: Make<OverheadOptions> = ({ tool = 'barbell', sit = false, arnold = false, behind = false, grip = 2.7 } = {}) => ({
  hands: 'grip', view: 32, cues: [sit ? 'Keep your lower back on the pad' : 'Squeeze glutes and brace, no leaning back', arnold ? 'Turn your palms out as you press' : 'Finish with the weight over your ears'],
  at(k, p) {
    const floor = sit === 'floor', trunk: Trunk = floor ? { hips: [0, 1.05, 0], lean: 2 } : sit ? seated(k, { lean: tool === 'machine' ? -6 : -9 }) : upright(k, { lean: -2 });
    const S = k.shoulder(trunk, 'L')[1], z = k.shoulder(trunk, 'L')[2];
    const hands = both((s): HandPose => {
      const db = tool === 'dumbbell', low: Vec = arnold ? [s * 0.95, S - 0.1, z + 2.6] : [s * (db ? 3.3 : grip), S + (db ? 0.6 : behind ? 1.0 : 0.1), z + (db ? 0.4 : behind ? -1.5 : 1.55)];
      const top: Vec = [s * (db ? 1.6 : grip), S + k.armLength * (db ? 0.99 : 1.0), z - 0.1], at = mixVec(low, top, p);
      const open = ease(p / 0.6), spin = arnold ? mix(180, 0, clamp(p * 1.5, 0, 1)) : 0;
      return { at: arnold ? [at[0] + s * 1.5 * Math.sin(p * Math.PI), at[1], at[2]] : behind || db ? at : [at[0], at[1], at[2] + Math.sin(p * Math.PI) * 0.35], thumb: [-s * cos(spin), 0, sin(spin)], reach: [0, 1, arnold ? 0 : -0.12], elbow: arnold ? [s * mix(0.2, 1, open), -0.85, mix(0.5, -0.1, open)] : [s, -0.8, db || behind ? -0.1 : 0.45] };
    });
    const bar = middle(hands), gear: Part[] = [];
    if (sit && !floor) gear.push(...bench([0, 4.3, -0.75], tool === 'machine' ? 84 : 81, { seat: 3.4, back: 7.4 }));
    if (tool === 'dumbbell') gear.push(...pairOf(hands, 1.05)); else if (tool !== 'machine') gear.push(...barbell(bar, { plate: 2.0 }));
    if (tool === 'smith') gear.push(...rails(bar[2]));
    if (tool === 'machine') gear.push(box([0, 8.5, -4], [0.8, 17, 0.8]), box([0, 0.2, -3], [5, 0.4, 0.7]), ...SIDES.flatMap(side => { const s = sign(side), h = hands[side].at, pivot: Vec = [s * 4, 13, -4]; return [handle(h, [1, 0, 0], 0.8), rod(add(h, [s * 0.8, 0, 0]), pivot, 0.17), rod(pivot, [0, 13, -4], 0.2)]; }));
    const feet = floor ? both((s): FootPose => ({ at: [s * 2.4, 0.8, 8.4], knee: UP, follow: 5 })) : sit ? seatedFeet(4.4, 2) : planted(1.7);
    return { pose: { ...trunk, hands, feet, nod: tool === 'barbell' && !behind ? mix(-12, 4, p) : 0 }, gear };
  },
});

export const landminePress: Make<object> = () => ({
  hands: 'grip', view: 60, cues: ['Lean slightly into the bar', 'Reach up and forward, ribs down'],
  at(k, p) {
    const trunk = upright(k, { lean: 8, back: 0.6 }), S = shoulderHeight(k), root: Vec = [0, 0.4, 15.5];
    const at = mixVec([-1.5, S - 0.4, 2.4], [-0.9, S + 2.8, 5.0], p), way = unit(sub(root, at));
    const hands: Record<Side, HandPose> = { R: { at, thumb: scale(way, -1), elbow: [-0.6, -1, -0.3] }, L: onHips(k, trunk, 'L') };
    return { pose: { ...trunk, hands, feet: planted(1.7) }, gear: [rod(root, add(at, scale(way, -1.2)), 0.2), rod(add(at, scale(way, 0.9)), add(at, scale(way, 1.4)), 1.6, 'dark'), box([0, 0.2, 15.7], [2, 0.4, 2], 'dark')] };
  },
});

interface PushUpOptions { grip?: number; handsUp?: number; feetUp?: number; deficit?: number; hold?: 'plank' | 'forearm'; climb?: boolean }
export const pushUp: Make<PushUpOptions> = ({ grip = 2.7, handsUp = 0, feetUp = 0, deficit = 0, hold, climb = false } = {}) => ({
  hands: hold === 'forearm' ? 'grip' : 'flat', view: 72, hold: !!hold, loop: climb ? 1.5 : undefined,
  cues: climb ? ['Shoulders stay over your hands', 'Drive one knee at a time, hips level'] : hold ? ['One straight line from head to heels', 'Squeeze glutes and brace your stomach'] : ['Body in one straight line, hips do not sag', grip < 2 ? 'Elbows brush your sides' : 'Elbows about 45 degrees from your body'],
  at(k, p) {
    const low = hold === 'forearm' ? 3.35 : handsUp + deficit * 0.6 + mix(5.4, deficit ? 1.4 : 2.0, climb ? 0.05 : p);
    // The body turns about the balls of the feet, which stay where they are.
    const toe: Vec = [0, feetUp, -9.6], legs = k.thighLength + k.shinLength - 0.03, ankle = add(toe, [0, 1.6, 0.1]), tilt = Math.asin(clamp((low - ankle[1]) / (legs + shoulderHeight(k) - hipHeight(k)), -0.9, 0.95)) * 180 / Math.PI;
    const along: Vec = [0, sin(tilt), cos(tilt)], hipsAt = add(ankle, scale(along, legs));
    const trunk: Trunk = { hips: hipsAt, lean: 90 - tilt, nod: -14, round: climb ? 6 : 0 }, S = k.shoulder(trunk, 'L');
    const still = k.shoulder({ ...trunk, hips: hipsAt }, 'L')[2];
    const hands = both((s): HandPose => hold === 'forearm'
      ? { at: [s * 1.3, 0.45, S[2] + 3.2], thumb: UP, elbow: [0, -1, -0.4], reach: AHEAD }
      : { at: [s * grip, handsUp + deficit + 0.32, (climb ? S[2] : still) + mix(0, -0.1, p)], thumb: [-s, 0, 0.15], reach: AHEAD, elbow: [s * (grip < 2 ? 0.45 : 1), 0.3, -1] });
    const feet = both((s): FootPose => {
      const drive = climb ? Math.max(0, Math.sin((p + (s > 0 ? 0 : 0.5)) * Math.PI * 2)) ** 2 : 0;
      // The thigh is longer than the hips are high, so on its way forward the knee swings out a little.
      const passing = 4 * drive * (1 - drive);
      return { at: mixVec([s * 0.9, feetUp + passing * 0.7, toe[2]], [s * 1.2, 0.6, -2.9], drive), heel: mix(80, 60, drive), out: 0, knee: [s * (climb ? 0.35 + 0.5 * passing : 0), mix(-1, -0.2, drive), mix(0.3, 1, drive)] };
    });
    const gear: Part[] = [];
    if (handsUp) gear.push(...bench([0, handsUp, S[2] + 3], 0, { seat: 0.1, back: 5.4, width: 7 }).slice(0, 1), box([0, handsUp / 2 - 0.3, S[2] + 0.6], [5.6, handsUp - 0.6, 0.5]), box([0, 0.15, S[2] + 0.6], [6, 0.3, 3]));
    if (feetUp) gear.push(pad([0, feetUp - 0.28, toe[2] - 1.4], [2.8, 0.55, 5]), box([0, feetUp / 2 - 0.2, toe[2] - 1.4], [0.5, feetUp - 0.5, 3.4]));
    if (deficit) gear.push(...SIDES.map(side => block([sign(side) * grip, 0, still], [1.8, deficit, 2.6])));
    return { pose: { ...trunk, hands, feet, protract: hold ? 6 : mix(8, -6, p) }, gear };
  },
});

export const dip: Make<{ weighted?: boolean; lean?: number; machine?: boolean }> = ({ weighted = false, lean = 24, machine = false } = {}) => ({
  hands: 'grip', view: 50, cues: [lean > 15 ? 'Lean forward to load the chest' : 'Stay upright to load the triceps', 'Lower until your upper arms are level, shoulders down'],
  at(k, p) {
    const barY = machine ? 0 : 11, tilt = mix(6, lean, machine ? 0.3 : p), hipsY = barY + mix(hipHeight(k) + k.armLength * 0.97 - shoulderHeight(k), -1.35, p);
    const trunk: Trunk = machine ? seated(k, { top: 4.6, lean: 4 }) : { hips: [0, hipsY, mix(-0.3, -1.4, p)], lean: tilt };
    const hands = both((s): HandPose => ({ at: [s * 2.55, machine ? mix(8.6, 5.9, p) : barY, machine ? 1.1 : 0.45], thumb: AHEAD, elbow: [s * 0.35, 0.2, -1], reach: DOWN }));
    const hang = trunk.hips;
    const feet = machine ? seatedFeet(4.6) : both((s): FootPose => ({ at: [s * 0.55, hang[1] - 5.0, hang[2] - 4.3 + (s > 0 ? 0 : 0.4)], knee: [s * 0.1, -0.4, 1], follow: -30 }));
    const gear = machine
      ? [...bench([0, 4.6, -0.8], 86, { seat: 3.4 }), box([0, 7, -3.2], [0.7, 14, 0.7]), ...SIDES.flatMap(side => { const h = hands[side].at, s = sign(side); return [handle(h, AHEAD, 0.9), rod(add(h, [0, 0, -0.8]), [s * 2.7, 9.6, -3.2], 0.17), rod([s * 2.7, 9.6, -3.2], [0, 9.6, -3.2], 0.2)]; })]
      : SIDES.flatMap(side => { const s = sign(side); return [rod([s * 2.55, barY, -3.4], [s * 2.55, barY, 2.2], 0.2), box([s * 2.55, barY / 2, -3.2], [0.45, barY, 0.45]), box([s * 2.55, 0.15, -2], [0.5, 0.3, 5])]; });
    if (weighted) { const w: Vec = [0, hang[1] - 4.4, hang[2] + 1.9]; gear.push(cord(add(hang, [0.9, 0.9, 1]), w), cord(add(hang, [-0.9, 0.9, 1]), w), rod(add(w, [0, -1.2, -0.25]), add(w, [0, -1.2, 0.25]), 1.4, 'dark')); }
    return { pose: { ...trunk, hands, feet, shrug: mix(-6, 6, p) }, gear };
  },
});

export const benchDip: Make<object> = () => ({
  hands: 'flat', view: 62, cues: ['Keep your back close to the bench', 'Lower until your elbows are about 90 degrees'],
  at(k, p) {
    const top = 4.4, trunk: Trunk = { hips: [0, mix(5.0, 2.1, p), mix(1.0, 1.25, p)], lean: 2 };
    const hands = both((s): HandPose => ({ at: [s * 2, top + 0.32, -0.7], thumb: [-s, 0, 0.1], reach: [s * 0.15, -0.35, 1], elbow: [s * 0.3, 0.3, -1] }));
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 1, 0.9, 8.4], knee: UP, follow: 5 })), shrug: mix(-4, 10, p) }, gear: [pad([0, top - 0.28, -1.9], [10, 0.55, 2.8]), ...[1, -1].flatMap(s => [box([s * 4, top / 2 - 0.2, -1.9], [0.4, top - 0.4, 0.4]), box([s * 4, 0.14, -1.9], [0.5, 0.28, 3])])] };
  },
});

// ─── Raises and shrugs ───────────────────────────────────────────────────────

interface RaiseOptions { way?: 'side' | 'front' | 'rear' | 'y'; tool?: 'dumbbell' | 'cable' | 'plate' | 'machine'; away?: boolean; lu?: boolean; combo?: boolean }
export const raise: Make<RaiseOptions> = ({ way = 'side', tool = 'dumbbell', away = false, lu = false, combo = false } = {}) => ({
  hands: 'grip', view: way === 'y' ? 155 : way === 'front' ? 58 : way === 'rear' ? 35 : 22, loop: combo ? 6 : undefined, pace: [1.1, 0.35, 1.7, 0.2],
  cues: way === 'rear' ? ['Hinge until your chest is nearly level', 'Sweep the arms wide, thumbs down a little'] : lu ? ['Straight arms all the way overhead', 'Move slowly, no swinging'] : way === 'y' ? ['Raise into a Y, thumbs up', 'Pull your shoulder blades down as you lift'] : ['Lift to shoulder height, no swinging', way === 'side' ? 'Lead with your elbows' : 'Keep a soft bend in the elbows'],
  at(k, p) {
    const rear = way === 'rear', single = tool === 'cable' && way !== 'y', machine = tool === 'machine';
    const standing = combo ? ease((p - 0.42) / 0.16) - ease((p - 0.92) / 0.08) : 0, bent = mix(68, 4, standing);
    const trunk: Trunk = machine ? seated(k, { lean: 2 }) : rear ? { hips: [0, hipHeight(k) - mix(0.9, 0.12, standing), mix(-1.8, -0.1, standing)], lean: bent, round: -6, nod: mix(-20, 0, standing) } : upright(k, away ? { roll: -16, lean: 1 } : { lean: way === 'y' ? 8 : 2 });
    if (away) trunk.hips = [0.3, hipHeight(k) - 0.35, 0];
    const lift = combo ? Math.sin(clamp(p < 0.5 ? p / 0.42 : (p - 0.56) / 0.36, 0, 1) * Math.PI) ** 2 : p;
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), r = k.armLength * (rear || lu ? 0.93 : 0.96), bow = [s, 0, -0.6] as Vec;
      if (single && side === 'R') return away ? { at: [-4.85, 12.4, 0.7], thumb: UP, elbow: [0, -1, 0] } : onHips(k, trunk, side);
      if (way === 'front') { const a = mix(tool === 'plate' ? 14 : 8, 92, lift); return { at: [s * (tool === 'plate' ? 1.15 : tool === 'cable' ? 2.5 : 1.5), from[1] - r * cos(a), from[2] + r * sin(a)], thumb: tool === 'plate' ? [0, sin(a), cos(a)] : [-s, 0, 0], elbow: [s, 0, 0] }; }
      if (way === 'y') { const a = mix(35, 148, lift); return { at: [from[0] + s * r * sin(a) * 0.5, from[1] - r * cos(a) * 0.92, from[2] + r * sin(a) * 0.72 + 0.4], thumb: [0, sin(a), cos(a)], elbow: [s, -0.2, -0.4] }; }
      const a = mix(rear ? 4 : 10, lu ? 170 : rear ? 84 : 88, lift);
      return { at: [from[0] + s * r * sin(a), from[1] - r * cos(a), from[2] + (rear ? 0.25 : 0.5)], thumb: lu ? [-s * sin(a - 90) * 0.4, 0, 1] : rear ? [-s * 0.4 * cos(a), -0.3, 1] : AHEAD, elbow: rear ? [0, 1, -0.4] : lu && a > 100 ? [0, 0, -1] : bow };
    });
    const gear: Part[] = [];
    if (tool === 'dumbbell') gear.push(...pairOf(hands, 0.85));
    if (tool === 'plate') { const c = middle(hands); gear.push(rod(add(c, [-0.0, 0, -0.2]), add(c, [0, 0, 0.2]), 1.5, 'dark')); }
    if (machine) gear.push(...bench([0, 4.3, -0.8], 88, { seat: 3.4 }), box([0, 8, -3], [0.8, 16, 0.8]), ...SIDES.flatMap(side => { const s = sign(side), h = hands[side].at, from = k.shoulder(trunk, side), hinge: Vec = [from[0], from[1], -2.6], arm = add(h, scale(sub(from, h), 0.42)); return [handle(h, AHEAD), rod(add(h, [0, 0, -0.6]), hinge, 0.16), rod(hinge, [0, from[1], -3], 0.2), pad(add(arm, [s * 0.35, 0.1, 0]), [0.6, 1.8, 1.4], turn([0, 0, 1], s * (mix(10, 88, p) - 6)))]; }));
    if (tool === 'cable') {
      const pull = (h: Vec, foot: Vec, pulley: Vec) => gear.push(...column(foot, pulley, h, mix(0.4, 2.6, p)));
      if (way === 'y') SIDES.forEach(side => { pull(hands[side].at, [-sign(side) * 5, 0, 9], [-sign(side) * 5, 1, 8.2]); });
      else if (way === 'front') pull(hands.L.at, [3.4, 0, -8], [3.4, 1, -7.2]);
      else pull(hands.L.at, [-6.2, 0, 0.6], [-5.4, 1.1, 0.6]);
      SIDES.forEach(side => { if (!single || side === 'L') gear.push(handle(hands[side].at, hands[side].thumb)); });
    }
    const feet = machine ? seatedFeet() : away ? both((s): FootPose => ({ at: [-2.6 + s * 0.8, 0, 1.4], knee: AHEAD })) : planted(rear ? 1.7 : 1.4);
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

export const cableRearFly: Make<object> = () => ({
  hands: 'grip', view: 30, pace: [1.1, 0.4, 1.6, 0.2], cues: ['Cross the cables and pull them apart', 'Keep your arms long and shoulders down'],
  at(k, p) {
    const trunk = upright(k), S = shoulderHeight(k), r = k.armLength * 0.94;
    const hands = both((s): HandPose => { const a = mix(-12, 88, p); return { at: [s * (1.85 * mix(0.4, 1, p) + r * sin(a)), S - 0.1 - s * 0.25 * (1 - p), r * cos(a) + 0.2], thumb: UP, elbow: [s * 0.3, 0.4, -0.3] }; });
    return { pose: { ...trunk, hands, feet: planted(1.7) }, gear: SIDES.flatMap(side => { const s = sign(side), h = hands[side].at; return [...column([-s * 10, 0, 7], [-s * 9.2, 15 + s * 0.4, 6.8], h, mix(0.4, 2.6, p)), handle(h, UP, 0.4)]; }) };
  },
});

export const uprightRow: Make<{ tool?: Tool }> = ({ tool = 'barbell' } = {}) => ({
  hands: 'grip', view: 28, cues: ['Elbows lead and stay above your hands', 'Stop at chest height'],
  at(k, p) {
    const trunk = upright(k), S = shoulderHeight(k);
    const hands = both((s, side): HandPose => ({ at: mixVec([s * 2, hanging(k, trunk, side)[1], 1.25], [s * 2, S - 1.1, 1.75], p), thumb: [-s, 0, 0], elbow: [s, 0.55, -0.2], reach: mixVec([0, -1, 0.05], [-s * 0.25, -0.9, 0.35], p) }));
    return { pose: { ...trunk, hands, feet: planted() }, gear: tool === 'barbell' ? barbell(middle(hands), { plate: 1.5, half: 8, inner: 5.4 }) : pairOf(hands) };
  },
});

export const shrug: Make<{ tool?: Tool }> = ({ tool = 'dumbbell' } = {}) => ({
  hands: 'grip', view: tool === 'cable' ? 60 : 25, pace: [0.8, 0.6, 1.1, 0.2], cues: ['Lift straight up, do not roll', 'Arms stay long; hold at the top'],
  at(k, p) {
    const trunk = upright(k), rise = mix(0, 1.05, p), wide = tool === 'dumbbell' ? 2.95 : 2.35;
    const hands = both((s, side): HandPose => ({ at: [s * wide, hanging(k, trunk, side, { out: 0.8 })[1] + rise, tool === 'dumbbell' ? 0.4 : 1.25], thumb: tool === 'dumbbell' ? AHEAD : [-s, 0, 0], elbow: [s * 0.4, 0, -1] }));
    const bar = middle(hands), gear = tool === 'dumbbell' ? pairOf(hands, 1.2) : tool === 'cable' ? [rod([-3, bar[1], bar[2]], [3, bar[1], bar[2]], 0.14), ...column([0, 0, 8], [0, 1, 7.2], bar, 0.4 + rise)] : [...barbell(bar), ...(tool === 'smith' ? rails(bar[2]) : [])];
    return { pose: { ...trunk, hands, feet: planted(), shrug: mix(-2, 26, p) }, gear };
  },
});

// ─── Rows ────────────────────────────────────────────────────────────────────

interface RowOptions { tool?: Tool | 'tbar'; under?: boolean; grip?: number; fromFloor?: boolean; lean?: number }
export const bentRow: Make<RowOptions> = ({ tool = 'barbell', under = false, grip = 2.5, fromFloor = false, lean = fromFloor ? 80 : 58 } = {}) => ({
  hands: 'grip', view: 58, pace: [1, 0.3, 1.4, fromFloor ? 0.6 : 0.2], cues: ['Flat back, chest up', tool === 'tbar' ? 'Pull the handle to your upper stomach' : fromFloor ? 'Start every rep from the floor' : 'Pull the bar to your lower ribs'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, hipHeight(k) - (fromFloor ? 1.5 : 1.0), -2.0], lean, round: -8, nod: -18 }, S = shoulderHeight(k);
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), low: Vec = [s * (tool === 'tbar' ? 0.75 : grip), fromFloor ? 2.25 : Math.max(2.25, from[1] - k.armLength * 0.975), from[2] - (tool === 'tbar' ? 0.2 : 0.4)];
      const high = k.carried(trunk, 'chest', [s * (tool === 'tbar' ? 0.75 : grip), S - 3.6, 1.65]);
      return { at: mixVec(low, high, p), thumb: tool === 'tbar' || tool === 'dumbbell' ? AHEAD : [under ? s : -s, 0, 0], elbow: [s * (under || tool === 'tbar' ? 0.25 : 0.75), 1, -0.7] };
    });
    const c = middle(hands), gear: Part[] = tool === 'tbar' ? (() => { const root: Vec = [0, 0.4, -9], way = unit(sub(c, root)), end = add(c, scale(way, 3.2)); return [rod(root, add(end, scale(way, 0.8)), 0.17), rod(end, add(end, scale(way, 0.6)), 1.7, 'dark'), rod([-0.95, c[1], c[2]], [0.95, c[1], c[2]], 0.12), handle(hands.L.at, AHEAD, 0.7), handle(hands.R.at, AHEAD, 0.7)]; })() : tool === 'dumbbell' ? pairOf(hands) : barbell(c);
    return { pose: { ...trunk, hands, feet: planted(tool === 'tbar' ? 1.9 : 1.5) , protract: mix(6, -10, p) }, gear };
  },
});

export const supportedRow: Make<{ flat?: boolean; tool?: 'dumbbell' | 'barbell' }> = ({ flat = false, tool = 'dumbbell' } = {}) => ({
  hands: 'grip', view: 58, pace: [1, 0.4, 1.4, 0.2], cues: ['Chest stays on the pad', 'Drive your elbows back and squeeze'],
  at(k, p) {
    const tilt = flat ? 0 : 35, top = flat ? 8.4 : 5.0, along: Vec = [0, sin(tilt), cos(tilt)], out: Vec = [0, cos(tilt), -sin(tilt)];
    const trunk: Trunk = { hips: flat ? [0, top + 1.1, -1.6] : [0, 5.7, -1.6], lean: 90 - tilt, nod: -16, round: -4 }, S = shoulderHeight(k);
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), low: Vec = [s * 2.3, from[1] - k.armLength * 0.975, from[2] - 0.1];
      return { at: mixVec(low, k.carried(trunk, 'chest', [s * 2.7, S - 3.1, flat ? 2.0 : 1.4]), p), thumb: tool === 'barbell' ? [-s, 0, 0] : AHEAD, elbow: [s * 0.5, 1, -0.6] };
    });
    const centre = add(add(trunk.hips, scale(along, flat ? 3.2 : 3.4)), scale(out, -1.5));
    const gear: Part[] = [pad(centre, [2.4, 0.55, flat ? 11 : 7.4], turn([1, 0, 0], -tilt)), box([0, centre[1] / 2 - 0.2, centre[2]], [0.5, centre[1] - 0.5, 0.5]), box([0, 0.15, centre[2]], [3.4, 0.3, 4.4]), ...(tool === 'barbell' ? barbell(middle(hands), { plate: 1.6 }) : pairOf(hands))];
    const feet = flat ? both((s): FootPose => ({ at: [s * 0.8, top + 1, -10.2], knee: [0, -1, 0], follow: -35 })) : both((s): FootPose => ({ at: [s * 1.7, 0, -6.4], heel: 38, knee: [s * 0.3, -0.5, 1] }));
    return { pose: { ...trunk, hands, feet, protract: mix(8, -12, p) }, gear };
  },
});

export const singleArmRow: Make<{ meadows?: boolean }> = ({ meadows = false } = {}) => ({
  hands: 'grip', view: -58, pace: [1, 0.3, 1.4, 0.2], cues: ['Pull towards your hip, not your shoulder', 'Keep your shoulders level'],
  at(k, p) {
    const trunk: Trunk = { hips: meadows ? [0, 8.2, -1.8] : [0.2, 9.1, -1.9], lean: meadows ? 72 : 78, round: -6, nod: -14, twist: mix(0, -7, p) }, S = shoulderHeight(k), from = k.shoulder(trunk, 'R');
    const at = mixVec([from[0] - 0.2, from[1] - k.armLength * 0.975, from[2] + 0.2], k.carried(trunk, 'chest', [-2.4, S - 4.4, 0.6]), p);
    const hands: Record<Side, HandPose> = { R: { at, thumb: meadows ? [1, 0, 0.2] : AHEAD, elbow: [-0.25, 1, -0.7] }, L: { at: [1.7, 4.7, from[2] + 0.3], thumb: [-1, 0, 0.2], elbow: [1, 0, -0.5], reach: DOWN } };
    const gear: Part[] = [];
    if (meadows) { const root: Vec = [-3, 0.4, 14], end = at, way = unit(sub(end, root)); gear.push(rod(root, add(end, scale(way, 0.7)), 0.18), rod(add(end, scale(way, -1.3)), add(end, scale(way, -0.8)), 1.5, 'dark')); hands.L = { at: [1.5, 5.7, 1.9], thumb: [-1, 0, 0], elbow: [1, 0.3, -0.5], reach: [0, -0.8, 0.5] }; } else gear.push(...dumbbell(at, AHEAD, 1.25), ...bench([1.7, 4.4, -2.4 + 8.4], 0, { seat: 0.1, back: 9.6 }));
    const feet: Record<Side, FootPose> = meadows ? { L: { at: [1.4, 0, 2.6], knee: AHEAD }, R: { at: [-1.4, 0, -4.2], heel: 25, knee: AHEAD } } : { R: { at: [-1.9, 0, 0.2], knee: AHEAD }, L: { at: [1.8, 5.0, -6.3], knee: [0, -0.6, 1], follow: -40 } };
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

export const cableRow: Make<{ machine?: boolean; plate?: boolean }> = ({ machine = false, plate = false } = {}) => ({
  hands: 'grip', view: 62, pace: [1, 0.4, 1.4, 0.2], cues: ['Sit tall, shoulders down', 'Pull to your stomach and squeeze your shoulder blades'],
  at(k, p) {
    const top = machine ? 4.3 : 3.0, trunk = seated(k, { top, lean: machine ? 0 : mix(12, -6, p), round: machine ? 0 : mix(6, -6, p) }), S = shoulderHeight(k);
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), w = machine ? 1.9 : 0.6;
      const far: Vec = [s * w, from[1] - 1.6, from[2] + Math.sqrt((k.armLength * 0.975) ** 2 - 2.56 - (from[0] - s * w) ** 2)];
      return { at: mixVec(far, k.carried(trunk, 'chest', [s * (w + 0.5), S - 3.7, 2.0]), p), thumb: UP, elbow: [s * 0.4, -0.5, -1] };
    });
    const c = middle(hands), gear: Part[] = machine
      ? [pad([0, 4.02, 0.1], [2.8, 0.55, 3.4]), box([0, 2, 0], [0.7, 3.6, 0.7]), pad([0, 9.6, 2.2], [2.2, 4.6, 0.7]), box([0, 5, 3.6], [0.7, 10, 0.7]), box([0, 0.2, 2.5], [4.4, 0.4, 8]), ...SIDES.flatMap(side => { const s = sign(side), h = hands[side].at, hinge: Vec = [s * 2.6, plate ? 13.5 : 1, 7]; return [handle(h, UP, 0.8), rod(add(h, [0, plate ? 0.8 : -0.8, 0]), hinge, 0.17), rod(hinge, [0, hinge[1], 7], 0.2), ...(plate ? [rod(add(mixVec(h, hinge, 0.6), [s * 0.3, 0, 0]), add(mixVec(h, hinge, 0.6), [s * 0.8, 0, 0]), 1.6, 'dark')] : [])]; }), box([0, plate ? 7 : 1, 7], [0.7, plate ? 14 : 2, 0.7])]
      : [pad([0, top - 0.28, -0.6], [2.8, 0.55, 7]), box([0, 1.3, -0.6], [0.6, 2.4, 6]), ...column([0, 0, 13], [0, 6.2, 12.2], add(c, [0, 0, 0.7]), mix(0.5, 3.6, p)), handle(hands.L.at, UP, 0.55), handle(hands.R.at, UP, 0.55), rod(add(hands.L.at, [0, -0.4, 0]), add(c, [0, 0, 0.7]), 0.1), rod(add(hands.R.at, [0, -0.4, 0]), add(c, [0, 0, 0.7]), 0.1), box([0, 2.6, 9.4], [4.6, 3.2, 0.3], 'dark', turn([1, 0, 0], 20))];
    const feet = machine ? seatedFeet(4.4, 1.9) : both((s): FootPose => ({ at: [s * 1.2, 2.2, 7.9], knee: [s * 0.2, 1, 0], follow: 6 }));
    return { pose: { ...trunk, hands, feet, protract: mix(10, -12, p) }, gear };
  },
});

export const invertedRow: Make<object> = () => ({
  hands: 'grip', view: 66, cues: ['Body straight from heels to head', 'Pull your chest to the bar'],
  at(k, p) {
    const barY = 8.6, heel: Vec = [0, 0.9, 11.5], shoulderY = mix(barY - k.armLength * 0.97, barY - 2.2, p), run = shoulderHeight(k) - 0.9;
    const tilt = Math.asin((shoulderY - heel[1]) / run) * 180 / Math.PI, hips = add(heel, scale([0, sin(tilt), -cos(tilt)], hipHeight(k) - 0.9));
    const trunk: Trunk = { hips, lean: -(90 - tilt), nod: 6 }, z = k.shoulder({ ...trunk }, 'L')[2] + mix(0.1, 1.2, p);
    const hands = both((s): HandPose => ({ at: [s * 2.6, barY, z], thumb: [-s, 0, 0], elbow: [s * 0.7, -1, 0.5] }));
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 0.8, heel[1], heel[2]], knee: UP, follow: 8 })), protract: mix(6, -12, p) }, gear: [rod([-6, barY, z], [6, barY, z], 0.16), ...[1, -1].flatMap(s => [box([s * 6, 7, z - 0.3], [0.5, 14, 0.5]), box([s * 6, 0.15, z], [0.6, 0.3, 5])])] };
  },
});

export const facePull: Make<object> = () => ({
  hands: 'grip', view: 48, pace: [1.1, 0.5, 1.4, 0.2], cues: ['Pull the rope towards your forehead', 'Finish with elbows high and hands apart'],
  at(k, p) {
    const trunk = upright(k, { lean: -4 }), S = shoulderHeight(k);
    const hands = both((s): HandPose => ({ at: mixVec([s * 0.45, S + 0.9, k.armLength * 0.9], [s * 2.3, S + 1.9, 1.5], p), thumb: mixVec([0, 1, -0.2], [0, 0.7, -0.7], p), elbow: [s, 0.15, -0.4] }));
    const knot: Vec = [0, S + mix(1.0, 1.9, p), mix(k.armLength + 0.8, 3.4, p)];
    return { pose: { ...trunk, hands, feet: { L: { at: [1.2, 0, 2.4], knee: AHEAD }, R: { at: [-1.2, 0, 0.2], knee: AHEAD } }, protract: mix(8, -12, p) }, gear: [...column([0, 0, 12], [0, 16.4, 11.2], knot, mix(0.4, 3.4, p)), rod(hands.L.at, knot, 0.12, 'dark'), rod(hands.R.at, knot, 0.12, 'dark')] };
  },
});

// ─── Pull-ups and pulldowns ──────────────────────────────────────────────────

interface PullOptions { grip?: number; under?: boolean; neutral?: boolean; weighted?: boolean; hold?: boolean; down?: boolean }
export const pullUp: Make<PullOptions> = ({ grip = 3.1, under = false, neutral = false, weighted = false, hold = false, down = false } = {}) => ({
  hands: 'grip', view: 28, hold, pace: down ? [0.6, 0.4, 3.4, 0.3] : [1.2, 0.3, 1.6, 0.3], cues: hold ? ['Relax into a long hang, grip firm', 'Keep breathing'] : ['Pull your elbows down to your ribs', down ? 'Lower yourself as slowly as you can' : 'Start every rep from straight arms'],
  at(k, p) {
    const barY = 21.4, q = hold ? 0 : p, S = shoulderHeight(k), H = hipHeight(k), drop = mix(k.armLength * 0.965 + 0.1, 1.0, q);
    const trunk: Trunk = { hips: [0, barY - drop - (S - H), mix(-0.4, -1.0, q)], lean: mix(0, -10, q), nod: mix(-4, -14, q) };
    const hands = both((s): HandPose => ({ at: [s * grip, barY, 0.4], thumb: neutral ? BACK : [under ? s : -s, 0, 0], elbow: under ? [s * 0.15, -0.6, 1] : [s, -0.7, 0.25] }));
    const feet = both((s): FootPose => ({ at: [s * 0.6, trunk.hips[1] - 8.0, trunk.hips[2] - 1.4], knee: [s * 0.1, 0, 1], follow: -32 }));
    const gear = pullUpBar([0, barY, 0.4]);
    if (weighted) { const h = trunk.hips, w: Vec = [0, h[1] - 3.6, h[2] + 2]; gear.push(cord(add(h, [0.9, 0.9, 1]), w), cord(add(h, [-0.9, 0.9, 1]), w), rod(add(w, [0, -1.2, -0.25]), add(w, [0, -1.2, 0.25]), 1.4, 'dark')); }
    return { pose: { ...trunk, hands, feet, shrug: mix(8, -10, q) }, gear };
  },
});

interface PulldownOptions extends PullOptions { single?: boolean; kneel?: boolean }
export const pulldown: Make<PulldownOptions> = ({ grip = 3.4, under = false, neutral = false, single = false, kneel = false } = {}) => ({
  hands: 'grip', view: 38, cues: ['Pull your elbows to your ribs', 'Chest up, lean back only a little'],
  at(k, p) {
    const trunk: Trunk = kneel ? { hips: [0, 5.4, 0], lean: mix(6, -4, p) } : seated(k, { lean: mix(-2, -16, p) }), S = shoulderHeight(k);
    const hands = both((s, side): HandPose => {
      if (single && side === 'L') return kneel ? onHips(k, trunk, side) : { at: [1.5, 6.3, 2.6], thumb: [-1, 0, 0.3], elbow: [1, 0, -0.4] };
      const from = k.shoulder(trunk, side), w = single ? 1.9 : grip, out = Math.abs(s * w - from[0]);
      const top: Vec = [s * w, from[1] + Math.sqrt((k.armLength * 1.0) ** 2 - out * out - 0.7), from[2] + 1.3];
      return { at: mixVec(top, k.carried(trunk, 'chest', [s * w, S - 0.9, 2.3]), p), thumb: neutral || single ? [0, 0.1, -1] : [under ? s : -s, 0, 0], reach: neutral || single || under ? mixVec([0, 1, 0.1], [0, 1, 0.5], p) : undefined, elbow: [s * (under || neutral || single ? 0.4 : 1), -1, under ? 0.35 : 0] };
    });
    const c = single ? hands.R.at : middle(hands), hub: Vec = add(c, [0, 1.1, 0]), wheel: Vec = [c[0], 21, hub[2]];
    const gear: Part[] = [box([0, 11, 8], [2.6, 22, 0.6]), box([0, 21.8, 4.6], [0.6, 0.5, 7.4]), box([0, 0.2, 4], [4, 0.4, 9]), box([0, mix(3.4, 6.4, p), 7.5], [1.8, 4.2, 0.6], 'dark', NO_TURN, 0.06), rod(add(wheel, [-0.12, 0, 0]), add(wheel, [0.12, 0, 0]), 0.5, 'dark'), cord(hub, wheel)];
    if (single) gear.push(handle(c, hands.R.thumb), rod(c, hub, 0.06)); else {
      const w = grip + 0.9; gear.push(cord(c, hub));
      if (neutral) gear.push(rod(add(c, [-grip, 0.4, 0]), add(c, [grip, 0.4, 0]), 0.13), handle(hands.L.at, AHEAD), handle(hands.R.at, AHEAD));
      else gear.push(rod(add(c, [-grip + 0.4, 0, 0]), add(c, [grip - 0.4, 0, 0]), 0.13), ...[1, -1].map(s => rod(add(c, [s * (grip - 0.4), 0, 0]), add(c, [s * w, grip > 2.8 ? -0.45 : 0, 0]), 0.13)));
    }
    if (!kneel) gear.push(pad([0, 4.02, 0], [2.8, 0.55, 3.4]), box([0, 2, 0], [0.7, 3.6, 0.7]), rod([-2, 6.5, 2.9], [2, 6.5, 2.9], 0.55, 'pad'), box([0, 3.6, 3.6], [0.4, 6.6, 0.4]));
    const feet = kneel ? both((s): FootPose => ({ at: [s * 1.2, 0.7, -3.9], knee: AHEAD, follow: -62 })) : seatedFeet(3.6, 1.6);
    return { pose: { ...trunk, hands, feet, shrug: mix(8, -8, p) }, gear };
  },
});

export const straightArmPulldown: Make<{ rope?: boolean }> = ({ rope = false } = {}) => ({
  hands: 'grip', view: 60, cues: ['Arms stay nearly straight', 'Sweep the bar down to your thighs with your lats'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, hipHeight(k) - 0.5, -1.2], lean: mix(28, 14, p), round: -4 }, r = k.armLength * (rope ? 0.93 : 0.96);
    const hands = both((s, side): HandPose => { const from = k.shoulder(trunk, side), a = mix(128, rope ? 20 : 14, p); return { at: [s * (rope ? 0.7 : 1.9), from[1] - r * cos(a), from[2] + r * sin(a)], thumb: rope ? [0, sin(a) , cos(a)] : [-s, 0, 0], elbow: [s, -0.1, -0.2] }; });
    const c = middle(hands), hub = add(c, [0, 0.4, 0.6]);
    return { pose: { ...trunk, hands, feet: planted() }, gear: [...column([0, 0, 11], [0, 20, 10.2], hub, mix(0.4, 4, p)), ...(rope ? SIDES.map(side => rod(hands[side].at, hub, 0.12, 'dark')) : [rod([-3, c[1], c[2]], [3, c[1], c[2]], 0.14)])] };
  },
});

export const pullover: Make<object> = () => ({
  hands: 'grip', view: 68, pace: [1.8, 0.2, 1.4, 0.3], cues: ['Lower behind your head with soft elbows', 'Ribs stay down'],
  at(k, p) {
    const base = onBench(0), { trunk } = base, from = k.shoulder(trunk, 'L'), a = mix(8, 98, p), r = k.armLength * 0.9;
    const hands = both((s): HandPose => ({ at: [s * 0.5, from[1] + r * cos(a), from[2] - r * sin(a)], thumb: [-s, 0, 0.2], elbow: [s, 0.1, 0] }));
    const c = middle(hands), way: Vec = [0, cos(a), -sin(a)];
    return { pose: { ...trunk, hands, feet: base.feet }, gear: [...base.gear, ...dumbbell(sub(c, scale(way, -0.7)), way, 1.2)] };
  },
});

// ─── Arms ────────────────────────────────────────────────────────────────────

type CurlGrip = 'under' | 'over' | 'hammer' | 'zottman';
interface CurlOptions { tool?: Tool; grip?: CurlGrip; width?: number; at?: 'stand' | 'incline' | 'preacher' | 'spider' | 'concentration' | 'bayesian'; cross?: boolean; drag?: boolean; single?: boolean }
export const curl: Make<CurlOptions> = ({ tool = 'dumbbell', grip = 'under', width = 2.4, at: place = 'stand', cross: crossed = false, drag = false } = {}) => ({
  hands: 'grip', view: place === 'stand' ? 40 : place === 'concentration' ? -40 : 60, pace: [1.1, 0.3, 1.6, 0.2], loop: grip === 'zottman' ? 5 : undefined,
  cues: [drag ? 'Drag the bar up your body, elbows back' : place === 'incline' ? 'Upper arms hang straight down' : place === 'stand' || place === 'bayesian' ? 'Elbows stay by your sides' : 'Upper arms stay still on the support', grip === 'zottman' ? 'Turn the palms down before you lower' : 'Lower all the way under control'],
  at(k, time) {
    // A Zottman curl turns the palms down at the top and up again at the bottom, so it runs round instead of back.
    const zottman = grip === 'zottman', p = zottman ? ease(time / 0.33) - ease((time - 0.48) / 0.4) : time;
    const palmDown = zottman ? ease((time - 0.34) / 0.14) - ease((time - 0.88) / 0.12) : grip === 'over' ? 1 : grip === 'hammer' ? 0.5 : 0;
    const upper = k.rig.joints['upperArm.L'][1] - k.rig.joints['forearm.L'][1] + 0.05;
    let trunk: Trunk = upright(k), feet = planted(1.4), gear: Part[] = [];
    let armUp = 0, armOut = 6; // degrees the upper arm swings ahead of the trunk's own down, and away from the side
    let from = 12;
    const to = place === 'preacher' ? 116 : grip === 'over' ? 118 : 130;
    if (place === 'incline') { const base = onBench(52); ({ trunk, feet, gear } = base); armUp = 4; armOut = 16; from = 4; }
    if (place === 'preacher') { trunk = seated(k, { lean: 16 }); feet = seatedFeet(4.2); armUp = 48; const top = middleOf(k, trunk), slope: Vec = [0, -cos(armUp), sin(armUp)], centre = add(add(top, scale(slope, 2.4)), scale([0, sin(armUp), cos(armUp)], -0.95)); gear = [pad(centre, [5.4, 0.6, 3.8], turn([1, 0, 0], 90 - armUp)), box([0, centre[1] / 2 - 0.4, centre[2]], [0.6, centre[1] - 0.6, 0.6]), box([0, 0.2, 2.4], [4, 0.4, 7]), pad([0, 4.02, -0.2], [3, 0.55, 3]), box([0, 2, -0.2], [0.6, 3.6, 0.6])]; from = 10; }
    if (place === 'spider') { trunk = { hips: [0, 6.6, -2.6], lean: 42, nod: -10 }; feet = both((s): FootPose => ({ at: [s * 1.6, 0, -5.8], heel: 25, knee: [s * 0.3, -0.3, 1] })); armUp = 0; from = 6; gear = [pad([0, 7.9, 1.6], [2.2, 0.55, 7.6], turn([1, 0, 0], -48)), box([0, 3.6, 2.2], [0.5, 7, 0.5]), box([0, 0.15, 1.4], [3.4, 0.3, 5])]; }
    if (place === 'bayesian') { trunk = upright(k, { lean: 6, back: -0.4 }); armUp = -24; feet = { L: { at: [1.3, 0, 2.8], knee: AHEAD }, R: { at: [-1.3, 0, 0.2], knee: AHEAD } }; }
    if (drag) { armOut = 4; }
    if (place === 'concentration') {
      trunk = seated(k, { lean: 38, round: 14, nod: 6 }); feet = seatedFeet(4.4, 3.1);
      const elbow: Vec = [-1.5, 6.2, 4.0], bend = mix(8, 128, p), r = k.armLength - 2.5, at: Vec = [elbow[0] + r * sin(bend) * 0.75, elbow[1] - r * cos(bend), elbow[2] + r * sin(bend) * 0.35];
      const hands: Record<Side, HandPose> = { R: { at, thumb: [-0.6, 0, 1], elbow: [-0.9, -0.4, 0.3] }, L: { at: [2.75, 5.85, 4.2], thumb: [-1, 0, 0.4], elbow: [1, 0.1, -0.6], reach: [0, -0.4, 1] } };
      return { pose: { ...trunk, hands, feet }, gear: [...bench([0, 4.3, 1.4], 0, { seat: 0.1, back: 9 }), ...dumbbell(at, hands.R.thumb)] };
    }
    const chest = k.trunk(trunk).chest.turn, worldArm = place === 'stand' || place === 'incline' || place === 'spider' || place === 'bayesian' || place === 'preacher';
    const r = k.armLength - upper;
    const hands = both((s, side): HandPose => {
      const shoulder = k.shoulder(trunk, side), lift = drag ? mix(0, -48, p) : armUp + mix(0, place === 'stand' ? 10 : 0, p), bend = drag ? mix(12, 118, p) : mix(from, to, p);
      const down: Vec = worldArm ? [s * sin(armOut), -cos(armOut) * cos(lift), sin(lift)] : rotate(chest, DOWN), elbow = add(shoulder, scale(unit(down), upper));
      const inwards = crossed ? 0.75 * p : 0, a = lift + bend, aim: Vec = unit([s * (0.10 - inwards), -cos(a), sin(a)]);
      const at = add(elbow, scale(aim, r));
      if (tool !== 'dumbbell' && tool !== 'none') at[0] = s * width;
      const thumb = add([s * cos(180 * palmDown), 0, 0], scale([0, sin(a), cos(a)], sin(180 * palmDown)));
      return { at, thumb, elbow: sub(elbow, mixVec(shoulder, at, 0.5)) };
    });
    if (place === 'bayesian') hands.R = onHips(k, trunk, 'R');
    const c = middle(hands);
    if (tool === 'dumbbell') gear.push(...pairOf(hands));
    else if (tool === 'barbell') gear.push(...barbell(c, { plate: 1.4, half: 7.4, inner: 4.8 }));
    else if (tool === 'ez') gear.push(...ezBar(c, [0, 0, 1]));
    else if (tool === 'machine') gear.push(rod([-2.8, c[1], c[2]], [2.8, c[1], c[2]], 0.15, 'dark'), ...[1, -1].flatMap(s => [rod([s * 2.8, c[1], c[2]], [s * 3.1, 8.4, 3.9], 0.17), box([s * 3.1, 4.2, 4.4], [0.4, 8.4, 0.4])]), box([0, 4, 7], [2.4, 8, 1.2]));
    else if (tool === 'cable' && place === 'bayesian') gear.push(...column([1.9, 0, -9], [1.9, 1.2, -8.2], hands.L.at, mix(0.4, 3, p)), handle(hands.L.at, hands.L.thumb));
    else if (tool === 'cable') { const z = place === 'preacher' ? 13 : 9; gear.push(...column([0, 0, z], [0, 1.1, z - 0.8], c, mix(0.4, 3.4, p))); if (grip === 'hammer') gear.push(...SIDES.map(side => rod(add(hands[side].at, scale(hands[side].thumb, 0.6)), add(c, scale(hands.L.thumb, -1)), 0.12, 'dark'))); else gear.push(rod(add(c, [-width - 0.8, 0, 0]), add(c, [width + 0.8, 0, 0]), 0.14)); }
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

export const wristCurl: Make<{ tool?: 'barbell' | 'dumbbell' | 'cable'; back?: boolean; behind?: boolean }> = ({ tool = 'barbell', back = false, behind = false } = {}) => ({
  hands: 'grip', view: behind ? 130 : 55, pace: [0.8, 0.3, 1.1, 0.2], cues: [behind ? 'Arms hang straight; only the wrists move' : 'Forearms rest on your thighs', back ? 'Lift your knuckles towards you' : 'Let the weight roll down, then curl it up'],
  at(k, p) {
    if (behind) {
      const trunk = upright(k), hands = both((s, side): HandPose => { const h = hanging(k, trunk, side, { out: 0.5, ahead: -1.5, bend: 0.965 }); return { at: [s * 2.1, h[1] + mix(0, 0.75, p), -1.7 - mix(0, 0.45, p)], thumb: [-s, 0, 0], elbow: [0, 0, -1], reach: rotate(turn([1, 0, 0], mix(-8, 48, p)), DOWN) }; });
      return { pose: { ...trunk, hands, feet: planted() }, gear: barbell(middle(hands), { plate: 1.4, half: 7.4, inner: 4.8 }) };
    }
    const trunk = seated(k, { lean: 34, round: 14 }), wrist: Vec = [1.75, 6.5, 5.3], a = back ? mix(-48, 34, p) : mix(-46, 42, p);
    const hands = both((s): HandPose => { const reach: Vec = [0, sin(a), cos(a)]; return { at: add([s * wrist[0], wrist[1], wrist[2]], add(scale(reach, 0.9), scale(rotate(turn([1, 0, 0], -a), back ? DOWN : UP), 0.3))), thumb: [back ? -s : s, 0, 0], reach, elbow: [s * 0.5, -1, -0.4] }; });
    const c = middle(hands);
    return { pose: { ...trunk, hands, feet: seatedFeet(4.4, 1.7) }, gear: [...bench([0, 4.3, 1.4], 0, { seat: 0.1, back: 9 }), ...(tool === 'barbell' ? barbell(c, { plate: 1.2, half: 7, inner: 4.6 }) : tool === 'cable' ? [rod([-3, c[1], c[2]], [3, c[1], c[2]], 0.14), ...column([0, 0, 13], [0, 1, 12.2], c, mix(0.4, 0.9, p))] : pairOf(hands))] };
  },
});

export const pushdown: Make<{ single?: boolean; rope?: boolean }> = ({ single = false, rope = false } = {}) => ({
  hands: 'grip', view: 48, pace: [1, 0.4, 1.4, 0.2], cues: ['Elbows pinned to your sides', 'Straighten fully, then return to 90 degrees'],
  at(k, p) {
    const trunk = upright(k, { lean: 9, back: 0.5 }), upper = 2.52, r = k.armLength - upper;
    const hands = both((s, side): HandPose => {
      if (single && side === 'L') return onHips(k, trunk, side);
      const elbow = add(k.shoulder(trunk, side), [s * 0.25, -upper, 0.35]), a = mix(108, 12, p);
      return { at: [rope ? s * mix(0.55, 1.5, p) : single ? elbow[0] + 0.4 : s * 1.5, elbow[1] - r * cos(a), elbow[2] + r * sin(a)], thumb: rope || single ? [0, sin(a), cos(a)] : [-s, 0, 0], elbow: [s * 0.35, -0.1, -1] };
    });
    const c = single ? hands.R.at : middle(hands), hub = add(c, [0, rope || single ? 1.2 : 0.2, 0.2]);
    return { pose: { ...trunk, hands, feet: planted(1.4) }, gear: [...column([single ? -1.4 : 0, 0, 8.6], [single ? -1.4 : 0, 19.4, 7.8], hub, mix(0.4, 3.4, p)), ...(single ? [handle(c, hands.R.thumb), rod(c, hub, 0.06)] : rope ? SIDES.map(side => rod(add(hands[side].at, scale(hands[side].thumb, -0.4)), hub, 0.13, 'dark')) : [rod([-2.4, c[1], c[2]], [2.4, c[1], c[2]], 0.15)])] };
  },
});

export const overheadExtension: Make<{ tool?: 'dumbbell' | 'cable'; single?: boolean; sit?: boolean }> = ({ tool = 'dumbbell', single = false, sit = false } = {}) => ({
  hands: 'grip', view: 62, cues: ['Elbows point up and stay narrow', 'Lower behind your head until you feel a stretch'],
  at(k, p) {
    const cable = tool === 'cable', trunk = sit ? seated(k, { lean: -4 }) : upright(k, cable ? { lean: 22, back: 0.9, round: -4 } : { lean: -1 }), upper = 2.52, r = k.armLength - upper;
    const hands = both((s, side): HandPose => {
      if (single && side === 'L') return onHips(k, trunk, side);
      const from = k.shoulder(trunk, side), raise = cable ? 128 : 166, elbow = add(from, [-s * 0.35, 0.75 - upper * cos(raise), upper * sin(raise)]), a = raise + mix(cable ? 112 : 128, 6, p);
      return { at: [single ? elbow[0] + 0.3 : s * mix(0.5, cable ? 0.9 : 0.5, p), elbow[1] - r * cos(a), elbow[2] + r * sin(a)], thumb: cable || single ? [0, sin(a) , cos(a)] : [-s, 0, 0.3], elbow: sub(elbow, mixVec(from, [elbow[0], elbow[1] - r * cos(a), elbow[2] + r * sin(a)], 0.5)) };
    });
    const c = single ? hands.R.at : middle(hands), gear: Part[] = sit ? bench([0, 4.3, -0.75], 86, { seat: 3.4, back: 5 }) : [];
    if (cable) { const hub = add(c, [0, 0, -1.3]); gear.push(...column([0, 0, -10], [0, 14.5, -9.2], hub, mix(0.4, 3, p)), ...SIDES.map(side => rod(hands[side].at, hub, 0.12, 'dark'))); } else if (single) gear.push(...dumbbell(c, [1, 0, 0])); else gear.push(...dumbbell(add(c, [0, -0.75, 0]), UP, 1.25));
    return { pose: { ...trunk, hands, feet: sit ? seatedFeet() : cable ? { L: { at: [1.2, 0, 3.4], knee: AHEAD }, R: { at: [-1.2, 0, -1.4], heel: 22, knee: AHEAD } } : planted() }, gear };
  },
});

/** Extensions on a bench: skull crushers, JM and California presses, Tate presses. */
export const lyingExtension: Make<{ tool?: 'ez' | 'barbell' | 'dumbbell'; kind?: 'skull' | 'jm' | 'tate' }> = ({ tool = 'ez', kind = 'skull' } = {}) => ({
  hands: 'grip', view: 58, cues: kind === 'tate' ? ['Elbows out, weights come down to your chest', 'Press by straightening the elbows'] : kind === 'jm' ? ['Lower towards your chin, elbows ahead', 'Halfway between a press and an extension'] : ['Upper arms stay still', 'Lower to your forehead or just behind'],
  at(k, p) {
    const base = onBench(0), { trunk } = base;
    const hands = both((s, side): HandPose => {
      const from = k.shoulder(trunk, side), w = tool === 'dumbbell' ? 1.5 : 1.5, top: Vec = [s * w, from[1] + k.armLength * 0.98, from[2] - 0.2];
      const low: Vec = kind === 'tate' ? [s * 0.8, from[1] + 1.4, from[2] + 1.0] : kind === 'jm' ? [s * w, from[1] + 2.4, from[2] - 0.9] : [s * w, from[1] + 1.3, from[2] - 3.0];
      const at = mixVec(top, low, p), bow = Math.sin(p * Math.PI) * (kind === 'skull' ? 1.0 : 0.2);
      return { at: [at[0], at[1] + bow * 0.7, at[2] - bow], thumb: kind === 'tate' ? [0, 0, -1] : tool === 'dumbbell' ? [0, 0.5, -1] : [-s, 0, 0], elbow: kind === 'tate' ? [s, 0.1, 0.2] : [s * 0.3, 0.7, 1] };
    });
    const c = middle(hands);
    return { pose: { ...trunk, hands, feet: base.feet }, gear: [...base.gear, ...(tool === 'ez' ? ezBar(c, [0, 0, -1], 1.3) : tool === 'barbell' ? barbell(c, { plate: 1.8 }) : pairOf(hands, 0.9))] };
  },
});

export const kickback: Make<object> = () => ({
  hands: 'grip', view: 66, cues: ['Upper arms level with your back', 'Straighten fully and pause'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, hipHeight(k) - 0.8, -1.8], lean: 64, round: -6, nod: -18 }, upper = 2.5, r = k.armLength - upper;
    const hands = both((s, side): HandPose => { const elbow = add(k.shoulder(trunk, side), [s * 0.35, -0.7, -upper * 0.95]), a = mix(-2, -82, p); return { at: [elbow[0], elbow[1] - r * cos(a), elbow[2] + r * sin(a)], thumb: [0, sin(a), cos(a)], elbow: [s * 0.2, 1, -0.3] }; });
    return { pose: { ...trunk, hands, feet: planted() }, gear: pairOf(hands, 0.8) };
  },
});

// ─── Squats, hinges and lunges ───────────────────────────────────────────────

type Load = 'none' | 'back' | 'front' | 'goblet' | 'dumbbell' | 'smith' | 'zercher' | 'belt';
interface SquatOptions { load?: Load; bottom?: number; lean?: number; width?: number; out?: number; box?: boolean; heels?: number; hold?: boolean }

function loaded(k: Skeleton, trunk: Trunk, load: Load, p: number): { hands: Record<Side, HandPose>; gear: Part[] } {
  const S = shoulderHeight(k);
  if (load === 'back' || load === 'smith') {
    const bar = k.carried(trunk, 'chest', [0, S + 0.55, -1.35]);
    return { hands: both((s): HandPose => ({ at: [s * 3.2, bar[1], bar[2]], thumb: [-s, 0, 0], elbow: local(k, trunk, [s * 0.4, -1, -0.5]) })), gear: barbell(bar) };
  }
  if (load === 'front') {
    const bar = k.carried(trunk, 'chest', [0, S + 0.35, 1.45]);
    return { hands: both((s): HandPose => ({ at: [s * 2.35, bar[1] + 0.05, bar[2] + 0.1], thumb: [-s, 0, 0], elbow: [s * 0.25, -0.2, 1], reach: [0, 0.8, -0.6] })), gear: barbell(bar) };
  }
  if (load === 'goblet') {
    const c = k.carried(trunk, 'chest', [0, S - 1.5, 2.3]);
    return { hands: both((s): HandPose => ({ at: add(c, [s * 0.55, 0.35, 0]), thumb: [0, 0.3, -1], elbow: [s * 0.7, -1, 0.1], reach: [-s * 0.2, 1, 0.3] })), gear: dumbbell(add(c, [0, -0.2, 0]), UP, 1.2) };
  }
  if (load === 'zercher') {
    const bar = k.carried(trunk, 'chest', [0, S - 1.75, 2.2]);
    return { hands: both((s): HandPose => ({ at: k.carried(trunk, 'chest', [s * 0.9, S - 0.3, 4.0]), thumb: local(k, trunk, [s * 0.3, 0.8, -0.6]), elbow: local(k, trunk, [s * 0.4, -1, -0.2]) })), gear: barbell(bar) };
  }
  if (load === 'dumbbell') { const hands = both((s, side): HandPose => ({ at: hanging(k, trunk, side, { out: 0.95, ahead: 0.2 }), thumb: AHEAD, elbow: [s * 0.3, 0, -1] })); return { hands, gear: pairOf(hands, 1.1) }; }
  if (load === 'belt') { const h = trunk.hips, w: Vec = [0, h[1] - 3.2, h[2] + 1.6]; return { hands: both((s): HandPose => ({ at: [s * 1.6, 10.4, 5.2], thumb: [-s, 0, 0], elbow: [s, -1, 0] })), gear: [cord(add(h, [1, 0.8, 0.9]), w), cord(add(h, [-1, 0.8, 0.9]), w), rod(add(w, [0, -1.0, 0]), add(w, [0, -0.2, 0]), 1.3, 'dark'), rod([-2.6, 10.4, 5.2], [2.6, 10.4, 5.2], 0.16), ...[1, -1].map(s => box([s * 2.6, 5.2, 5.2], [0.35, 10.4, 0.35])), ...[1, -1].map(s => block([s * 2.4, 0, 0.9], [2.2, 1, 4])) ] }; }
  return { hands: both((s, side): HandPose => ({ at: mixVec(hanging(k, trunk, side), [s * 1.5, k.shoulder(trunk, side)[1] - 0.4, k.shoulder(trunk, side)[2] + k.armLength * 0.96], p), thumb: [-s * (1 - p * 0.7), p * 0.7, 1 - p], elbow: [s, -0.5, -0.3] })), gear: [] };
}

export const squat: Make<SquatOptions> = ({ load = 'back', bottom = 4.9, lean = 34, width = 1.7, out = 16, box: onBox = false, heels = 0, hold = false } = {}) => ({
  hands: load === 'none' ? 'relaxed' : 'grip', view: 52, pace: [1.6, onBox ? 0.6 : 0.15, 1.2, 0.4], cues: [load === 'front' || load === 'zercher' ? 'Elbows up, chest tall' : 'Brace, then sit down between your hips', 'Knees follow your toes, whole foot down'],
  at(k, p) {
    const base = load === 'belt' ? 1 : 0, q = hold ? 1 : p, H = hipHeight(k) - 0.15;
    const trunk: Trunk = { hips: [0, base + heels * 0.5 + mix(H, onBox ? 5.6 : bottom, q), mix(-0.1, onBox ? -3.4 : -2.1 + heels * 0.6, q)], lean: mix(2, lean, q), round: -5 * q, nod: -lean * 0.4 * q };
    const { hands, gear } = loaded(k, trunk, load as Load, q);
    if (load === 'smith') gear.push(...rails(k.carried(trunk, 'chest', [0, shoulderHeight(k) + 0.55, -1.35])[2]));
    if (onBox) gear.push(box([0, 2.2, -4.4], [4.4, 4.4, 3.6], 'dark'));
    if (heels) gear.push(...SIDES.map(side => box([sign(side) * width, heels * 0.3, 0.1], [1.9, heels * 0.6, 1.5], 'dark')));
    const feet = both((s): FootPose => ({ at: [s * (load === 'belt' ? 2.2 : width), base, 1.55], out, heel: heels ? 20 * heels : 0, knee: [s * 0.42, 0, 1] }));
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

/** Squat machines that carry the body along a slope or an arc. */
export const machineSquat: Make<{ pendulum?: boolean }> = ({ pendulum = false } = {}) => ({
  hands: 'grip', view: 62, pace: [1.7, 0.2, 1.2, 0.3], cues: ['Hips and back stay on the pad', 'Lower until your thighs are level with the plate or deeper'],
  at(k, p) {
    const tilt = pendulum ? mix(-14, -30, p) : -32, way: Vec = [0, cos(32), -sin(32)], foot: Vec = [0, 1.6, 3.2];
    const start = add(foot, [0, 7.9, -3.6]), hips = pendulum ? mixVec([0, 9.9, -1.6], [0, 5.7, -2.0], p) : sub(start, scale(way, mix(0, 4.5, p)));
    const trunk: Trunk = { hips, lean: tilt, nod: 8 }, S = shoulderHeight(k);
    const hands = both((s): HandPose => ({ at: k.carried(trunk, 'chest', [s * 2.5, S + 0.35, 1.7]), thumb: local(k, trunk, [-s, 0, 0]), elbow: [s * 0.6, -1, 0.4], reach: local(k, trunk, [0, 1, 0.2]) }));
    const backPad = k.carried(trunk, 'chest', [0, S - 2.2, -1.75]), spin = turn([1, 0, 0], tilt), up = rotate(spin, UP);
    const gear: Part[] = [pad(backPad, [2.9, 8.6, 0.6], spin), ...[1, -1].map(s => pad(k.carried(trunk, 'chest', [s * 1.5, S + 1.0, 0.3]), [1.2, 0.8, 3], spin)), ...SIDES.map(side => handle(hands[side].at, hands[side].thumb)),
      box([0, 1.2, 3.8], [6.4, 0.4, 4.6], 'dark', turn([1, 0, 0], -18)), box([0, 0.2, 0], [5, 0.4, 14])];
    if (pendulum) gear.push(rod(add(backPad, scale(up, 4)), [0, 20, -7], 0.3), box([0, 10, -7.4], [1, 20, 0.8])); else for (const s of [1, -1]) gear.push(rod([s * 2.6, 0.6, foot[2] + 1.4], add([s * 2.6, 0.6, foot[2] + 1.4], scale(way, 19)), 0.22), box([s * 2.6, 7.6, -7.6], [0.4, 15.2, 0.4]));
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 1.6, 1.75, 4.3], heel: -18, out: 12, knee: [s * 0.35, 1, 1] })) }, gear };
  },
});

interface HingeOptions { tool?: 'barbell' | 'dumbbell' | 'trap' | 'cable' | 'back'; barLow?: number; hipLow?: number; hipBack?: number; width?: number; out?: number; grip?: number; single?: boolean; raised?: number; cue?: string }
export const hinge: Make<HingeOptions> = ({ tool = 'barbell', barLow = 2.25, hipLow = 6.3, hipBack = -2.3, width = 1.25, out = 8, grip = 2.15, single = false, raised = 0, cue } = {}) => ({
  hands: 'grip', view: 66, pace: [1.7, 0.2, 1.3, 0.4], cues: [cue ?? 'Push your hips back, bar close to your legs', 'Flat back from start to finish'],
  at(k, p) {
    const hips: Vec = [0, raised + mix(hipHeight(k) - 0.15, hipLow, p), mix(0, hipBack, p)], z = tool === 'trap' ? 0.4 : tool === 'dumbbell' ? 1.1 : mix(1.2, 1.35, p), low = barLow;
    const stand: Trunk = { hips: [0, raised + hipHeight(k) - 0.15, 0], lean: 1 }, reach = k.armLength * 0.985;
    let lean = 1;
    const top = k.shoulder(stand, 'L')[1] - Math.sqrt(reach * reach - (grip - 1.85) ** 2 - z * z * 0.7), barY = mix(top, low, p);
    if (tool === 'back') lean = mix(3, 74, p); else if (tool === 'cable') lean = mix(-2, 66, p); else {
      // How far the trunk has to lean for straight arms to reach the bar.
      let [a, b] = [0, 100];
      for (let i = 0; i < 18; i++) { lean = (a + b) / 2; const from = k.shoulder({ hips, lean, round: -5 }, 'L'); if (length(sub([grip, barY, z], from)) > reach) a = lean; else b = lean; }
      lean = Math.max(p * 4, lean);
    }
    const trunk: Trunk = { hips, lean, round: -5, nod: -lean * 0.35 };
    let gear: Part[] = [], hands: Record<Side, HandPose>;
    if (tool === 'back') ({ hands, gear } = loaded(k, trunk, 'back', p));
    else if (tool === 'cable') { const c = add(hips, [0, mix(-0.9, -1.9, p), mix(1.7, 0.5, p)]); hands = both((s): HandPose => ({ at: [s * 0.4, c[1], c[2]], thumb: [0, -0.8 * p, 1], elbow: [s, 0, -0.3] })); gear = [...column([0, 0, -11], [0, 1.2, -10.2], add(c, [0, -0.3, -0.9]), mix(3, 0.4, p)), ...SIDES.map(side => rod(hands[side].at, add(c, [0, -0.3, -0.9]), 0.12, 'dark'))]; }
    else {
      hands = both((s): HandPose => ({ at: [s * grip, barY, z], thumb: tool === 'trap' ? AHEAD : [-s, 0, 0], elbow: [s * 0.4, 0, -1] }));
      if (tool === 'barbell') gear = barbell([0, barY, z]); else if (tool === 'dumbbell') gear = pairOf(hands, 1.15);
      else gear = [...[1, -1].flatMap(s => [rod([s * grip, barY, z - 1.4], [s * grip, barY, z + 1.4], 0.14), rod([s * grip, barY, z + 1.4], [0, barY, z + 3.2], 0.14), rod([s * grip, barY, z - 1.4], [0, barY, z - 3.2], 0.14), ...barbell([0, barY, z]).slice(1).filter((_, i) => i !== 0 || s > 0)])].filter(part => part.kind !== 'rod' || part.radius !== 0.14 || Math.abs(part.a[0] - part.b[0]) < 9);
      if (tool === 'trap') gear = gear.filter((_, i) => i < 14);
    }
    if (raised) gear.push(block([0, 0, 0.9], [5, raised, 4.4]));
    const feet: Record<Side, FootPose> = both((s): FootPose => ({ at: [s * width, raised, 1.5], out, knee: [s * (width > 2.5 ? 0.9 : 0.2), 0, 1] }));
    if (single) feet.R = { at: add(hips, add([-1.1, 0, 0], scale([0, -cos(lean), -sin(lean)], mix(8.0, 8.6, p)))), knee: [0, -sin(lean) * 0.8, 1], follow: 0 };
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

interface LungeOptions { load?: Load; rearUp?: number; frontUp?: number; step?: 'back' | 'ahead'; deep?: boolean }
export const lunge: Make<LungeOptions> = ({ load = 'dumbbell', rearUp = 0, frontUp = 0, step, deep = false } = {}) => ({
  hands: load === 'none' ? 'relaxed' : 'grip', view: 60, pace: [1.5, 0.2, 1.2, 0.35], cues: ['Drop straight down, front heel stays flat', deep ? 'Let the front knee travel over your toes' : 'Push through the whole front foot'],
  at(k, p) {
    const H = hipHeight(k), front = 3.1, back = rearUp ? -4.9 : -3.4, moving = step ? clamp(p * 1.8, 0, 1) : 1, swing = step ? Math.sin(moving * Math.PI) * 1.1 : 0;
    const hipsZ = step === 'back' ? mix(front - 1.6, deep ? 1.0 : 0.1, p) : step === 'ahead' ? mix(back + 2.2, 0.1, p) : deep ? mix(0, 1.3, p) : mix(0.1, -0.1, p);
    const trunk: Trunk = { hips: [0, frontUp * 0.5 + mix(step ? H - 0.15 : H - 0.75, rearUp ? 4.9 : 4.7, p), hipsZ], lean: mix(3, rearUp ? 20 : 10, p) };
    const { hands, gear } = loaded(k, trunk, load, load === 'none' ? 0 : p), narrow = 1.05;
    const ahead: Vec = [narrow, frontUp + (step === 'ahead' ? swing : 0), step === 'ahead' ? mix(back + 3.4, front + 0.6, moving) : front];
    const behind: FootPose = rearUp ? { at: [-narrow, rearUp + 0.8, back - 1.9], knee: [0, -0.5, 1], heel: 172, out: 0 }
      : { at: [-narrow, step === 'back' ? swing : 0, step === 'back' ? mix(front, back, moving) : step === 'ahead' ? mix(back + 3.4, back + 1.0, clamp(p * 2, 0, 1)) : back], heel: step ? mix(0, 52, step === 'back' ? moving : p) : mix(38, 56, p), out: 0, knee: [0, -0.35, 1] };
    if (rearUp) gear.push(pad([0, rearUp - 0.28, back - 1.0], [8, 0.55, 2.8]), ...[1, -1].flatMap(s => [box([s * 3.2, rearUp / 2 - 0.2, back - 1.0], [0.4, rearUp - 0.4, 0.4]), box([s * 3.2, 0.14, back - 1.0], [0.5, 0.28, 3])]));
    if (frontUp) gear.push(block([narrow, 0, front], [2.4, frontUp, 4]));
    return { pose: { ...trunk, hands, feet: { L: { at: ahead, out: 4, knee: [0.1, 0, 1] }, R: behind } }, gear };
  },
});

export const stepUp: Make<object> = () => ({
  hands: 'grip', view: 60, pace: [1.4, 0.4, 1.5, 0.3], cues: ['Push through the foot on the box', 'Do not jump off the back foot'],
  at(k, p) {
    const top = 4.2, H = hipHeight(k), q = clamp((p - 0.1) / 0.9, 0, 1), trunk: Trunk = { hips: [0, mix(H - 0.3, top + H - 0.15, p), mix(-1.6, 2.6, Math.min(1, p * 1.25))], lean: mix(16, 2, p) };
    const { hands, gear } = loaded(k, trunk, 'dumbbell', p);
    return { pose: { ...trunk, hands, feet: { L: { at: [1.1, top, 4.2], knee: [0.15, 0, 1], out: 4 }, R: { at: [-1.1, mix(0, top, q) + Math.sin(q * Math.PI) * 1.1, mix(-1.0, 4.2, q)], heel: mix(24, 0, p), out: 4, knee: [-0.1, 0, 1] } } }, gear: [...gear, block([0, 0, 3.7], [5.4, top, 4.6])] };
  },
});

export const legPress: Make<{ calves?: boolean; single?: boolean; high?: boolean }> = ({ calves = false, single = false, high = false } = {}) => ({
  hands: 'grip', view: 66, pace: calves ? [0.9, 0.5, 1.2, 0.2] : [1.6, 0.2, 1.2, 0.3], cues: calves ? ['Only the ankles move', 'Pause in the stretch and at the top'] : ['Lower back stays on the pad', high ? 'Feet high and wide for glutes and hamstrings' : 'Do not lock your knees hard'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, 3.5, -1.0], lean: -52, nod: 16 }, slope = 45, way: Vec = [0, sin(slope), cos(slope)], q = calves ? 0 : p, w = high ? 2.6 : 1.5, up: Vec = [0, cos(slope), -sin(slope)];
    // The sole lies on the plate, which slides along its rails; on calf raises the ankle stays where it is.
    const heel = (calves ? mix(-14, 34, p) : 0) - 90 - slope, reach = mix(k.thighLength + k.shinLength - (calves ? 0.05 : 0.2), 4.4, q);
    const ankle = add(trunk.hips, add(scale(way, reach), scale(up, high ? 1.3 : 0))), ball = sub(ankle, rotate(turn([1, 0, 0], heel), k.ankleOverBall));
    const feet = both((s, side): FootPose => single && side === 'R' ? { at: [-1.6, 0, 5.4], knee: [-0.2, 1, 0.4] } : { at: add(ball, [s * w, 0, 0]), heel, out: high ? 18 : 6, knee: [s * 0.4, 1, -0.4] });
    const hands = both((s): HandPose => ({ at: [s * 2.4, 3.3, 0.2], thumb: [-s, 0, 0], elbow: [s, 0, -0.5] }));
    const centre = add(ball, add(scale(way, 0.25), scale(up, calves ? 2.6 : -0.4)));
    const gear: Part[] = [pad([0, 5.6, -4.3], [2.9, 8.6, 0.6], turn([1, 0, 0], -52)), pad([0, 2.2, -0.4], [2.9, 0.6, 3], turn([1, 0, 0], -14)), box([0, 1, -1.2], [1, 1.8, 3]), box([0, 0.2, 2], [4.4, 0.4, 15]),
      box(centre, [6.4, 0.4, 6], 'dark', turn([1, 0, 0], 90 - slope)), ...[1, -1].flatMap(s => [rod([s * 2.9, 0.6, 1.2], add([s * 2.9, 0.6, 1.2], scale(way, 17)), 0.24), rod(add(centre, add([s * 3.4, 0, 0], scale(way, 1.6))), add(centre, add([s * 4.2, 0, 0], scale(way, 1.6))), 1.5, 'dark'), box([s * 2.9, 6, 12.6], [0.4, 12, 0.4]), handle([s * 2.4, 3.3, 0.2], [1, 0, 0])])];
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

export const legExtension: Make<object> = () => ({
  hands: 'grip', view: 62, pace: [1.1, 0.5, 1.6, 0.2], cues: ['Sit back, knees in line with the pivot', 'Straighten fully and hold for a moment'],
  at(k, p) {
    const trunk = seated(k, { top: 5.6, lean: -12 }), a = mix(-8, 84, p), T = k.thighLength, L = k.shinLength;
    const knee = (s: number): Vec => [s * 1.35, trunk.hips[1] + 0.1, trunk.hips[2] + T - 0.05], ankle = (s: number) => add(knee(s), scale([0, -cos(a), sin(a)], L));
    const pivot = knee(0), end = add(pivot, scale([0, -cos(a), sin(a)], L - 0.7));
    const hands = both((s): HandPose => ({ at: [s * 2.1, 5.7, 0.7], thumb: AHEAD, elbow: [s, 0.2, -0.6] }));
    const front = add(end, scale([0, sin(a), cos(a)], 0.95));
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: ankle(s), knee: [0, 1, 0.3], follow: 12 })) }, gear: [...bench([0, 5.6, -0.9], 78, { seat: 4.6, back: 8 }), rod([-1.7, front[1], front[2]], [1.7, front[1], front[2]], 0.45, 'pad'), rod([2.3, pivot[1], pivot[2]], [2.3, front[1], front[2]], 0.17), rod([1.7, front[1], front[2]], [2.3, front[1], front[2]], 0.12), handle([2.1, 5.7, 0.7], AHEAD), handle([-2.1, 5.7, 0.7], AHEAD), box([0, 6.4, -4.2], [2.4, 12.8, 1.2], 'dark')] };
  },
});

export const legCurl: Make<{ sit?: boolean }> = ({ sit = false } = {}) => ({
  hands: 'grip', view: 64, pace: [1.1, 0.4, 1.7, 0.2], cues: [sit ? 'Thighs pressed under the pad' : 'Hips stay down on the pad', 'Lower slowly all the way'],
  at(k, p) {
    const T = k.thighLength, L = k.shinLength;
    if (sit) {
      const trunk = seated(k, { top: 5.6, lean: -14 }), a = mix(78, -22, p), y = trunk.hips[1] + 0.1, z = trunk.hips[2] + T - 0.05, way: Vec = [0, -cos(a), sin(a)], end = add([0, y, z], scale(way, L - 0.5)), under = add(end, scale([0, -sin(a), -cos(a)], 0.95));
      return { pose: { ...trunk, hands: both((s): HandPose => ({ at: [s * 1.3, 7.7, 2.9], thumb: [-s, 0, 0], elbow: [s, -0.6, -0.3] })), feet: both((s): FootPose => ({ at: add([s * 1.35, y, z], scale(way, L)), knee: [0, 1, 0.3], follow: 10 })) }, gear: [...bench([0, 5.6, -0.9], 76, { seat: 4.4, back: 8 }), rod([-1.8, under[1], under[2]], [1.8, under[1], under[2]], 0.45, 'pad'), rod([-1.8, 7.5, 3.2], [1.8, 7.5, 3.2], 0.4, 'pad'), rod([2.4, y, z], [2.4, under[1], under[2]], 0.17), rod([1.8, under[1], under[2]], [2.4, under[1], under[2]], 0.12), rod([2.2, 7.5, 3.2], [2.4, y, z], 0.14), box([0, 6.4, -4.2], [2.4, 12.8, 1.2], 'dark')] };
    }
    const top = 5.2, trunk: Trunk = { hips: [0, top + 1.05, 0], lean: 88, nod: -18 }, kneeZ = -T * 0.995, a = mix(4, 118, p), way: Vec = [0, sin(a), -cos(a)], roll = add([0, top + 0.95, kneeZ], add(scale(way, L - 0.4), scale([0, cos(a), sin(a)], 0.85)));
    return { pose: { ...trunk, hands: both((s): HandPose => ({ at: [s * 1.9, 3.6, 5.9], thumb: [0, 0, 1], elbow: [s, -0.6, 0.2] })), feet: both((s): FootPose => ({ at: add([s * 1.1, top + 0.95, kneeZ], scale(way, L)), knee: [0, -1, 0.05], follow: 8 })) }, gear: [pad([0, top - 0.28, 1.5], [3, 0.55, 10.6]), box([0, 2.4, 1.5], [0.7, 4.6, 7]), box([0, 0.2, 1], [4, 0.4, 11]), rod([-1.7, roll[1], roll[2]], [1.7, roll[1], roll[2]], 0.45, 'pad'), rod([2.2, top + 0.9, kneeZ], [2.2, roll[1], roll[2]], 0.17), rod([1.7, roll[1], roll[2]], [2.2, roll[1], roll[2]], 0.12), handle([1.9, 3.6, 5.9], AHEAD), handle([-1.9, 3.6, 5.9], AHEAD)] };
  },
});

export const hipMachine: Make<{ close?: boolean }> = ({ close = false } = {}) => ({
  hands: 'grip', view: 12, pace: [1.1, 0.4, 1.6, 0.2], cues: [close ? 'Squeeze your thighs together slowly' : 'Push your knees apart, then return slowly', 'Sit tall against the pad'],
  at(k, p) {
    const trunk = seated(k, { lean: -8 }), a = close ? mix(38, 4, p) : mix(6, 40, p), T = k.thighLength;
    const knee = (s: number): Vec => [s * (1.05 + T * sin(a)), 5.5, T * cos(a)];
    const feet = both((s): FootPose => { const at = knee(s); return { at: [at[0] - s * 0.1, 1.2, at[2] + 0.3], knee: [s * sin(a), 0.9, cos(a)], follow: 4 }; });
    const gear = [...bench([0, 4.3, -0.8], 82, { seat: 2.8 }), box([0, 7, -3.4], [2.4, 14, 1.1], 'dark'), box([0, 1.6, 2], [0.6, 0.5, 4.4]), ...SIDES.flatMap(side => { const s = sign(side), at = knee(s), n: Vec = [s * cos(a) * (close ? -1 : 1), 0, -sin(a) * (close ? -1 : 1)], c = add(add(at, [0, 0.1, -0.5]), scale(n, 1.05)); return [pad(c, [0.55, 1.9, 2.2], turn([0, 1, 0], s * a)), rod(c, [s * 0.4, 1.7, 0.4], 0.17), handle([s * 2, 4.5, 0], AHEAD)]; })];
    return { pose: { ...trunk, hands: both((s): HandPose => ({ at: [s * 2, 4.5, 0], thumb: AHEAD, elbow: [s, 0, -0.6] })), feet }, gear };
  },
});

export const calfRaise: Make<{ kind?: 'stand' | 'sit' | 'donkey' }> = ({ kind = 'stand' } = {}) => ({
  hands: 'grip', view: 62, pace: [0.9, 0.6, 1.3, 0.4], cues: ['Rise as high as you can and pause', 'Lower until the calf is fully stretched'],
  at(k, p) {
    const heel = mix(-16, 38, p), lift = 1.7 * sin(heel);
    if (kind === 'sit') {
      const trunk = seated(k, { lean: 4, z: -0.3 }), kneeY = 6.6 + lift * 0.9;
      return { pose: { ...trunk, hands: both((s): HandPose => ({ at: [s * 1.3, kneeY + 1.6, 3.7], thumb: [-s, 0, 0], elbow: [s, -0.6, -0.3] })), feet: both((s): FootPose => ({ at: [s * 1.2, 0.9, 4.9], heel, out: 4, knee: [0, 1, 0.4] })) }, gear: [pad([0, 4.02, -0.4], [2.8, 0.55, 3]), box([0, 2, -0.4], [0.6, 3.6, 0.6]), box([0, 0.2, 2], [3.4, 0.4, 8]), block([0, 0, 5.5], [4.4, 0.9, 1.6]), pad([0, kneeY + 0.75, 3.7], [4.2, 0.8, 1.8]), rod([0, kneeY + 1.1, 3.8], [0, 5, 8], 0.2), rod([-2.4, 6.6 + lift * 0.4, 6], [2.4, 6.6 + lift * 0.4, 6], 0.16), ...[1, -1].map(s => rod([s * 1.7, 6.6 + lift * 0.4, 6], [s * 2.2, 6.6 + lift * 0.4, 6], 1.4, 'dark')), box([0, 2.6, 8], [0.6, 5.2, 0.6])] };
    }
    const donkey = kind === 'donkey', H = hipHeight(k), trunk: Trunk = donkey ? { hips: [0, 1.4 + H - 0.2 + lift, -1.5], lean: 84, nod: -14 } : upright(k, { drop: -1.32 - lift });
    const S = shoulderHeight(k), hands = donkey ? both((s): HandPose => ({ at: [s * 1.6, 7.6, 5.5], thumb: [-s, 0, 0], elbow: [s, -0.4, 0], reach: [0, -0.4, 1] })) : both((s): HandPose => ({ at: k.carried(trunk, 'chest', [s * 2.7, S + 0.4, 1.6]), thumb: AHEAD, elbow: [s * 0.6, -1, 0.3], reach: UP }));
    const padY = k.carried(trunk, 'chest', [0, S + 1.05, 0.1]);
    const gear: Part[] = [block([0, 0, 2.3], [5, 1.5, 2])];
    if (donkey) gear.push(pad([0, 7.0, 5.8], [5, 0.7, 1.8]), box([0, 3.4, 5.8], [0.6, 6.6, 0.6]), pad(k.carried(trunk, 'pelvis', [0, H + 0.7, -1.3]), [3, 0.7, 2]), box([0, 8, -6], [0.6, 16, 0.6]), rod(k.carried(trunk, 'pelvis', [0, H + 0.7, -1.6]), [0, 13, -6], 0.2));
    else gear.push(...[1, -1].flatMap(s => [pad([s * 1.75, padY[1], padY[2] + 0.1], [1.5, 0.8, 3]), rod([s * 1.75, padY[1] + 0.3, padY[2] + 1.4], [s * 1.2, padY[1] + 0.6, 4.6], 0.2)]), box([0, 11, 4.8], [2.6, 22, 0.8]), box([0, 0.15, 3.4], [5, 0.3, 5]), box([0, 5 + lift, 4.3], [1.8, 4.4, 0.5], 'dark'));
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 1.2, 1.5, 1.7], heel, out: 4, knee: AHEAD })) }, gear };
  },
});

export const tibialisRaise: Make<object> = () => ({
  hands: 'relaxed', view: 66, pace: [0.8, 0.5, 1, 0.3], cues: ['Lean on the wall with straight legs', 'Pull your toes up as high as you can'],
  at(k, p) {
    const lean = -9, trunk: Trunk = { hips: [0, hipHeight(k) - 0.25, -1.6], lean };
    return { pose: { ...trunk, hands: atSides(k, trunk), feet: both((s): FootPose => { const up = mix(0, 32, p); return { at: [s * 1.2, 1.75 * sin(up), 1.5 + 0.2 * p], heel: -up, out: 4, knee: AHEAD }; }) }, gear: [box([0, 9, -4.4], [9, 18, 0.4], 'steel')] };
  },
});

export const wallSit: Make<object> = () => ({
  hands: 'relaxed', view: 62, hold: true, cues: ['Thighs level, knees over your ankles', 'Press your back into the wall'],
  at(k) {
    const trunk: Trunk = { hips: [0, 5.4, -1.8], lean: -1 };
    return { pose: { ...trunk, hands: both((s): HandPose => ({ at: [s * 1.5, 6.7, 1.4], thumb: [-s, 0, 0.4], elbow: [s, -0.3, -0.4] })), feet: both((s): FootPose => ({ at: [s * 1.4, 0, 3.7], out: 6, knee: [s * 0.1, 1, 1] })) }, gear: [box([0, 9, -3.35], [9, 18, 0.4], 'steel')] };
  },
});

// ─── Glutes, hamstrings and back extensions ──────────────────────────────────

export const hipThrust: Make<{ tool?: 'barbell' | 'none'; onFloor?: boolean; frog?: boolean; tuck?: boolean }> = ({ tool = 'barbell', onFloor = false, frog = false, tuck = false } = {}) => ({
  hands: tool === 'barbell' ? 'grip' : 'flat', view: 66, pace: [1, 0.6, 1.3, 0.2], cues: [tuck ? 'Curl your tailbone up first, one vertebra at a time' : 'Tuck your chin and ribs down', 'Finish with hips level and glutes squeezed'],
  at(k, p) {
    const S = shoulderHeight(k), H = hipHeight(k), torso = S - H, pivotY = onFloor ? 1.05 : 4.9, low = onFloor ? 1.15 : 2.5, high = onFloor ? (frog ? 3.0 : 3.6) : 5.0, hipY = mix(low, high, p);
    const rise = Math.asin(clamp((hipY - pivotY) / torso, -0.95, 0.95)) * 180 / Math.PI, hipZ = torso * cos(rise), trunk: Trunk = { hips: [0, hipY, hipZ - 3], lean: -90 - rise, nod: onFloor ? mix(2, 16, p) : 22, round: tuck ? mix(16, 0, p) : 0 };
    const footZ = (onFloor ? 6.0 : 8.0);
    const feet = both((s): FootPose => frog ? { at: [s * 0.7, 0.6, 5.4], tip: -70, out: 60, knee: [s * 1.4, 0.8, 0.5] } : { at: [s * 1.5, 0, footZ], out: 10, knee: [s * 0.25, 1, 0.3] });
    const bar = add(trunk.hips, rotate(facing(trunk.lean!), [0, 0.7, 1.9]));
    const hands = both((s, side): HandPose => tool === 'barbell' ? { at: [s * 2.5, bar[1], bar[2]], thumb: [-s, 0, 0], elbow: [s, -0.5, -0.6] } : { at: [s * 2.9, 0.3, k.shoulder(trunk, side)[2] + 5.2], thumb: [-s, 0, 0], reach: AHEAD, elbow: [s, 0.2, 0] });
    const gear: Part[] = tool === 'barbell' ? [...barbell(bar), rod(add(bar, [-1.9, 0, 0]), add(bar, [1.9, 0, 0]), 0.42, 'pad')] : [];
    if (!onFloor) gear.push(pad([0, 3.75, -4.2], [9, 0.6, 2.9]), ...[1, -1].flatMap(s => [box([s * 3.6, 1.8, -4.2], [0.4, 3.4, 0.4]), box([s * 3.6, 0.14, -4.2], [0.5, 0.28, 3])]));
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

export const hipLift9090: Make<object> = () => ({
  hands: 'flat', view: 66, pace: [1.6, 1.4, 1.6, 0.4], cues: ['Heels press down into the wall edge', 'Exhale fully and lift the tailbone slightly'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, mix(1.1, 1.9, p), 0], lean: mix(-90, -98, p), round: mix(0, 14, p), nod: 8 };
    return { pose: { ...trunk, hands: both((s, side): HandPose => ({ at: [s * 3, 0.3, k.shoulder(trunk, side)[2] + 5], thumb: [-s, 0, 0], reach: AHEAD, elbow: [s, 0.2, 0] })), feet: both((s): FootPose => ({ at: [s * 1.1, 5.4, 4.5], knee: [0, 1, -0.2], follow: 0 })) }, gear: [box([0, 7, 6.1], [8, 14, 0.4], 'steel')] };
  },
});

export const backExtension: Make<{ level?: boolean; ghr?: boolean }> = ({ level = false, ghr = false } = {}) => ({
  hands: 'relaxed', view: 66, pace: [1.2, 0.4, 1.6, 0.2], cues: ['Rise until your body is one straight line', ghr ? 'Pull with your hamstrings' : 'Do not swing past straight'],
  at(k, p) {
    const T = k.thighLength + k.shinLength, tilt = level || ghr ? 0 : 42, pivot: Vec = [0, level || ghr ? 9.2 : 9.0, 0], legWay: Vec = [0, -sin(tilt), -cos(tilt)];
    const lean = ghr ? mix(88, 4, p) : mix(level ? 172 : 158, 90 - tilt, p);
    if (ghr) {
      const knee: Vec = [0, 8.4, 0], up: Vec = [0, cos(lean), sin(lean)], hips = add(knee, scale(up, k.thighLength)), trunk: Trunk = { hips, lean };
      return { pose: { ...trunk, hands: both((s): HandPose => ({ at: k.carried(trunk, 'chest', [-s * 1.0, shoulderHeight(k) - 1.8, 1.7]), thumb: local(k, trunk, [0, 1, 0]), elbow: local(k, trunk, [s, -1, 0.4]), reach: local(k, trunk, [-s, 0.1, 0]) })), feet: both((s): FootPose => ({ at: [s * 1.1, 8.5, -4.45], knee: [0, -1, 0.4], follow: 0 })) }, gear: [rod([-1.8, 7.0, 0.5], [1.8, 7.0, 0.5], 1.15, 'pad'), box([0, 3.2, 0.4], [0.7, 6.2, 0.7]), box([0, 8.3, -6.3], [3, 3.4, 0.3], 'dark'), rod([-1.6, 9.6, -4.4], [1.6, 9.6, -4.4], 0.4, 'pad'), box([0, 4, -6.3], [0.7, 8, 0.7]), box([0, 0.2, -3], [4, 0.4, 9])] };
    }
    const hips = add(pivot, [0, 1.0, 0]), trunk: Trunk = { hips, lean, nod: 0 }, ankle = add(hips, scale(legWay, T - 0.1));
    return { pose: { ...trunk, hands: both((s): HandPose => ({ at: k.carried(trunk, 'chest', [-s * 1.0, shoulderHeight(k) - 1.8, 1.7]), thumb: local(k, trunk, [0, 1, 0]), elbow: local(k, trunk, [s, -1, 0.4]), reach: local(k, trunk, [-s, 0.1, 0]) })), feet: both((s): FootPose => ({ at: add(ankle, [s * 0.9, 0, 0]), knee: rotate(turn([1, 0, 0], -tilt), DOWN), follow: 4 })) },
      gear: [pad(add(hips, add(scale(legWay, 1.4), scale(rotate(turn([1, 0, 0], -tilt), DOWN), 1.45))), [3, 0.8, 3], turn([1, 0, 0], -tilt)), rod(add(ankle, add([-1.7, 0, 0], scale(rotate(turn([1, 0, 0], -tilt), UP), 1.05))), add(ankle, add([1.7, 0, 0], scale(rotate(turn([1, 0, 0], -tilt), UP), 1.05))), 0.42, 'pad'), box([0, 3.75, level ? -1.4 : -2], [0.7, 7.5 - (level ? 0 : 1.2), 0.7]), box([0, Math.max(1, ankle[1] / 2), ankle[2] - 0.4], [0.6, ankle[1], 0.6]), box([0, 0.2, ankle[2] / 2], [4, 0.4, 10])] };
  },
});

export const kneeling: Make<{ reverse?: boolean }> = ({ reverse = false } = {}) => ({
  hands: 'relaxed', view: 66, pace: reverse ? [2, 0.3, 1.5, 0.3] : [2.6, 0.2, 1.2, 0.4], cues: ['Straight line from knees to shoulders', reverse ? 'Lean back only as far as you control' : 'Fight the fall with your hamstrings'],
  at(k, p) {
    const lean = reverse ? mix(0, -52, p) : mix(2, 72, p), knee: Vec = [0, 0.75, 0], hips = add(knee, scale([0, cos(lean), sin(lean)], k.thighLength)), trunk: Trunk = { hips, lean, nod: reverse ? 14 : -8 };
    const catching = clamp((p - 0.55) / 0.45, 0, 1), feet = both((s): FootPose => ({ at: [s * 1.1, 0.75, -4.45], knee: [0, reverse ? 0.3 : -0.1, 1], follow: -62 }));
    const hands = both((s, side): HandPose => reverse ? { at: k.carried(trunk, 'chest', [-s * 1.0, shoulderHeight(k) - 1.8, 1.7]), thumb: local(k, trunk, [0, 1, 0]), elbow: local(k, trunk, [s, -1, 0.4]), reach: local(k, trunk, [-s, 0.1, 0]) } : { at: mixVec(k.carried(trunk, 'chest', [s * 2.2, shoulderHeight(k) - 2, 3.2]), add(k.shoulder(trunk, side), [s * 0.5, -3.4, 2]), catching), thumb: [-s, 0.2, 0], elbow: [s, -0.6, -0.5] });
    return { pose: { ...trunk, hands, feet }, gear: [pad([0, 0.14, -1.5], [4.6, 0.28, 7]), ...(reverse ? [] : [rod([-2.2, 1.9, -4.5], [2.2, 1.9, -4.5], 0.42, 'pad'), ...[1, -1].map(s => box([s * 2.4, 1.1, -4.5], [0.4, 2.2, 0.6]))])] };
  },
});

export const sissySquat: Make<object> = () => ({
  hands: 'grip', view: 66, pace: [2, 0.2, 1.3, 0.3], cues: ['Knees travel forward, heels lift', 'Hips stay straight with your trunk'],
  at(k, p) {
    const L = k.shinLength, a = mix(3, 56, p), ankleY = mix(0.85, 2.35, p), ankle: Vec = [0, ankleY, mix(0.1, 0.7, p)], knee = add(ankle, [0, L * cos(a), L * sin(a)]), lean = mix(1, -48, p), hips = add(knee, scale([0, cos(lean), sin(lean)], k.thighLength)), trunk: Trunk = { hips, lean, nod: 10 * p };
    const hands: Record<Side, HandPose> = { R: { at: [-3.6, 11.5, 1.2], thumb: UP, elbow: [-0.6, -1, -0.4], reach: [-1, 0, 0.3] }, L: onHips(k, trunk, 'L') };
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 1.2, 0, 1.5], heel: mix(0, 58, p), out: 0, knee: AHEAD })) }, gear: [box([-3.6, 9, 1.2], [0.45, 18, 0.45]), box([-3.6, 0.15, 1.2], [2.4, 0.3, 2.4])] };
  },
});

export const gluteKickback: Make<object> = () => ({
  hands: 'grip', view: 66, pace: [1, 0.5, 1.4, 0.2], cues: ['Push the heel back, not up', 'Hips stay square; do not arch your back'],
  at(k, p) {
    const trunk: Trunk = { hips: [0.35, hipHeight(k) - 0.15, -0.4], lean: 26, nod: -8 }, a = mix(16, -36, p), hip = k.hip(trunk, 'L');
    const ankle = add(hip, scale([0.03, -cos(a), sin(a)], (k.thighLength + k.shinLength) * mix(0.95, 0.985, p))), cuff = add(ankle, [0, 0.3, 0]);
    const hands = both((s): HandPose => ({ at: [s * 1.7, 11.6, 5.4], thumb: [-s, 0, 0], elbow: [s, -0.8, -0.2] }));
    return { pose: { ...trunk, hands, feet: { L: { at: ankle, knee: AHEAD, follow: 6 }, R: { at: [-0.9, 0, 0.9], knee: AHEAD, out: 4 } } }, gear: [...column([0, 0, 8.4], [0, 1, 7.6], cuff, mix(0.4, 3, p)), rod(add(cuff, [0, -0.3, 0]), add(cuff, [0, 0.35, 0]), 0.62, 'dark'), rod([-2.6, 11.6, 5.4], [2.6, 11.6, 5.4], 0.16), ...[1, -1].map(s => rod([s * 2.4, 11.6, 5.4], [s * 1.15, 11.6, 8.4], 0.14))] };
  },
});

// ─── Core ────────────────────────────────────────────────────────────────────

export const crunch: Make<{ decline?: boolean; full?: boolean; twist?: boolean }> = ({ decline = false, full = false, twist = false } = {}) => ({
  hands: 'relaxed', view: 64, loop: twist ? 2.2 : undefined, pace: [1, 0.4, 1.4, 0.2], cues: twist ? ['Turn your shoulders, not only your arms', 'Lean back until your stomach works'] : ['Curl your ribs towards your hips', 'Do not pull on your neck'],
  at(k, p) {
    const tilt = decline ? 18 : 0, y = decline ? 5.2 : 1.05, S = shoulderHeight(k);
    const lean = twist ? -42 : full ? mix(-90 - tilt, -28, p) : -90 - tilt, turned = twist ? 34 * Math.sin(p * Math.PI * 2) : 0;
    const trunk: Trunk = { hips: [0, y, 0], lean, round: twist ? 16 : mix(0, full ? 30 : 42, p), nod: twist ? 4 : mix(4, 20, p), twist: turned };
    const hands = twist ? both((s): HandPose => ({ at: k.carried(trunk, 'chest', [s * 0.4, S - 3.0, 3.6]), thumb: UP, elbow: [s, -1, 0] })) : both((s): HandPose => ({ at: k.carried(trunk, 'head', [s * 1.25, S + 2.6, 0.2]), thumb: local(k, trunk, [0, -0.6, 0.2]), elbow: local(k, trunk, [s, 0.2, 0.7]), reach: local(k, trunk, [-s * 0.6, 0.6, -0.5]) }));
    const feet = decline ? both((s): FootPose => ({ at: [s * 1, 4.6, 5.8], knee: [0, 1, 0.3], follow: 0 })) : twist ? both((s): FootPose => ({ at: [s * 0.8, 2.6, 6.8], knee: [0, 1, 0], follow: 8 })) : both((s): FootPose => ({ at: [s * 1.3, 0, 5.6], knee: [0, 1, 0.2] }));
    const gear: Part[] = [];
    if (decline) gear.push(pad([0, y - 1.3 - 4 * sin(tilt), -4 * cos(tilt)], [2.7, 0.55, 9.6], turn([1, 0, 0], -tilt)), rod([-1.8, 5.8, 5.6], [1.8, 5.8, 5.6], 0.42, 'pad'), box([0, 2.5, 5.4], [0.5, 5, 0.5]), box([0, 1, -7], [2.4, 2, 0.4]));
    if (twist) { const c = middle(hands); gear.push(rod(add(c, [0, 0, -0.2]), add(c, [0, 0, 0.2]), 1.1, 'dark')); }
    return { pose: { ...trunk, hands, feet }, gear };
  },
});

export const cableCrunch: Make<object> = () => ({
  hands: 'grip', view: 64, pace: [1.1, 0.5, 1.5, 0.2], cues: ['Curl your ribs to your hips', 'Hips stay still; do not pull with your arms'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, 5.1, -1.2], lean: mix(12, 40, p), round: mix(6, 62, p), nod: mix(6, 20, p) }, S = shoulderHeight(k);
    const hands = both((s): HandPose => ({ at: k.carried(trunk, 'head', [s * 1.25, S + 1.5, 2.0]), thumb: local(k, trunk, [0, 0.3, -1]), reach: local(k, trunk, [0, 1, 0.2]), elbow: local(k, trunk, [s * 0.4, -1, 0.5]) })), hub = add(middle(hands), [0, 1.8, 0.7]);
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 1.1, 0.7, -5.2], knee: [0, -0.2, 1], follow: -62 })) }, gear: [...column([0, 0, 8], [0, 19.4, 7.2], hub, mix(0.4, 2.8, p)), rod(hands.L.at, hub, 0.13, 'dark'), rod(hands.R.at, hub, 0.13, 'dark'), pad([0, 0.12, -2.6], [4.4, 0.24, 7])] };
  },
});

export const legRaise: Make<{ hang?: boolean; knees?: boolean; toBar?: boolean; flag?: boolean }> = ({ hang = false, knees = false, toBar = false, flag = false } = {}) => ({
  hands: hang || flag ? 'grip' : 'flat', view: 64, pace: [toBar ? 1.7 : 1.2, 0.3, 1.8, 0.2], cues: [hang ? 'No swinging: start from a still hang' : flag ? 'Body stays rigid from shoulders to feet' : 'Lower back stays on the floor', knees ? 'Roll your hips up at the top' : 'Lower your legs slowly'],
  at(k, p) {
    const S = shoulderHeight(k), H = hipHeight(k), leg = k.thighLength + k.shinLength - 0.12;
    if (hang) {
      const barY = 21.4, lean = mix(0, toBar ? -58 : -20, p), a = mix(-2, toBar ? 168 : knees ? 112 : 96, p), shoulderAt: Vec = [0, barY - k.armLength * 0.97 + 0.1, toBar ? mix(0.2, -2.4, p) : 0.2];
      const hips = add(shoulderAt, rotate(facing(lean), [0, H - S, 0])), trunk: Trunk = { hips, lean, round: mix(0, toBar ? 34 : 22, p) };
      const from = k.shoulder(trunk, 'L'); trunk.hips = add(hips, [0, shoulderAt[1] - from[1], shoulderAt[2] - from[2]]);
      const thigh: Vec = [0, -cos(a), sin(a)], h = trunk.hips, shin: Vec = knees ? [0, -1, mix(-0.05, 0.05, p)] : thigh, end = add(add(h, scale(thigh, k.thighLength * (knees ? 1 : 0.995))), scale(unit(shin), k.shinLength * 0.97));
      return { pose: { ...trunk, shrug: 6, hands: both((s): HandPose => ({ at: [s * 2.4, barY, 0.4], thumb: [-s, 0, 0], elbow: [s, 0, 0.4] })), feet: both((s): FootPose => ({ at: add(end, [s * 0.8, 0, 0]), knee: rotate(turn([1, 0, 0], -a), [0, 0, 1]), follow: -14 })) }, gear: pullUpBar([0, barY, 0.4]) };
    }
    const y = flag ? 5.5 : 1.05, a = flag ? mix(62, 6, p) : mix(4, 86, p);
    if (flag) {
      const neck: Vec = [0, 5.4, -6.6], way: Vec = [0, sin(a), cos(a)], hips = add(neck, scale(way, S - H + 0.2)), trunk: Trunk = { hips, lean: -90 - a, nod: a * 0.55 };
      return { pose: { ...trunk, hands: both((s): HandPose => ({ at: [s * 1.35, 5.0, -10.4], thumb: [0, 1, 0], elbow: [s, 0.6, 0.2] })), feet: both((s): FootPose => ({ at: add(add(hips, scale(way, leg)), [s * 0.6, 0, 0]), knee: rotate(turn([1, 0, 0], -a), UP), follow: -25 })) }, gear: [...bench([0, 4.4, 0], 0, { seat: 1, back: 10.6 })] };
    }
    const hips: Vec = [0, y, 0], trunk: Trunk = { hips, lean: -90, nod: 6 };
    return { pose: { ...trunk, hands: both((s, side): HandPose => ({ at: [s * 2.5, 0.3, k.shoulder(trunk, side)[2] + 5.4], thumb: [-s, 0, 0], reach: AHEAD, elbow: [s, 0.2, 0] })), feet: both((s): FootPose => ({ at: add(add(hips, scale([0, sin(a), cos(a)], leg)), [s * 0.7, 0, 0]), knee: rotate(turn([1, 0, 0], -a), UP), follow: -18 })) }, gear: [] };
  },
});

export const sidePlank: Make<object> = () => ({
  hands: 'relaxed', view: 18, hold: true, cues: ['Elbow under your shoulder', 'Lift your hips into a straight line'],
  at(k) {
    // Lying on the left side: the head is towards +x.
    const trunk: Trunk = { hips: [0, 3.42, 0], roll: 73 }, up = rotate(facing(0, 0, 73), UP), foot = scale(up, -(hipHeight(k) - 0.9)), shoulder = k.shoulder(trunk, 'L');
    return { pose: { ...trunk, hands: { L: { at: [shoulder[0], 0.45, shoulder[2] + 3.3], thumb: UP, reach: AHEAD, elbow: [0, -1, -0.8] }, R: { ...onHips(k, trunk, 'R'), elbow: [0.2, 1, -0.3] } }, feet: { L: { at: add(trunk.hips, add(foot, [0.1, -0.75, 0])), knee: AHEAD, follow: 0 }, R: { at: add(trunk.hips, add(foot, [0.35, 0.65, 0.1])), knee: AHEAD, follow: 0 } } }, gear: [] };
  },
});

export const deadBug: Make<object> = () => ({
  hands: 'relaxed', view: 60, loop: 4.4, cues: ['Lower back stays pressed to the floor', 'Move the opposite arm and leg slowly'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, 1.05, 0], lean: -90, nod: 6 }, wave = Math.sin(p * Math.PI * 2);
    const hands = both((s, side): HandPose => { const q = Math.max(0, wave * -s), a = mix(2, 78, q), from = k.shoulder(trunk, side), r = k.armLength * 0.96; return { at: [from[0] - s * 0.2, from[1] + r * cos(a), from[2] - r * sin(a)], thumb: [-s * 0.5, 0, -1 + q * 0.6], elbow: [s, 0, 0.2] }; });
    const feet = both((s): FootPose => { const q = Math.max(0, wave * s); return { at: mixVec([s * 1.1, 5.3, 4.3], [s * 1.1, 1.7, 8.5], q), knee: [0, 1, -0.1], follow: 0 }; });
    return { pose: { ...trunk, hands, feet }, gear: [] };
  },
});

export const abWheel: Make<object> = () => ({
  hands: 'grip', view: 66, pace: [1.8, 0.3, 1.5, 0.3], cues: ['Keep your ribs tucked, back slightly round', 'Roll out only as far as your back stays flat'],
  at(k, p) {
    const lean = mix(52, 80, p), hips: Vec = [0, mix(5.0, 2.75, p), mix(0.3, 3.45, p)], trunk: Trunk = { hips, lean, round: mix(26, 6, p), nod: 4 }, from = k.shoulder(trunk, 'L'), r = k.armLength * 0.97, z = from[2] + Math.sqrt(Math.max(0.1, r * r - (from[1] - 0.95) ** 2));
    const hands = both((s): HandPose => ({ at: [s * 0.95, 0.95, z], thumb: [-s, 0, 0], elbow: [s, 0.3, 0] }));
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 1.0, 0.75, -4.4], knee: [0, -1, 1], follow: -62 })), protract: 8 }, gear: [rod([-0.3, 0.95, z], [0.3, 0.95, z], 0.95, 'dark'), rod([-1.6, 0.95, z], [1.6, 0.95, z], 0.14), pad([0, 0.12, -1.6], [4, 0.24, 7])] };
  },
});

export const woodchop: Make<{ press?: boolean }> = ({ press = false } = {}) => ({
  hands: 'grip', view: press ? 35 : 20, pace: [1.1, 0.4, 1.4, 0.2], cues: press ? ['Resist the turn: chest stays square', 'Press straight out from your chest'] : ['Turn from your trunk, arms stay long', 'Let the back foot pivot'],
  at(k, p) {
    const S = shoulderHeight(k), trunk = upright(k, press ? { drop: 0.6 } : { twist: mix(34, -36, p), yaw: mix(12, -14, p), drop: mix(0.3, 1.0, p), lean: mix(2, 12, p) });
    const at: Vec = press ? [0, S - 1.6, mix(2.0, 5.6, p)] : (() => { const a = mix(62, -52, p); return [mix(4.6, 4.1, p) * sin(a), mix(S + 2.2, 9.4, p), mix(4.6, 4.1, p) * cos(a) - 0.1] as Vec; })();
    const hands = both((s): HandPose => ({ at: add(at, press ? [s * 0.25, s * 0.2, 0] : [0, s * 0.35, 0]), thumb: press ? UP : mixVec([0, 1, -0.3], [0, 0.7, 0.7], p), reach: press ? undefined : sub(at, [0, S - 0.6, 0]), elbow: [s, -0.5, -0.4] }));
    const y = press ? S - 1.6 : 18.6;
    return { pose: { ...trunk, hands, feet: both((s): FootPose => ({ at: [s * 2.1, 0, 1.3], out: s > 0 && !press ? mix(20, -14, p) : 12, heel: s > 0 && !press ? 22 * p : 0, knee: [s * 0.3, 0, 1] })) }, gear: [...column([11, 0, 1.2], [10.2, y, 1.2], at, mix(0.5, press ? 1.4 : 3.6, p)), handle(at, UP, 0.8)] };
  },
});

export const carry: Make<object> = () => ({
  hands: 'grip', view: 40, loop: 1.25, cues: ['Stand tall, shoulders back and down', 'Short quick steps, no leaning'],
  at(k, p) {
    const wave = p * Math.PI * 2, trunk = upright(k, { drop: 0.45 - Math.abs(Math.sin(wave)) * 0.18, lean: 3 });
    const hands = both((s, side): HandPose => ({ at: hanging(k, trunk, side, { out: 0.95, ahead: 0.2 + Math.sin(wave) * s * 0.15 }), thumb: AHEAD, elbow: [s * 0.3, 0, -1] }));
    const feet = both((s): FootPose => { const phase = wave + (s > 0 ? 0 : Math.PI), swing = Math.max(0, Math.cos(phase)); return { at: [s * 1.0, swing * 0.9, 1.3 + Math.sin(phase) * 2.1], heel: Math.max(0, -Math.sin(phase) * 30), out: 4, knee: AHEAD }; });
    return { pose: { ...trunk, hands, feet }, gear: pairOf(hands, 1.45) };
  },
});

export const hipFlexorStretch: Make<object> = () => ({
  hands: 'relaxed', view: 62, pace: [1.6, 2.4, 1.4, 0.4], cues: ['Tuck your pelvis before you shift forward', 'Feel the stretch at the front of the back hip'],
  at(k, p) {
    const trunk: Trunk = { hips: [0, mix(4.95, 4.45, p), mix(-0.2, 1.1, p)], lean: mix(2, -5, p) };
    return { pose: { ...trunk, hands: both((s, side): HandPose => ({ ...onHips(k, trunk, side), elbow: [s, 0, -0.5] })), feet: { L: { at: [1.1, 0, 4.9], knee: [0.1, 0.3, 1], out: 2 }, R: { at: [-1.1, 0.7, -4.6], knee: [0, -1, 0.6], follow: -62 } } }, gear: [pad([-1.1, 0.12, -1.6], [2.4, 0.24, 7])] };
  },
});
