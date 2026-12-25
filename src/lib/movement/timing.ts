import { ease, type Movement } from './families';

const PACE: [number, number, number, number] = [1.3, 0.25, 1.5, 0.35];

export function cycleSeconds({ loop, pace = PACE }: Movement) {
  return loop ?? pace[0] + pace[1] + pace[2] + pace[3];
}

/** How far the movement is, from 0 at its start to 1 at its end, some seconds after it began. */
export function progressAt(movement: Movement, seconds: number): number {
  if (movement.hold) return 0;
  const total = cycleSeconds(movement), time = ((seconds % total) + total) % total;
  if (movement.loop) return time / total;
  const [out, pause, back] = movement.pace ?? PACE;
  if (time < out) return ease(time / out);
  if (time < out + pause) return 1;
  return 1 - ease((time - out - pause) / back);
}
