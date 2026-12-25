/**
 * Bends the skeleton. A pose says where the hips, hands and feet are and which way elbows and knees point; the joints in
 * between are worked out from the length of the bones, so hands stay on a bar and feet stay on the floor.
 *
 * Lengths are in mesh units of about 10 cm. x points to the figure's left, y up, z ahead, and the floor is at 0.
 */
import { add, between, blend, clamp, cross, dot, facing, frame, inverse, length, multiply, rotate, scale, sub, turn, twistAbout, unit, type Quat, type Vec } from './math';
import type { Bone, Rig, Side } from './rig';

export interface HandPose {
  /** The middle of the closed hand, or of the palm when it is flat. */
  at: Vec;
  /** Where the thumb side points: along the bar for a barbell, up for a hammer grip. */
  thumb: Vec;
  /** Which way the elbow points away from the line between shoulder and hand. */
  elbow: Vec;
  /** Direction from wrist to knuckles. Without it the hand continues the forearm. */
  reach?: Vec;
}

export interface FootPose {
  /** The ball of the foot on the ground. With `follow` it is the ankle. */
  at: Vec;
  /** Which way the knee points. */
  knee: Vec;
  /** Toes out. */
  out?: number;
  /** Heel up. */
  heel?: number;
  /** Foot roll, for example a foot lying on its side. */
  tip?: number;
  /** The foot hangs from the shin, with the toes pulled up by this many degrees. */
  follow?: number;
}

export interface Pose {
  /** Middle between the hip joints. */
  hips: Vec;
  /** Forward lean of the pelvis. -90 lies on the back. */
  lean?: number;
  yaw?: number;
  /** Tips the whole body onto its left side. */
  roll?: number;
  /** Rounds the back; negative arches it. */
  round?: number;
  /** Turns the chest to the figure's left. */
  twist?: number;
  /** Bends the chest to the figure's right. */
  side?: number;
  /** Nods the head. */
  nod?: number;
  look?: number;
  shrug?: number;
  /** Shoulder blades forward, or back when negative. */
  protract?: number;
  hands: Record<Side, HandPose>;
  feet: Record<Side, FootPose>;
}

export interface Placed { turn: Quat; at: Vec }
export type Placement = Record<Bone, Placed>;
export type Trunk = Pick<Pose, 'hips' | 'lean' | 'yaw' | 'roll' | 'round' | 'twist' | 'side' | 'nod' | 'look'>;

export const SIDES: Side[] = ['L', 'R'];
export const sign = (side: Side) => (side === 'L' ? 1 : -1);
const bone = (name: string, side: Side) => `${name}.${side}` as Bone;

export class Skeleton {
  /** From wrist to the middle of a closed left hand, and where its thumb and knuckles point at rest. */
  private readonly palm: Record<Side, { offset: Vec; thumb: Vec; reach: Vec }>;
  private readonly rest: Record<Bone, Vec>;

  constructor(readonly rig: Rig) {
    this.rest = rig.joints;
    const wrist = rig.joints['hand.L'], [index, middle, ring, little] = rig.knuckles;
    const knuckles = scale(add(middle, ring), 0.5), reach = unit(sub(knuckles, wrist)), thumb = unit(sub(index, little));
    // The palm faces the thigh at rest, and a bar lies in the bend of the fingers just below it.
    const inward = unit(cross(thumb, reach)), facesIn = scale(inward, inward[0] < 0 ? 1 : -1);
    const offset = add(sub(knuckles, wrist), scale(facesIn, 0.36));
    const flip = (v: Vec): Vec => [-v[0], v[1], v[2]];
    this.palm = { L: { offset, thumb, reach }, R: { offset: flip(offset), thumb: flip(thumb), reach: flip(reach) } };
  }

  /** Pelvis, spine and head. Everything held by the trunk can be placed from this before the arms are known. */
  trunk(pose: Trunk): Pick<Placement, 'pelvis' | 'lumbar' | 'thorax' | 'chest' | 'neck' | 'head'> {
    const { hips, lean = 0, yaw = 0, roll = 0, round = 0, twist = 0, side = 0, nod = 0, look = 0 } = pose;
    const { rest } = this, middle: Vec = [0, rest['hip.L'][1], rest['hip.L'][2]];
    const pelvis: Placed = { turn: facing(lean, yaw, roll), at: hips };
    pelvis.at = add(hips, rotate(pelvis.turn, sub(rest.pelvis, middle)));
    const on = (parent: Placed, parentBone: Bone, child: Bone, extra: Quat): Placed => ({
      at: add(parent.at, rotate(parent.turn, sub(rest[child], rest[parentBone]))), turn: multiply(parent.turn, extra),
    });
    const bend = (share: number, twistShare: number) => facing(round * share, twist * twistShare, side * share);
    const lumbar = on(pelvis, 'pelvis', 'lumbar', bend(0.4, 0.2)), thorax = on(lumbar, 'lumbar', 'thorax', bend(0.3, 0.3)), chest = on(thorax, 'thorax', 'chest', bend(0.3, 0.5));
    const neck = on(chest, 'chest', 'neck', facing(nod * 0.5, look * 0.5)), head = on(neck, 'neck', 'head', facing(nod * 0.5, look * 0.5));
    return { pelvis, lumbar, thorax, chest, neck, head };
  }

