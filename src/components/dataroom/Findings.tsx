import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { rememberRange } from '@/contexts/DataroomRangeContext';
import { useCalorieYear } from '@/hooks/useCalorieHistory';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { findings } from '@/lib/dataroom/findings';
import type { Goals } from '@/lib/dataroom/goals';
import { Section } from './Section';

const SHOWN = 4;

/** The few things worth knowing today, each leading to the page that shows more. */
export function Findings({ timeline, goals }: { timeline: BodyTimeline; goals: Goals }) {
  const { data: energy = null, isPending, fetchStatus } = useCalorieYear();
  const items = useMemo(() => findings(timeline, goals, energy).slice(0, SHOWN), [timeline, goals, energy]);
  // The list waits for what was burned, so that it does not change while it is read.
  if (isPending && fetchStatus !== 'paused') return <Section title="What stands out"><div role="status" aria-label="Loading what stands out" className="h-96 animate-pulse rounded-2xl bg-muted/70 lg:h-44" /></Section>;
  if (!items.length) return null;
  return (
    <Section title="What stands out">
      <ul className="surface-card grid gap-px overflow-hidden bg-border lg:grid-cols-2">
        {items.map(({ title, detail, to, range }) => (
          <li key={title} className="flex bg-card lg:last:odd:col-span-2">
            <Link to={to} onClick={() => rememberRange(range)} className="flex flex-1 items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-snug">{title}</span>
                <span className="type-supporting mt-0.5 block text-pretty tabular-nums">{detail}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
