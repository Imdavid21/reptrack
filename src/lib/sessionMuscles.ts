/** Which muscles a workout trained, and with what. */
import { BODY_REGIONS, type BodyRegion } from './avatar/bodyMesh';
import { getMuscleSubRegions } from './exerciseClassification';
import { isDrawn, workedMuscles } from './movement/muscles';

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

/** Muscles the exercises work without counting a set for them, in body order. */
export function assistingMuscles(lifts: { name: string; sets: unknown[] }[], trained: TrainedMuscle[]): BodyRegion[] {
  const worked = new Set(lifts.filter(lift => lift.sets.length).flatMap(lift => {
    const muscles = workedMuscles(lift.name);
    return muscles ? [...muscles.main, ...muscles.assisting].filter(isDrawn) : [];
  }));
  return BODY_REGIONS.filter(region => worked.has(region) && !trained.some(muscle => muscle.region === region));
}

/** Colour strength per muscle in `BODY_REGIONS` order: 1 for the one with the most sets, faint for those that only assisted. */
export function sessionFill(trained: TrainedMuscle[], assisting: BodyRegion[]): number[] {
  const most = Math.max(0, ...trained.map(muscle => muscle.sets));
  return BODY_REGIONS.map(region => {
    const sets = trained.find(muscle => muscle.region === region)?.sets ?? 0;
    return sets ? 0.4 + 0.6 * sets / most : assisting.includes(region) ? 0.2 : 0;
  });
}
