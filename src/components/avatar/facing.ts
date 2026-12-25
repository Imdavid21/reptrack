import type { BodyRegion } from '@/lib/avatar/bodyMesh';

export const FRONT = -0.4, SIDE = -1.15, BACK = Math.PI - 0.4;

/** Which way the figure turns to show a muscle. */
export const FACING: Record<BodyRegion, number> = {
  'Upper Chest': FRONT, 'Mid Chest': FRONT, 'Lower Chest': FRONT, 'Front Delts': FRONT, Biceps: FRONT, Forearms: FRONT, Core: FRONT, Quads: FRONT,
  'Side Delts': SIDE,
  Lats: BACK, Traps: BACK, 'Lower Back': BACK, 'Rear Delts': BACK, Triceps: BACK, Glutes: BACK, Hamstrings: BACK, Calves: BACK,
};
