import { useMemo } from 'react';
import { NothingLogged, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Disclosure } from '@/components/dataroom/Disclosure';
import { Figures } from '@/components/dataroom/Figures';
import { Segmented } from '@/components/dataroom/Segmented';
import { Button } from '@/components/ui/button';
import { useAdvancedLabData, useAdvancedMode } from '@/hooks/useAdvancedMode';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { useKeptState } from '@/hooks/useReturn';
import { coachReport, coachReportText } from '@/lib/advanced/coachReport';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { formatNumber, formatSigned } from '@/lib/dataroom/format';
import { LabError, LabPage } from './GymProfiles';

export default function CoachExport() {
  return <LabPage backTo="/app/settings/data" title="Coach report" note="Your training, weight, sleep and food in one file, for a coach or an assistant."><LoadedReport /></LabPage>;
}

function LoadedReport() {
  const { timeline, isLoading, error } = useBodyTimeline();
  const lab = useAdvancedLabData();
  if (error || lab.error) return <LabError />;
  if (isLoading || lab.isLoading) return <PageSkeleton />;
  if (!timeline) return <NothingLogged>Log a workout, a meal or your weight and it goes into the report.</NothingLogged>;
  return <Report timeline={timeline} lab={lab} />;
}

const RANGES = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }] as const;

function Report({ timeline, lab: { blocks, experiments, gyms } }: { timeline: BodyTimeline; lab: ReturnType<typeof useAdvancedLabData> }) {
  const { settings } = useAdvancedMode();
  const [days, setDays] = useKeptState<(typeof RANGES)[number]['value']>('days', '30');
  const report = useMemo(() => coachReport({ timeline, days: Number(days), settings, blocks, experiments, gyms }), [timeline, days, settings, blocks, experiments, gyms]);
  const text = useMemo(() => coachReportText(report), [report]);
  const { training, nutrition, bodyweight, range } = report;
  const name = `reptrack-coach-report-${range.end}`;
  return (
    <div className="space-y-4">
      <Segmented label="Days in the report" options={RANGES} value={days} onChange={setDays} />
      <Figures items={[
        { label: training.workouts === 1 ? 'workout' : 'workouts', value: formatNumber(training.workouts) },
        { label: training.sets === 1 ? 'set' : 'sets', value: formatNumber(training.sets) },
        { label: 'days with food logged', value: `${nutrition.logged_days} of ${days}` },
        { label: 'change in weight', value: bodyweight.weeklyRate === null ? 'Not known' : `${formatSigned(bodyweight.weeklyRate, 2)} kg`, detail: bodyweight.weeklyRate === null ? 'too few weigh-ins' : 'a week' },
      ]} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button size="lg" onClick={() => download(`${name}.md`, text, 'text/markdown')}>Download the text</Button>
        <Button size="lg" variant="outline" onClick={() => download(`${name}.json`, JSON.stringify(report, null, 2), 'application/json')}>Download the data (JSON)</Button>
      </div>
      <Disclosure title="What the text says">
        <pre className="box-border whitespace-pre-wrap break-words px-4 pb-4 font-sans text-xs leading-5">{text}</pre>
      </Disclosure>
    </div>
  );
}

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
