import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useReducedMotion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { DataroomPage } from '@/components/dataroom/DataroomPage';
import { LoadError, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { HistoryDay, HistoryEntry } from '@/components/dataroom/HistoryDay';
import { MetricEditor } from '@/components/dataroom/MetricEditor';
import { RowList } from '@/components/dataroom/Rows';
import { Segmented } from '@/components/dataroom/Segmented';
import { EditActivityDialog } from '@/components/health/EditActivityDialog';
import { MeasurementsSheet } from '@/components/health/MeasurementsSheet';
import { useAuth } from '@/hooks/useAuth';
import { useManualBurns } from '@/hooks/useCalorieBurn';
import { useKeptPlace, useKeptState } from '@/hooks/useReturn';
import { supabase } from '@/integrations/supabase/client';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { buildHistory, entriesOf, kindsIn, monthsOf, type Edit, type Month, type WorkoutRow } from '@/lib/dataroom/history';
import { fetchAllRows } from '@/lib/supabasePaging';
import { cn } from '@/lib/utils';

/** What the timeline leaves out: the stored energy estimate, skipped workouts and workouts without a set. */
function useWorkoutRows() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['workouts', user?.id, 'history'],
    queryFn: () => fetchAllRows<WorkoutRow>((from, to) => supabase.from('workouts')
      .select('id,date,day_name,is_skipped,workout_duration_minutes,estimated_net_kcal').eq('user_id', user!.id).order('completed_at').order('id').range(from, to)),
    enabled: !!user, staleTime: 2 * 60_000, gcTime: 30 * 60_000,
  });
}

/** Rows of the newest month that are shown at first. A month that was opened on purpose shows all of its days. */
const FIRST_ROWS = 14;

function Log({ timeline, workouts }: { timeline: BodyTimeline; workouts: WorkoutRow[] }) {
  const history = useMemo(() => buildHistory(timeline, workouts), [timeline, workouts]);
  const kinds = useMemo(() => kindsIn(history), [history]);
  /** Another page can lead straight to one kind, such as `?show=sleep`. */
  const [params] = useSearchParams();
  const [chosen, setChosen] = useKeptState('kind', params.get('show'));
  const kind = kinds.find(({ value }) => value === chosen)?.value ?? 'all';
  const months = useMemo(() => monthsOf(history, kind), [history, kind]);
  /** Months and days that were opened or closed by hand, by their date. */
  const [toggled, setToggled] = useKeptState<Record<string, boolean>>('open', {});
  const toggle = (key: string, open: boolean) => setToggled(current => ({ ...current, [key]: open }));
  // The frame of the page can be ready before the workouts are, when it is still too short to be scrolled.
  useKeptPlace(true);

  const [editor, setEditor] = useState<{ edit: Edit; open: boolean } | null>(null);
  const keepFocus = useFocusReturn(editor?.open ?? false);
  const onEdit = (edit: Edit) => { keepFocus(); setEditor({ edit, open: true }); };
  /** A save that ends after the person moved on leaves the editor alone that is open by then. */
  const onClose = () => setEditor(current => (current.edit === editor.edit ? { ...current, open: false } : current));

  return (
    <div>
      {kinds.length > 2 && <Segmented label="What to show" options={kinds} value={kind} onChange={setChosen} className="mb-4 auto-cols-auto sm:max-w-lg" />}
      {months.map(month => {
        const open = toggled[month.key] ?? month.recent;
        const initial = month.recent ? FIRST_ROWS : 31;
        return (
          <MonthSection key={month.key} month={month} open={open} onToggle={() => toggle(month.key, !open)}>
            {kind === 'all' ? (
              <RowList name={month.key} items={month.logs} keyOf={log => log.date} initial={initial}>
                {log => <HistoryDay log={log} open={toggled[log.date] ?? false} onToggle={() => toggle(log.date, !toggled[log.date])} onEdit={onEdit} />}
              </RowList>
            ) : (
              <RowList name={month.key} items={month.logs.flatMap(log => entriesOf(log, kind))} keyOf={entry => entry.id} initial={initial}>
                {entry => <HistoryEntry entry={entry} onEdit={onEdit} />}
              </RowList>
            )}
          </MonthSection>
        );
      })}
      {editor && <Editor {...editor} onClose={onClose} />}
    </div>
  );
}

function MonthSection({ month, open, onToggle, children }: { month: Month; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const behavior = useReducedMotion() ? 'auto' : 'smooth';
  const press = () => {
    onToggle();
    // A month that opens low on the screen moves up, so that its days can be seen.
    if (!open) requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'nearest', behavior }));
  };
  return (
    <section ref={section} className="scroll-mb-20 scroll-mt-14 border-b border-border last:border-0">
      <h2 className="text-xl font-bold">
        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={press} className="flex min-h-14 w-full items-center gap-3 pr-4 text-left transition-colors hover:text-muted-foreground">
          <span className="flex-1">{month.title}</span>
          <span className="type-caption tracking-normal tabular-nums">{month.count}</span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </h2>
      {open && <div id={id} className="pb-6">{children}</div>}
    </section>
  );
}

function Editor({ edit, open, onClose }: { edit: Edit; open: boolean; onClose: () => void }) {
  if (edit.what === 'activity') return <ActivityEditor edit={edit} open={open} onClose={onClose} />;
  if (edit.what === 'measurements') return <MeasurementsSheet date={edit.date} open={open} onOpenChange={onClose} />;
  return <MetricEditor {...edit} open={open} onClose={onClose} />;
}

function ActivityEditor({ edit: { date, activity }, open, onClose }: { edit: Extract<Edit, { what: 'activity' }>; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { updateBurn, deleteBurn } = useManualBurns(1);
  const burn = useMemo(() => ({
    id: activity.id, date, source: 'manual', activity_type: activity.type, calories: activity.calories,
    duration_minutes: activity.minutes || null, distance_km: activity.km || null,
  }), [activity, date]);
  const store = async (write: () => Promise<unknown>) => {
    try {
      // Without a connection the request would wait and say nothing.
      if (!navigator.onLine) throw new Error('offline');
      await write();
    } catch {
      throw new Error('The activity was not saved. Check your connection and try again.');
    }
    // The dialog closes on the corrected list, not on the one from before.
    await queryClient.invalidateQueries({ queryKey: ['manual-burns'] }, { cancelRefetch: false });
  };
  return <EditActivityDialog burn={open ? burn : null} onClose={onClose} onSave={input => store(() => updateBurn.mutateAsync(input))} onDelete={id => store(() => deleteBurn.mutateAsync(id))} />;
}

/** After an editor closes, the keyboard goes on at the row it was opened from, or around it when that row is gone. */
function useFocusReturn(isAway: boolean) {
  const places = useRef<(HTMLElement | null | undefined)[]>([]);
  useEffect(() => { if (!isAway) places.current.find(place => place?.isConnected)?.focus(); }, [isAway]);
  return () => {
    const row = document.activeElement as HTMLElement;
    const day = row.closest('ul')?.closest('li');
    places.current = [row, day?.querySelector('button'), row.closest('section')?.querySelector('button')];
  };
}

export default function History() {
  const { data: workouts, error, refetch } = useWorkoutRows();
  return (
    <DataroomPage title="History" range={false} empty="Log a workout, a meal or your weight on Today and the day appears here.">
      {({ timeline }) => (workouts ? <Log timeline={timeline} workouts={workouts} /> : error ? <LoadError onRetry={refetch} /> : <PageSkeleton />)}
    </DataroomPage>
  );
}
