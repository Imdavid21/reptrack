/** Which plates go on a bar. */
import { formatNumber, joinNames } from '@/lib/dataroom/format';

export const STANDARD_BAR = 20;
export const STANDARD_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
/** Limits of what can be stored for a gym. */
export const HEAVIEST_BAR = 100;
const HEAVIEST_PLATE = 100;

export interface BarLoad {
  /** Bar included, in kg. */
  total: number;
  /** Plates on each side, the heaviest first. */
  plates: number[];
}

/** Weights are added up in whole hundredths of a kilogram, so 1.25 kg plates leave no rounding error. */
const UNIT = 100;

/**
 * The heaviest load that is not above `total` and the lightest that is not below it, each with as few plates as possible.
 * They are the same when `total` can be loaded exactly. Every size of plate can be used as often as needed.
 */
export function nearestLoads(total: number, bar: number, sizes: number[]): { below: BarLoad; above: BarLoad } {
  const pairs = [...new Set(sizes)].filter(size => size > 0).sort((a, b) => b - a).map(size => ({ size, weight: Math.round(size * 2 * UNIT) }));
  const wanted = pairs.length ? Math.max(0, Math.round((total - bar) * UNIT)) : 0;
  // One more pair of the lightest plates always gets past the wanted weight.
  const last = wanted + (pairs.at(-1)?.weight ?? 0);

  /** For every weight, how many pairs it takes at least and which of them goes on last. */
  const fewest = new Float64Array(last + 1).fill(Infinity), finalPair: (typeof pairs)[number][] = [];
  fewest[0] = 0;
  for (let weight = 1; weight <= last; weight++) {
    for (const pair of pairs) {
      if (pair.weight > weight || fewest[weight - pair.weight] + 1 >= fewest[weight]) continue;
      fewest[weight] = fewest[weight - pair.weight] + 1;
      finalPair[weight] = pair;
    }
  }

  const loadOf = (weight: number): BarLoad => {
    const plates: number[] = [];
    for (let left = weight; left > 0; left -= finalPair[left].weight) plates.push(finalPair[left].size);
    return { total: bar + weight / UNIT, plates: plates.sort((a, b) => b - a) };
  };
  let below = wanted, above = wanted;
  while (fewest[below] === Infinity) below--;
  while (fewest[above] === Infinity) above++;
  return { below: loadOf(below), above: loadOf(above) };
}

/** "25 + 15 kg", "3 × 25 + 10 kg" */
export function formatPlates(plates: number[]): string {
  const sizes = [...new Set(plates)].map(size => {
    const count = plates.filter(plate => plate === size).length;
    return `${count > 1 ? `${count} × ` : ''}${formatNumber(size, 2)}`;
  });
  return sizes.length ? `${sizes.join(' + ')} kg` : 'No plates';
}

interface Equipment { barWeightKg: number; platesKg: number[] }
const STANDARD: Equipment = { barWeightKg: STANDARD_BAR, platesKg: STANDARD_PLATES };

/** "20 kg bar and plates of 25, 20 and 10 kg" */
export const describeGym = ({ barWeightKg, platesKg }: Equipment = STANDARD) =>
  `${formatNumber(barWeightKg, 2)}\u00a0kg bar and plates of ${joinNames(platesKg.map(size => formatNumber(size, 2)))}\u00a0kg`;

/** The gym that loads are worked out for: the one chosen for it, or else the first. */
export const gymInUse = <T extends { isDefault: boolean }>(gyms: T[]): T | undefined => gyms.find(gym => gym.isDefault) ?? gyms[0];

/** Plate weights typed as a list, heaviest first, and the parts that are not a weight. */
export function readPlates(text: string): { plates: number[]; wrong: string[] } {
  const parts = text.split(/[\s,;/+]+/).filter(part => part && !/^kg$/i.test(part)).map(part => ({ part, kg: Number(part.replace(/kg$/i, '')) }));
  const fits = ({ kg }: { kg: number }) => kg > 0 && kg <= HEAVIEST_PLATE;
  return {
    plates: [...new Set(parts.filter(fits).map(({ kg }) => kg))].sort((a, b) => b - a),
    wrong: parts.filter(part => !fits(part)).map(({ part }) => part),
  };
}

/** Lifts done with a straight bar. Curl bars, Smith machines and plate machines weigh something else when they are empty. */
export function usesStraightBar(exercise: string): boolean {
  if (/dumbbell|\bdb\b|\bez\b|smith|machine|cable|hack|landmine|trap bar/i.test(exercise)) return false;
  return /barbell|deadlift|overhead press|(back|front) squat|bench press|hip thrust|pendlay|good morning/i.test(exercise);
}
