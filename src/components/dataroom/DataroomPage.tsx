import { useMemo, type ReactNode } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { DATAROOM_RANGE_NAMES, DataroomRangeProvider, useDataroomRange } from '@/contexts/DataroomRangeContext';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { useKeptPlace, useWayBack } from '@/hooks/useReturn';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import type { Goals } from '@/lib/dataroom/goals';
import { spanBefore, splitRange, type Span } from '@/lib/dataroom/ranges';
import { DataroomRangeSelector } from './DataroomRangeSelector';
import { LoadError, NothingLogged, PageSkeleton } from './DataroomStates';

export interface DataroomView {
  timeline: BodyTimeline;
  goals: Goals;
  /** Every day in the chosen range, from the first log on. */
  span: Span;
  /** The same days as chart bars: single days up to a month, whole weeks beyond it. */
  bars: Span[];
  /** True when a bar covers a week. */
  byWeek: boolean;
  /** The same number of days directly before, or null when logging had not started by then. */
  before: Span | null;
  /** "3 months", to complete "in the last …" and "than in the … before". */
  period: string;
}

interface DataroomPageProps {
  title: string;
  /** Leave the range out when the page always covers everything. */
  range?: boolean;
  /** Said when the account is empty. */
  empty: string;
  children: (view: DataroomView) => ReactNode;
}

/** Frame of a Dataroom page. The whole log is loaded once for all of them, so changing the range or page is instant. */
export function DataroomPage({ title, range = true, empty, children }: DataroomPageProps) {
  const back = useWayBack('/app/dataroom');
  return (
    <DataroomRangeProvider>
      <MainLayout wide showBack backTo={back}>
        <div className="pb-12">
          <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="type-page-title">{title}</h1>
            {range && <DataroomRangeSelector />}
          </header>
          <LoadedLog empty={empty}>{children}</LoadedLog>
        </div>
      </MainLayout>
    </DataroomRangeProvider>
  );
}

function LoadedLog({ empty, children }: Pick<DataroomPageProps, 'empty' | 'children'>) {
  const { timeline, goals, isLoading, error, refetch } = useBodyTimeline();
  const { range, days: rangeDays } = useDataroomRange();
  const view = useMemo<DataroomView | null>(() => {
    if (!timeline) return null;
    const bars = splitRange(timeline.days.length, rangeDays);
    const span = { from: bars[0].from, to: bars[bars.length - 1].to };
    return { timeline, goals, bars, span, byWeek: rangeDays > 31, before: spanBefore(span), period: DATAROOM_RANGE_NAMES[range] };
  }, [timeline, goals, range, rangeDays]);
  useKeptPlace(!isLoading && view !== null);
  if (error) return <LoadError onRetry={refetch} />;
  if (isLoading) return <PageSkeleton />;
  if (!view) return <NothingLogged>{empty}</NothingLogged>;
  return <div className="space-y-10">{children(view)}</div>;
}
