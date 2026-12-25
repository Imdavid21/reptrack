/** Which muscles a workout trained, and with what. */
import { BODY_REGIONS, type BodyRegion } from './avatar/bodyMesh';
import { getMuscleSubRegions } from './exerciseClassification';

export interface TrainedMuscle {
  region: BodyRegion;
  /** Each set counts once, split between the muscles the exercise mainly trains. */
  sets: number;
  /** The exercises behind it, the one that gave the most first. */
  exercises: string[];
}

const isRegion = (name: string): name is BodyRegion => (BODY_REGIONS as readonly string[]).includes(name);

/** The muscle with the most sets first. Exercises that are not known to train any muscle are left out. */
export function trainedMuscles(lifts: { name: string; sets: unknown[] }[]): TrainedMuscle[] {
  const found = new Map<BodyRegion, { name: string; sets: number }[]>();
  for (const { name, sets } of lifts) {
    if (!sets.length) continue;
    for (const { region, fraction } of getMuscleSubRegions(name)) {
      if (isRegion(region) && fraction > 0) found.set(region, [...found.get(region) ?? [], { name, sets: sets.length * fraction }]);
    }
  }
  return [...found].map(([region, parts]) => ({
    region,
    sets: parts.reduce((sum, part) => sum + part.sets, 0),
    exercises: parts.sort((a, b) => b.sets - a.sets).map(part => part.name),
  })).sort((a, b) => b.sets - a.sets);
}

/** Line weight per muscle in `BODY_REGIONS` order, 1 for the one with the most sets. */
export function sessionInk(muscles: TrainedMuscle[]): number[] {
  const most = Math.max(0, ...muscles.map(muscle => muscle.sets));
  return BODY_REGIONS.map(region => (most ? (muscles.find(muscle => muscle.region === region)?.sets ?? 0) / most : 0));
}
