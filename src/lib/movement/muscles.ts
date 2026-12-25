/**
 * The muscles an exercise works, for the figure that shows it.
 *
 * This is wider than what counts as a set for a muscle (`exerciseClassification.ts`): a bench press trains the triceps
 * without being a triceps set, so nothing here may reach the volume numbers.
 */
import { BODY_REGIONS, type BodyRegion } from '../avatar/bodyMesh';

/** The figure has no separate area for the last two, so they are only named. */
export type Muscle = BodyRegion | 'Adductors' | 'Shins';
export interface WorkedMuscles { main: Muscle[]; assisting: Muscle[] }

type Rule = [RegExp, Muscle[], Muscle[]?];
/** The first rule that fits an exercise counts, so the special cases stand before the general ones. */
const RULES: Rule[] = [
  // Core
  [/ab wheel/, ['Core'], ['Lats', 'Triceps']],
  [/dead bug|pallof|crunch|russian twist|woodchop|sit-?up/, ['Core']],
  [/dragon flag/, ['Core'], ['Lats']],
  [/mountain climber/, ['Core'], ['Front Delts', 'Quads']],
  [/side plank/, ['Core'], ['Side Delts', 'Glutes']],
  [/plank/, ['Core'], ['Front Delts', 'Glutes']],
  [/toes to bar|hanging/, ['Core'], ['Forearms', 'Quads']],
  [/^(lying )?leg raise/, ['Core'], ['Quads']],
  // Lower legs and hips
  [/calf/, ['Calves']],
  [/tibialis/, ['Shins']],
  [/adduction/, ['Adductors']],
  [/abduction/, ['Glutes']],
  [/hip flexor/, ['Quads'], ['Glutes']],
  [/90\/90/, ['Hamstrings'], ['Core']],
  [/cable kickback|glute kickback/, ['Glutes'], ['Hamstrings']],
  [/kickback$/, ['Triceps']],
  [/hip thrust|glute bridge|pelvic curl|frog pump/, ['Glutes'], ['Hamstrings', 'Core']],
  [/pull through/, ['Glutes', 'Hamstrings'], ['Lower Back']],
  [/reverse nordic|leg extension/, ['Quads']],
  [/nordic|leg curl/, ['Hamstrings'], ['Calves']],
  [/glute ham/, ['Hamstrings'], ['Glutes', 'Lower Back', 'Calves']],
  [/extension 90|back extension|hyperextension/, ['Lower Back'], ['Glutes', 'Hamstrings']],
  [/romanian|stiff leg|good morning/, ['Hamstrings', 'Glutes'], ['Lower Back']],
  [/sumo deadlift/, ['Glutes', 'Quads', 'Lower Back'], ['Hamstrings', 'Adductors', 'Traps', 'Forearms']],
  [/rack pull/, ['Lower Back', 'Traps'], ['Glutes', 'Hamstrings', 'Lats', 'Forearms']],
  [/deadlift/, ['Lower Back', 'Glutes', 'Hamstrings'], ['Quads', 'Traps', 'Lats', 'Forearms']],
  [/sissy|wall sit/, ['Quads']],
  [/leg press|hack squat|pendulum|belt squat/, ['Quads'], ['Glutes', 'Adductors']],
  [/goblet|bodyweight|air squat|cyclist/, ['Quads'], ['Glutes', 'Adductors']],
  [/zercher/, ['Quads'], ['Glutes', 'Core', 'Biceps', 'Lower Back']],
  [/lunge|split squat|step up/, ['Quads', 'Glutes'], ['Hamstrings', 'Adductors']],
  [/squat/, ['Quads'], ['Glutes', 'Adductors', 'Lower Back']],
  // Arms and grip
  [/farmer/, ['Forearms', 'Traps'], ['Core']],
  [/dead hang/, ['Forearms'], ['Lats']],
  [/wrist/, ['Forearms']],
  [/zottman/, ['Biceps', 'Forearms']],
  [/reverse curl/, ['Forearms'], ['Biceps']],
  [/hammer/, ['Biceps', 'Forearms']],
  [/curl/, ['Biceps'], ['Forearms']],
  [/close grip bench|jm press|california/, ['Triceps'], ['Mid Chest', 'Front Delts']],
  [/bench tricep dip|tricep dip/, ['Triceps'], ['Lower Chest', 'Front Delts']],
  [/tate|skull|pushdown|extension/, ['Triceps']],
  // Shoulders and upper back
  [/rear delt fly (\+ )?lat/, ['Rear Delts', 'Side Delts'], ['Traps']],
  [/face pull/, ['Rear Delts'], ['Traps', 'Biceps']],
  [/rear.delt|reverse fly|reverse pec/, ['Rear Delts'], ['Traps']],
  [/lu raise|y-raise/, ['Side Delts'], ['Traps', 'Front Delts']],
  [/front raise/, ['Front Delts'], ['Side Delts']],
  [/lateral raise/, ['Side Delts'], ['Traps']],
  [/upright row/, ['Traps', 'Side Delts'], ['Biceps']],
  [/shrug/, ['Traps'], ['Forearms']],
  [/overhead press|shoulder press|arnold|z press|behind the neck/, ['Front Delts', 'Side Delts'], ['Triceps', 'Traps']],
  [/landmine press/, ['Front Delts'], ['Upper Chest', 'Triceps']],
  // Back
  [/pullover|straight arm/, ['Lats'], ['Triceps']],
  [/pull-up|chin-up|pulldown/, ['Lats'], ['Biceps', 'Traps', 'Rear Delts', 'Forearms']],
  [/chest.supported|seal row|machine row|row machine/, ['Lats', 'Traps'], ['Rear Delts', 'Biceps']],
  [/row\b/, ['Lats', 'Traps'], ['Rear Delts', 'Biceps', 'Lower Back']],
  // Chest
  [/dip/, ['Lower Chest', 'Mid Chest'], ['Triceps', 'Front Delts']],
  [/high-to-low/, ['Lower Chest'], ['Mid Chest', 'Front Delts']],
  [/low-to-high|incline .*fly/, ['Upper Chest'], ['Mid Chest', 'Front Delts']],
  [/fly|crossover|pec deck/, ['Mid Chest'], ['Upper Chest', 'Front Delts']],
  [/incline push/, ['Lower Chest', 'Mid Chest'], ['Triceps', 'Front Delts']],
  [/decline push/, ['Upper Chest'], ['Front Delts', 'Triceps', 'Core']],
  [/push-up/, ['Mid Chest'], ['Triceps', 'Front Delts', 'Core']],
  [/decline/, ['Lower Chest'], ['Mid Chest', 'Triceps']],
  [/incline/, ['Upper Chest'], ['Front Delts', 'Triceps']],
  [/press/, ['Mid Chest'], ['Triceps', 'Front Delts']],
];

/** Null for an exercise that fits no rule. */
export function workedMuscles(exercise: string): WorkedMuscles | null {
  const name = exercise.toLowerCase().trim(), found = RULES.find(([pattern]) => pattern.test(name));
  return found ? { main: found[1], assisting: found[2] ?? [] } : null;
}

export const isDrawn = (muscle: Muscle): muscle is BodyRegion => (BODY_REGIONS as readonly string[]).includes(muscle);

/** How strongly each muscle is coloured, in `BODY_REGIONS` order. */
export const muscleFill = (worked: WorkedMuscles | null): number[] =>
  BODY_REGIONS.map(region => (worked?.main.includes(region) ? 1 : worked?.assisting.includes(region) ? 0.4 : 0));
