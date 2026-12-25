import type { ReactNode } from 'react';
import { dayLabel, dayLine, entriesOf, entryLine, type DayLog, type Edit, type Entry, type Line } from '@/lib/dataroom/history';
import { cn } from '@/lib/utils';
import { OpenRow, Row } from './Rows';

/** Facts side by side with a line between them. Where they wrap, no such line is left at the edge, and a number stays with the words around it. */
function Facts({ facts }: { facts: string[] }) {
  return (
    <span className="block overflow-hidden lg:hidden">
      <span className="-ml-1.5 flex flex-wrap">
        {facts.map((fact, i) => <span key={i} className="relative px-1.5 before:absolute before:inset-y-px before:-left-[0.5px] before:w-px before:bg-current">{fact.replace(/(\d) | (?=\d)/g, '$1\u00A0')}</span>)}
      </span>
    </span>
  );
}

/** Facts stand below the lead on a phone. A desktop has the room for columns beside it: two facts and then the value, or as many facts as there are. */
function withFacts(lead: ReactNode, facts: Line['facts'], value?: string) {
  const columns = value ? [facts[0], facts[1]] : facts;
  const known = facts.filter(Boolean);
  return {
    title: (
      <span className="flex gap-3 whitespace-normal">
        {lead}
        {columns.map((fact, i) => <span key={i} className="hidden w-28 shrink-0 font-normal text-muted-foreground last:w-auto last:flex-1 lg:block">{fact}</span>)}
        {value && <span className="hidden font-medium lg:block">{value}</span>}
      </span>
    ),
    detail: known.length > 0 && <Facts facts={known} />,
  };
}

const dated = (date: string, name?: string) => (
  <>
    <span className="w-[5.5rem] shrink-0 whitespace-nowrap lg:w-24">{dayLabel(date)}</span>
    <span className="min-w-0 flex-1 font-medium lg:w-64 lg:flex-none">{name}</span>
  </>
);

interface HistoryDayProps {
  log: DayLog;
  open: boolean;
  onToggle: () => void;
  onEdit: (edit: Edit) => void;
}

/** A day in one or two lines, which opens to show everything recorded on it. */
export function HistoryDay({ log, open, onToggle, onEdit }: HistoryDayProps) {
  const { date, weightKg, sleepHours, gap } = log;
  const { name, facts } = dayLine(log);
  const missing = [weightKg === null && 'weight', sleepHours === null && 'sleep'].filter(Boolean) as ('weight' | 'sleep')[];
  return (
    <>
      <OpenRow open={open} onToggle={onToggle} {...(open ? { title: dayLabel(date) } : withFacts(dated(date, name), facts))}>
        <ul className="divide-y divide-border pl-4">
          {entriesOf(log).map(entry => <li key={entry.id}><DayEntry entry={entry} onEdit={onEdit} /></li>)}
          {missing.length > 0 && (
            <li className="flex gap-6 px-4">
              {missing.map(what => <button key={what} type="button" onClick={() => onEdit({ what, date, value: null })} className="min-h-11 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">Add {what}</button>)}
            </li>
          )}
        </ul>
      </OpenRow>
      {gap > 0 && <p className="type-caption border-t border-border px-4 py-2.5">No entries for {gap} days</p>}
    </>
  );
}

const leadsTo = ({ to, edit }: Entry, onEdit: (edit: Edit) => void) => ({ to, onClick: edit && (() => onEdit(edit)) });

/** One record of an open day. On a desktop its facts line up with those of the closed days. */
function DayEntry({ entry, onEdit }: { entry: Entry; onEdit: (edit: Edit) => void }) {
  const { name, facts, value, to, edit } = entry;
  return (
    <Row
      {...withFacts(<span className="lg:w-[21.75rem] lg:shrink-0">{name}</span>, facts, value)}
      // Without an arrow behind it, the value keeps its place below the others.
      value={value && <span className={cn('lg:hidden', !to && !edit && 'mr-7')}>{value}</span>}
      {...leadsTo(entry, onEdit)}
    />
  );
}

/** One record in a list of its own kind. */
export function HistoryEntry({ entry, onEdit }: { entry: Entry; onEdit: (edit: Edit) => void }) {
  const { name, facts } = entryLine(entry);
  return <Row {...withFacts(dated(entry.date, name), facts)} {...leadsTo(entry, onEdit)} />;
}