  /** Where a point of the resting body ends up when the trunk moves, for example the place of a bar on the back. */
  carried(trunk: Trunk, on: 'pelvis' | 'chest' | 'head', point: Vec): Vec {
    const placed = this.trunk(trunk)[on];
    return add(placed.at, rotate(placed.turn, sub(point, this.rest[on])));
  }

  shoulder(trunk: Trunk, side: Side): Vec { return this.carried(trunk, 'chest', this.rest[bone('upperArm', side)]); }
  hip(trunk: Trunk, side: Side): Vec { return this.carried(trunk, 'pelvis', this.rest[bone('thigh', side)]); }

  /** Two bones between a fixed joint and a target. */
  private limb(root: Vec, target: Vec, pole: Vec, bones: [Bone, Bone, Bone], restPole: Vec): { upper: Quat; lower: Quat; joint: Vec; end: Vec } {
    const [a, b, c] = bones.map(name => this.rest[name]);
    const first = length(sub(b, a)), second = length(sub(c, b));
    const way = sub(target, root), distance = clamp(length(way), Math.abs(first - second) + 0.05, (first + second) * 0.9995), along = unit(way);
    const out = frame(along, pole)[1];
    const cosine = clamp((first * first + distance * distance - second * second) / (2 * first * distance), -1, 1);
    const joint = add(root, add(scale(along, first * cosine), scale(out, first * Math.sqrt(1 - cosine * cosine))));
    const end = add(root, scale(along, distance));
    const hinge = cross(along, out), restHinge = cross(unit(sub(c, a)), restPole);
    return {
      joint, end,
      upper: between(frame(sub(b, a), restHinge), frame(sub(joint, root), hinge)),
      lower: between(frame(sub(c, b), restHinge), frame(sub(end, joint), hinge)),
    };
  }

  place(pose: Pose): Placement {
    const out = this.trunk(pose) as Placement;
    for (const side of SIDES) this.placeArm(out, pose, side);
    for (const side of SIDES) this.placeLeg(out, pose, side);
    return out;
  }

  private placeArm(out: Placement, pose: Pose, side: Side) {
    const { rest } = this, s = sign(side), { chest } = out, hand = pose.hands[side], palm = this.palm[side];
    const clavicleAt = add(chest.at, rotate(chest.turn, sub(rest[bone('clavicle', side)], rest.chest)));
    const [upperArm, forearm, wrist] = [bone('upperArm', side), bone('forearm', side), bone('hand', side)];
    const restArm = sub(rest[wrist], rest[upperArm]), toElbow = sub(rest[forearm], rest[upperArm]);
    const restPole = sub(toElbow, scale(restArm, dot(toElbow, restArm) / dot(restArm, restArm)));

    let clavicle = chest.turn, wristTurn: Quat | null = null;
    let shoulder: Vec = chest.at, arm = null as ReturnType<Skeleton['limb']> | null;
    // The shoulder girdle follows the arm and the wrist follows the forearm, so both settle over a few rounds.
    for (let round = 0; round < 5; round++) {
      shoulder = add(clavicleAt, rotate(clavicle, sub(rest[upperArm], rest[bone('clavicle', side)])));
      const target = wristTurn ? sub(hand.at, rotate(wristTurn, palm.offset)) : sub(hand.at, scale(unit(sub(hand.at, shoulder)), length(palm.offset)));
      arm = this.limb(shoulder, target, hand.elbow, [upperArm, forearm, wrist], restPole);
      const reach = hand.reach ?? sub(arm.end, arm.joint);
      wristTurn = between(frame(palm.thumb, palm.reach), frame(hand.thumb, reach));
      // A thumb that points along the forearm says nothing about the hand, so the hand then follows the forearm.
      const along = hand.reach ? 0 : Math.abs(dot(unit(reach), unit(hand.thumb)));
      if (along > 0.9) wristTurn = blend(wristTurn, arm.lower, clamp((along - 0.9) / 0.09, 0, 1));

      const way = rotate(inverse(chest.turn), unit(sub(arm.joint, shoulder)));
      const raised = Math.acos(clamp(-way[1], -1, 1)) * 180 / Math.PI;
      const lift = clamp((raised - 40) * 0.24, 0, 32) + (pose.shrug ?? 0), ahead = clamp(way[2], -0.8, 1) * 14 + (pose.protract ?? 0);
      clavicle = multiply(chest.turn, multiply(turn([0, 1, 0], -s * ahead), turn([0, 0, 1], s * lift)));
    }
    const { upper, lower, joint, end } = arm!, handTurn = wristTurn!;
    const forearmAxis = unit(sub(rest[wrist], rest[forearm]));
    const turned = twistAbout(multiply(inverse(lower), handTurn), forearmAxis);
    const lowerEnd = multiply(lower, blend([0, 0, 0, 1], turned, 0.6));
    out[bone('clavicle', side)] = { turn: clavicle, at: clavicleAt };
    out[bone('shoulder', side)] = { turn: blend(clavicle, upper, 0.4), at: add(shoulder, rotate(blend(clavicle, upper, 0.4), sub(rest[bone('shoulder', side)], rest[upperArm]))) };
    out[upperArm] = { turn: upper, at: shoulder };
    out[forearm] = { turn: lower, at: joint };
    out[bone('forearmEnd', side)] = { turn: lowerEnd, at: add(joint, rotate(lower, sub(rest[bone('forearmEnd', side)], rest[forearm]))) };
    out[wrist] = { turn: handTurn, at: end };
  }

