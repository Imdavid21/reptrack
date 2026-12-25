/** From where to look at a movement, so that the muscles it works can be seen. */
import type { BodyRegion } from '../avatar/bodyMesh';
import type { Movement } from './families';
import { dot, rotate, unit, type Vec } from './math';
import { isDrawn, type WorkedMuscles } from './muscles';
import type { Bone, Limb } from './rig';
import type { Skeleton } from './skeleton';

type Facing = [part: Bone, way: Vec];
const ALIKE = (part: Limb, out: number, up: number, ahead: number): Facing[] =>
  [[`${part}.L`, unit([out, up, ahead])], [`${part}.R`, unit([-out, up, ahead])]];
const CENTRE = (part: Bone, up: number, ahead: number): Facing[] => [[part, unit([0, up, ahead])]];
/** Which way each muscle faces on the standing figure, and the part of the body that carries it. */
const FACES: Record<BodyRegion, Facing[]> = {
  'Upper Chest': CENTRE('chest', 0.4, 1), 'Mid Chest': CENTRE('chest', 0, 1), 'Lower Chest': CENTRE('chest', -0.2, 1),
  Lats: [['chest', unit([0.6, 0, -1])], ['chest', unit([-0.6, 0, -1])]], Traps: CENTRE('chest', 0.3, -1), 'Lower Back': CENTRE('lumbar', 0, -1),
  'Front Delts': ALIKE('shoulder', 0.4, 0.2, 1), 'Side Delts': ALIKE('shoulder', 1, 0.3, 0), 'Rear Delts': ALIKE('shoulder', 0.4, 0.2, -1),
  Biceps: ALIKE('upperArm', 0.2, 0, 1), Triceps: ALIKE('upperArm', 0.3, 0, -1), Forearms: ALIKE('forearm', 1, 0, 0.3),
  Quads: ALIKE('thigh', 0.4, 0, 1), Hamstrings: ALIKE('thigh', 0.2, 0, -1), Glutes: CENTRE('pelvis', 0, -1), Calves: ALIKE('shin', 0.2, 0, -1), Core: CENTRE('lumbar', 0, 1),
};
const PHASES = [0, 0.5, 1];
const RADIANS = Math.PI / 180;
/** The view written for the movement shows its form best, so another one has to be clearly better. */
const HOME_ADVANTAGE = 0.22;

export interface View { view: number; above: number }

export function bestView(body: Skeleton, movement: Movement, worked: WorkedMuscles | null): View {
  const home: View = { view: movement.view, above: movement.above ?? 11 }, main = worked?.main.filter(isDrawn) ?? [];
  if (!main.length) return home;
  const placed = PHASES.map(phase => body.place(movement.at(body, phase).pose));
  const seen = ({ view, above }: View) => {
    const eye: Vec = [Math.sin(view * RADIANS) * Math.cos(above * RADIANS), Math.sin(above * RADIANS), Math.cos(view * RADIANS) * Math.cos(above * RADIANS)];
    const each = main.map(muscle => placed.reduce((sum, parts) =>
      sum + Math.max(0, ...FACES[muscle].map(([part, way]) => dot(rotate(parts[part].turn, way), eye))), 0) / placed.length);
    return each.reduce((sum, value) => sum + value, 0) / each.length;
  };
  // The same angle from the back, and either from higher up.
  const back = 180 - home.view, others: View[] = [{ view: home.view, above: 32 }, { view: back, above: home.above }, { view: back, above: 32 }];
  let best = home, most = seen(home) + HOME_ADVANTAGE;
  for (const other of others) if (seen(other) > most) { best = other; most = seen(other); }
  return best;
}
