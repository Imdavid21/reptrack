import { useMemo, type ReactNode } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { DataroomRangeProvider, useDataroomRange } from '@/contexts/DataroomRangeContext';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import type { Goals } from '@/lib/dataroom/goals';
import { splitRange, type Span } from '@/lib/dataroom/ranges';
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
  return (
    <DataroomRangeProvider>
      <MainLayout wide showBack backTo="/app/dataroom">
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
  const { days: rangeDays } = useDataroomRange();
  const view = useMemo<DataroomView | null>(() => {
    if (!timeline) return null;
    const bars = splitRange(timeline.days.length, rangeDays);
    return { timeline, goals, bars, span: { from: bars[0].from, to: bars[bars.length - 1].to }, byWeek: rangeDays > 31 };
  }, [timeline, goals, rangeDays]);
  if (error) return <LoadError onRetry={refetch} />;
  if (isLoading) return <PageSkeleton />;
  if (!view) return <NothingLogged>{empty}</NothingLogged>;
  return <div className="space-y-10">{children(view)}</div>;
}
