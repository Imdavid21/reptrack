import { useMemo, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { Chips } from '@/components/dataroom/Chips';
import { DataroomPage } from '@/components/dataroom/DataroomPage';
import { NothingLogged } from '@/components/dataroom/DataroomStates';
import { Row, RowList } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import { Input } from '@/components/ui/input';
import { useKeptState } from '@/hooks/useReturn';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { joinNames, plural } from '@/lib/dataroom/format';
import { exercisePath, formatSet } from '@/lib/dataroom/lifts';
import { spanBefore, type Span } from '@/lib/dataroom/ranges';
import { allRecords, dayLabel, describeBefore, matchesSearch, raisedIn, startedIn, trainedIn, unbroken, type LiftRecord } from '@/lib/dataroom/records';

const EMPTY = 'Log a workout and your best set of every exercise appears here.';

function RecordSections({ timeline }: { timeline: BodyTimeline }) {
  const records = useMemo(() => allRecords(timeline), [timeline]);
  if (!records.length) return <NothingLogged>{EMPTY}</NothingLogged>;
  return (
    <Columns>
      <NewRecords timeline={timeline} records={records} />
      <AllRecords days={timeline.days} records={records} />
    </Columns>
  );
}

const MONTH = 30;

function NewRecords({ timeline, records }: { timeline: BodyTimeline; records: LiftRecord[] }) {
  const { days } = timeline;
  const last = days.length - 1;
  const month = { from: Math.max(0, last - MONTH + 1), to: last }, monthBefore = spanBefore(month);
  const raised = raisedIn(records, month);
  const started = startedIn(timeline, month);
  const share = (span: Span) => unbroken(`${raisedIn(records, span).length} of ${trainedIn(timeline, span)}`);
  const firsts = started.length > 4 ? `${started.length} exercises were done for the first time.` : started.length > 0 && `Done for the first time: ${joinNames(started)}.`;
  return (
    <Section title={`New in the last ${MONTH} days`} note={raised.length ? `You beat your best in ${share(month)} exercises.${monthBefore ? ` In the ${unbroken(`${MONTH} days`)} before it was ${share(monthBefore)}.` : ''}` : describeLast(days, records)}>
      {raised.length > 0 && (
        <RowList name="new" items={raised} keyOf={({ record }) => record.exercise}>
          {({ record, set, before }) => <RecordRow record={record} value={formatSet(record.kind, set)} date={dayLabel(days, set.day)} detail={describeBefore(record.kind, days, before)} />}
        </RowList>
      )}
      {firsts && <p className="type-caption mt-3 text-pretty">{firsts}</p>}
    </Section>
  );
}

function describeLast(days: string[], records: LiftRecord[]): string {
  const latest = raisedIn(records, { from: 0, to: days.length - 1 })[0];
  if (!latest) return 'None yet. A set counts here once it beats your best from an earlier day.';
  return `None. The last one was ${formatSet(latest.record.kind, latest.set)} in ${latest.record.exercise} on ${dayLabel(days, latest.set.day)}.`;
}

const RecordRow = ({ record, value, date, detail }: { record: LiftRecord; value: string; date: string; detail: string }) => (
  <Row to={exercisePath(record.exercise)} title={<span className="whitespace-normal">{record.exercise}</span>} detail={detail} value={value} valueDetail={date} />
);

const BODY_PARTS = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core', 'Other'];
const ALL = 'All';

function AllRecords({ days, records }: { days: string[]; records: LiftRecord[] }) {
  const [part, setPart] = useKeptState('body part', ALL);
  const [search, setSearch] = useKeptState('search', '');
  const wanted = search.trim();
  const found = records.filter(record => (part === ALL || record.bodyPart === part) && matchesSearch(record, wanted));
  const parts = [ALL, ...BODY_PARTS.filter(name => records.some(record => record.bodyPart === name))];
  const reset = () => { setPart(ALL); setSearch(''); };
  return (
    <Section title="All records" className="min-w-0" note="The heaviest set of each exercise. Where no weight is used, the most reps or the longest hold.">
      <div className="space-y-3">
        <SearchField value={search} onChange={setSearch} />
        <Chips label="Body part" options={parts.map(value => ({ value, label: value }))} isOn={value => value === part} onToggle={value => setPart(value === part ? ALL : value)} />
        <p role="status" className="sr-only">{plural(found.length, 'record')}</p>
        {found.length ? (
          <RowList key={`${part} ${wanted}`} name={`all ${part} ${wanted}`} items={found} keyOf={record => record.exercise}>
            {record => {
              const { set } = record.steps[record.steps.length - 1];
              return <RecordRow record={record} value={formatSet(record.kind, set)} date={dayLabel(days, set.day)} detail={plural(record.sessions, 'session')} />;
            }}
          </RowList>
        ) : (
          <div className="surface-card p-5">
            <p className="text-sm font-semibold">No {part === ALL ? '' : `${part.toLowerCase()} `}exercise matches “{wanted}”.</p>
            <button type="button" onClick={reset} className="btn-brutalist mt-4">Show all records</button>
          </div>
        )}
      </div>
    </Section>
  );
}

function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => { onChange(''); input.current?.focus(); };
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input ref={input} type="search" enterKeyHint="search" autoComplete="off" aria-label="Search exercises" placeholder="Search exercises" value={value} onChange={event => onChange(event.target.value)} className="pl-9 pr-11 [&::-webkit-search-cancel-button]:hidden" />
      {value && <button type="button" aria-label="Clear the search" onClick={clear} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:text-foreground"><X className="h-4 w-4" aria-hidden /></button>}
    </div>
  );
}

export default function DataroomRecords() {
  return <DataroomPage title="Records" range={false} empty={EMPTY}>{({ timeline }) => <RecordSections timeline={timeline} />}</DataroomPage>;
}
