/** The body at any date of a timeline. Dates are solved on demand and blended in between, so scrubbing stays smooth. */
import { fitBody, GIRTHS, NO_OFFSETS, type BodyModel, type Girth, type Girths, type ShapeParams, type TapeOffsets } from './bodyShape';
import type { BodyTimeline, MeasuredCheckin } from './timeline';

const KEYFRAME_DAYS = 7;

export interface ShapeTrack {
  shapeAt(day: number): ShapeParams;
  /** Tape readings of the model at a date, in cm. */
  girthsAt(day: number): Girths;
  goal: ShapeParams | null;
}

export function createShapeTrack(model: BodyModel, timeline: BodyTimeline): ShapeTrack {
  const { heightCm, weight, bodyFat, checkins } = timeline;
  const last = timeline.days.length - 1;

  const checkinFits = new Map<MeasuredCheckin, ShapeParams>();
  const fitCheckin = (checkin: MeasuredCheckin) => {
    let fit = checkinFits.get(checkin);
    if (!fit) {
      fit = fitBody(model, { heightCm, weightKg: weight[checkin.day], bodyFatPercent: bodyFat[checkin.day], girths: checkin.girths });
      checkinFits.set(checkin, fit);
    }
    return fit;
  };

  // How far each girth sits from the standard build, carried between the check-ins that measured it.
  const offsetAt = (girth: Girth, day: number): number => {
    const measured = checkins.filter(checkin => checkin.girths[girth] != null);
    const after = measured.find(checkin => checkin.day >= day);
    const before = [...measured].reverse().find(checkin => checkin.day <= day);
    if (!before && !after) return 0;
    const from = fitCheckin((before ?? after) as MeasuredCheckin)[girth];
    if (!before || !after || before === after) return from;
    return from + (fitCheckin(after)[girth] - from) * (day - before.day) / (after.day - before.day);
  };
  const offsetsAt = (day: number): TapeOffsets => checkins.length
    ? Object.fromEntries(GIRTHS.map(girth => [girth, offsetAt(girth, day)])) as unknown as TapeOffsets
    : NO_OFFSETS;

  const solved = new Map<number, ShapeParams>();
  const solve = (day: number) => {
    let shape = solved.get(day);
    if (!shape) {
      shape = fitBody(model, { heightCm, weightKg: weight[day], bodyFatPercent: bodyFat[day], offsets: offsetsAt(day) });
      solved.set(day, shape);
    }
    return shape;
  };
  const keyframes = [...new Set([...Array.from({ length: Math.ceil(last / KEYFRAME_DAYS) }, (_, i) => i * KEYFRAME_DAYS), ...checkins.map(checkin => checkin.day), last])].sort((a, b) => a - b);

  const shapeAt = (day: number): ShapeParams => {
    const at = Math.max(0, Math.min(last, day));
    const next = keyframes.findIndex(key => key >= at);
    const to = keyframes[next], from = keyframes[Math.max(0, next - 1)];
    if (to === at || from === to) return solve(to);
    return blendShapes(solve(from), solve(to), (at - from) / (to - from));
  };

  return {
    shapeAt,
    girthsAt: day => model.measure(shapeAt(day), heightCm),
    goal: timeline.goal && fitBody(model, { heightCm, ...timeline.goal, offsets: offsetsAt(last) }),
  };
}

export function blendShapes(from: ShapeParams, to: ShapeParams, share: number): ShapeParams {
  const out = { ...from };
  for (const key of Object.keys(out) as (keyof ShapeParams)[]) out[key] += (to[key] - from[key]) * share;
  return out;
}
