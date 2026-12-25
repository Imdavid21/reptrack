import { Row, RowList } from '@/components/dataroom/Rows';
import { exercisePath } from '@/lib/dataroom/lifts';
import type { NextLift } from '@/lib/dataroom/nextWorkout';

/** What to lift next time, lift by lift, with the reason in a few words. */
export function NextWorkoutList({ lifts }: { lifts: NextLift[] }) {
  return (
    <>
      <RowList name="next workout" items={lifts} keyOf={lift => lift.name}>
        {({ name, goal, sets, reason }) => <Row to={goal ? exercisePath(name) : undefined} title={name} detail={reason} value={goal ?? sets} valueDetail={goal && sets} />}
      </RowList>
      {lifts.some(({ goal }) => goal) && <p className="type-caption mt-3 text-pretty">The weight goes up once a set reaches the top of its rep range. A workout starts with last time's weights filled in, so change them to these.</p>}
    </>
  );
}
