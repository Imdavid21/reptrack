/** What has to stay in view: the whole figure through the whole movement, and the equipment close to it. */
import type { Part } from './equipment';
import { add, clamp, rotate, scale, sub, type Vec } from './math';
import type { Movement } from './families';
import { SIDES, type Skeleton } from './skeleton';

const PHASES = [0, 0.25, 0.5, 0.75, 1];
const BODY = 1.0;
const AROUND = 2.2;

/** Whether a rod passes a hand, or belongs to a bar that does. */
function near(part: Extract<Part, { kind: 'rod' }>, hand: Vec) {
  const middle = scale(add(part.a, part.b), 0.5), far = sub(middle, hand);
  return Math.hypot(far[1], far[2]) < 0.5 && Math.abs(far[0]) < 9 && Math.abs(part.a[1] - part.b[1]) < 3;
}

export function outlineOf(body: Skeleton, movement: Movement): Vec[] {
  const low: Vec = [Infinity, 0, Infinity], high: Vec = [-Infinity, -Infinity, -Infinity];
  const joints: Vec[] = [], still: Vec[] = [], carried: Vec[] = [];
  for (const phase of movement.hold ? [0] : PHASES) {
    const { pose, gear } = movement.at(body, phase), placed = body.place(pose);
    for (const { at } of Object.values(placed)) joints.push(at);
    joints.push(add(placed.head.at, rotate(placed.head.turn, [0, 1.8, 0])));
    for (const part of gear) {
      if (part.tone === 'cord') continue;
      // Weights and bars are close to a hand; everything else may run out of the picture.
      if (part.kind === 'rod') {
        const held = SIDES.some(side => near(part, pose.hands[side].at));
        for (const end of [part.a, part.b]) (held ? carried : still).push(end, [end[0], end[1] + part.radius, end[2]], [end[0], end[1] - part.radius, end[2]]);
      } else for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) still.push(add(part.at, rotate(part.turn, [part.size[0] * x, part.size[1] * y, part.size[2] * z])));
    }
  }
  for (const joint of joints) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], joint[k]); high[k] = Math.max(high[k], joint[k]); }
  const points: Vec[] = joints.flatMap(joint => [[BODY, 0, 0], [0, BODY, 0], [0, 0, BODY]].flatMap(way => [add(joint, way as Vec), add(joint, scale(way as Vec, -1))]));
  const within = (list: Vec[], around: number, over: number) => list.map((point): Vec => [clamp(point[0], low[0] - around, high[0] + around), clamp(point[1], 0, high[1] + over), clamp(point[2], low[2] - around, high[2] + around)]);
  points.forEach(point => { point[1] = Math.max(0, point[1]); });
  return [...points, ...within(still, AROUND, 1.2), ...within(carried, 5, 4)];
}
