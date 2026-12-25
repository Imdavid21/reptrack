import { useMemo } from 'react';
import { BarList } from '@/components/dataroom/Bars';
import { Comparisons, Links } from '@/components/dataroom/Comparisons';
import { DataroomPage, type DataroomView } from '@/components/dataroom/DataroomPage';
import { Disclosure } from '@/components/dataroom/Disclosure';
import { Columns, Section } from '@/components/dataroom/Section';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatDay, formatNumber, joinNames, plural } from '@/lib/dataroom/format';
import type { Goals } from '@/lib/dataroom/goals';
import { BELIEVABLE, comparableDays, findPatterns, fullDayFrom, MATTERS, type Need, type Pattern, type Verdict } from '@/lib/dataroom/patterns';

const USUAL = ' 0% is your usual for the same lift.';
const showsLifts = (patterns: Pattern[]) => patterns.some(({ outcome }) => outcome === 'lifts');

function PatternSections({ timeline, goals }: DataroomView) {
  const patterns = useMemo(() => findPatterns(timeline, goals), [timeline, goals]);
  const by = (verdict: Verdict) => patterns.filter(pattern => pattern.verdict === verdict);
  const clear = by('clear'), same = by('same'), open = by('open'), waiting = [...open, ...by('thin')];
  return (
    <Columns>
      <div className="space-y-10">
        <Section title="What goes together" note={`${patterns.length} comparisons in everything logged since ${formatDay(timeline.days[0])}. Things that go together need not cause each other.`}>
          <div className="surface-card">{clear.length ? <Links patterns={clear} /> : <NothingClear same={same.length} waiting={waiting.length} />}</div>
        </Section>
        {same.length > 0 && (
          <Section title="What makes no difference" note={`Any difference is smaller than ${joinNames([...new Set(same.map(({ outcome }) => MATTERS[outcome].text))])}.${showsLifts(same) ? USUAL : ''}`}>
            <div className="surface-card"><Comparisons patterns={same} /></div>
          </Section>
        )}
      </div>
      <div className="space-y-10">
        {waiting.length > 0 && (
          <Section title="What is not clear yet" note={`Too few days to tell a real difference from chance.${showsLifts(open) && !showsLifts(same) ? USUAL : ''}`}>
            <Disclosure title={plural(waiting.length, 'comparison')}><div className="border-t border-border"><Comparisons patterns={waiting} /></div></Disclosure>
          </Section>
        )}
        <Gaps timeline={timeline} goals={goals} waiting={waiting} />
        <Method goals={goals} />
      </div>
    </Columns>
  );
}

function NothingClear({ same, waiting }: { same: number; waiting: number }) {
  const parts = [same > 0 && `${same} ${same === 1 ? 'shows' : 'show'} no difference`, waiting > 0 && `${same ? '' : 'All '}${waiting} ${waiting === 1 ? 'needs' : 'need'} more days`].filter(Boolean);
  return (
    <div className="p-4">
      <h3 className="text-base font-semibold">{same ? 'Nothing clear so far' : 'Too early to tell'}</h3>
      <p className="type-supporting mt-0.5">{parts.join(' and ')}.</p>
    </div>
  );
}

const ADVICE: Record<Need, { missing: string; how: string }> = {
  nights: { missing: 'Nights', how: 'Add each one on Today in the morning.' },
  food: { missing: 'Full days of food', how: 'Log every meal of a day.' },
  weighIns: { missing: 'Weigh-ins', how: 'Two in every week are enough.' },
};
/** Before this many days it is time that is missing, and above this share nothing is. */
const SETTLED_DAYS = 28, COMPLETE = 0.9;

function Gaps({ timeline, goals, waiting }: { timeline: BodyTimeline; goals: Goals; waiting: Pattern[] }) {
  const logged = useMemo(() => comparableDays(timeline, goals), [timeline, goals]);
  const waitingFor = (need: Need) => waiting.filter(pattern => pattern.needs.includes(need)).length;
  const gap = logged.find(({ need, count, of }) => count / of < COMPLETE && waitingFor(need));
  if (!gap || timeline.days.length < SETTLED_DAYS) return null;
  const held = waitingFor(gap.need), { missing, how } = ADVICE[gap.need];
  return (
    <Section title="What would answer more" note={`${missing} are missing most, and ${plural(held, 'comparison')} ${held === 1 ? 'waits' : 'wait'} for them. ${how}`}>
      <div className="surface-card p-4">
        <BarList label="Logged well enough to be compared" bars={logged.map(({ label, count, of }) => ({ label, value: count / of, target: 1, text: `${count} of ${of}` }))} />
      </div>
    </Section>
  );
}

function Method({ goals }: { goals: Goals }) {
  return (
    <Disclosure title="How this is worked out">
      <div className="type-supporting space-y-3 px-4 pb-4">
        <p>A lift is compared with the same lift just before and just after, up to three sessions each way, so getting stronger over the year is not mistaken for a good day. The newest sessions count once the lift has been trained twice more.</p>
        <p>A link is called clear when it is larger than chance explains. The bar is set for all comparisons together: fewer than one in twenty such pages would show a link that is not there.</p>
        <p>Left out are days with less than {formatNumber(fullDayFrom(goals))} kcal logged, lifts more than {BELIEVABLE * 100}% off their usual, and weeks without two weigh-ins at both ends.</p>
      </div>
    </Disclosure>
  );
}

export default function DataroomExplore() {
  return <DataroomPage title="Patterns" range={false} empty="Log workouts, food and sleep for a few weeks to see what goes together.">{view => <PatternSections {...view} />}</DataroomPage>;
}