  private placeLeg(out: Placement, pose: Pose, side: Side) {
    const { rest } = this, s = sign(side), { pelvis } = out, foot = pose.feet[side];
    const [thigh, shin, ankle, toes] = [bone('thigh', side), bone('shin', side), bone('foot', side), bone('toes', side)];
    const hip = add(pelvis.at, rotate(pelvis.turn, sub(rest[thigh], rest.pelvis)));
    let footTurn = multiply(turn([0, 1, 0], (pose.yaw ?? 0) + s * (foot.out ?? 8)), multiply(turn([0, 0, 1], s * (foot.tip ?? 0)), turn([1, 0, 0], foot.heel ?? 0)));
    const ball: Vec = [rest[toes][0], 0, rest[toes][2]];
    const target = foot.follow === undefined ? add(foot.at, rotate(footTurn, sub(rest[ankle], ball))) : foot.at;
    const leg = this.limb(hip, target, foot.knee, [thigh, shin, ankle], [0, 0, 1]);
    if (foot.follow !== undefined) footTurn = multiply(leg.lower, turn([1, 0, 0], -foot.follow));
    // With the heel up the toes stay flat on the ground.
    const toesTurn = foot.follow === undefined && (foot.heel ?? 0) > 0 && (foot.heel ?? 0) < 100 ? multiply(footTurn, turn([1, 0, 0], -Math.min(60, foot.heel ?? 0))) : footTurn;
    const toHip = blend(pelvis.turn, leg.upper, 0.35);
    out[bone('hip', side)] = { turn: toHip, at: hip };
    out[thigh] = { turn: leg.upper, at: hip };
    out[shin] = { turn: leg.lower, at: leg.joint };
    out[ankle] = { turn: footTurn, at: leg.end };
    out[toes] = { turn: toesTurn, at: add(leg.end, rotate(footTurn, sub(rest[toes], rest[ankle]))) };
  }

  /** Where the middle of the hand really is, which differs from the pose when it is out of reach. */
  handAt(placed: Placement, side: Side): Vec {
    const wrist = placed[bone('hand', side)];
    return add(wrist.at, rotate(wrist.turn, this.palm[side].offset));
  }

  /** Length from the shoulder joint to the middle of the hand with a straight arm. */
  get armLength() { return length(sub(this.rest['forearm.L'], this.rest['upperArm.L'])) + length(sub(this.rest['hand.L'], this.rest['forearm.L'])) + length(this.palm.L.offset); }
  /** The ankle joint as seen from the ball of the foot, standing. */
  get ankleOverBall(): Vec { const { 'foot.L': ankle, 'toes.L': toes } = this.rest; return [ankle[0] - toes[0], ankle[1], ankle[2] - toes[2]]; }
  get thighLength() { return length(sub(this.rest['shin.L'], this.rest['thigh.L'])); }
  get shinLength() { return length(sub(this.rest['foot.L'], this.rest['shin.L'])); }
}
