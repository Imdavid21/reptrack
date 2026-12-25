import { useQueryClient } from '@tanstack/react-query';
import { Experiments } from '@/components/advanced/Experiments';
import { NextWorkoutList } from '@/components/advanced/NextWorkoutList';
import { PlanSettings } from '@/components/advanced/PlanSettings';
import { TrainingBlocks } from '@/components/advanced/TrainingBlocks';
import { DataroomPage } from '@/components/dataroom/DataroomPage';
import { PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Row } from '@/components/dataroom/Rows';
import { Columns, Section } from '@/components/dataroom/Section';
import { Button } from '@/components/ui/button';
import { useAdvancedLabData } from '@/hooks/useAdvancedMode';
import { useAdvancedSettings } from '@/hooks/useAdvancedSettings';
import { useNextSession } from '@/hooks/useNextSession';
import type { SessionKey } from '@/lib/adaptivePpl';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { nextWorkout, type PlanSettings as Settings } from '@/lib/dataroom/nextWorkout';

const TOOLS = [
  { title: 'Plates', detail: 'Which plates to put on the bar', to: '/app/dataroom/lab/plates' },
  { title: 'Gyms', detail: 'The bar and plates each gym has', to: '/app/dataroom/lab/gyms' },
  { title: 'What if', detail: 'How long a goal weight takes, and what to eat', to: '/app/dataroom/lab/simulator' },
  { title: 'Usual meals', detail: 'Log what you eat most in one tap', to: '/app/dataroom/lab/food' },
  { title: 'Planned against done', detail: 'The last workouts next to their plan', to: '/app/dataroom/lab/recorder' },
  { title: 'Coach report', detail: 'Training, weight, sleep and food in one file', to: '/app/settings/data/coach-report' },
  { title: 'Export and import', detail: 'Take your data out or bring workouts in', to: '/app/settings/data' },
  { title: 'ChatGPT', detail: 'Let it see your log and add to it', to: '/app/settings/mcp' },
];

export default function PerformanceLab() {
  const { settings, isLoading, error, change } = useAdvancedSettings();
  const lab = useAdvancedLabData(settings.enabled);
  const next = useNextSession();
  const queryClient = useQueryClient();
  const reload = (...keys: string[]) => keys.forEach(key => void queryClient.refetchQueries({ queryKey: [key] }));

  return (
    <DataroomPage title="Lab" range={false} empty="Log a workout and this page shows what to lift next.">
      {({ timeline }) => {
        if (isLoading) return <PageSkeleton />;
        if (error) return <NotLoaded what="Your settings" onRetry={() => reload('advanced-settings')} />;
        if (!settings.enabled) return <AdvancedModeOff onTurnOn={() => change({ enabled: true })} />;
        return (
          <Columns>
            <Section title="Advanced mode" className="min-w-0" note="Started from Today, a workout opens with a plan that follows these settings. Started from Train, it has the normal sets." action={{ label: 'Turn off', onClick: () => change({ enabled: false }) }}>
              <PlanSettings settings={settings} onChange={change} />
            </Section>
            {next.data
              ? <NextWorkoutSection timeline={timeline} next={next.data} settings={settings} />
              : next.error ? <NotLoaded what="The next workout" onRetry={() => void next.refetch()} /> : <Placeholder />}
            {lab.isLoading && <Placeholder />}
            {lab.error && <NotLoaded what="Blocks and experiments" onRetry={() => reload('gym-profiles', 'training-blocks', 'training-experiments')} />}
            {!lab.isLoading && !lab.error && <>
              <TrainingBlocks timeline={timeline} blocks={lab.blocks} save={lab.saveBlock} />
              <Experiments timeline={timeline} experiments={lab.experiments} save={lab.saveExperiment} />
            </>}
            <Section title="Tools" className="min-w-0 lg:col-span-2">
              <ul className="surface-card grid gap-px overflow-hidden bg-border lg:grid-cols-2">{TOOLS.map(tool => <li key={tool.to} className="bg-card"><Row {...tool} /></li>)}</ul>
            </Section>
          </Columns>
        );
      }}
    </DataroomPage>
  );
}

function NextWorkoutSection({ timeline, next, settings }: { timeline: BodyTimeline; next: SessionKey; settings: Settings }) {
  const { name, after, sets, programmeSets, lifts } = nextWorkout(timeline, next, settings);
  const extra = sets - programmeSets;
  return (
    <Section title="Next workout" className="min-w-0 lg:row-span-3" note={`${name}${after ? `, after ${after}` : ''} | ${sets} sets${extra ? `, ${Math.abs(extra)} ${extra > 0 ? 'more' : 'fewer'} than normal` : ''}`} link={after ? undefined : { to: '/app/dataroom/lab/session', label: 'Open plan' }}>
      <NextWorkoutList lifts={lifts} />
    </Section>
  );
}

function AdvancedModeOff({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <div className="surface-card max-w-[560px] p-5">
      <h2 className="text-lg font-bold">Advanced mode is off</h2>
      <p className="type-supporting mt-1 text-pretty">Turned on, a workout started from Today opens with a plan to adjust first. This page then says what to lift next and holds a few tools, such as plates for the bar, usual meals and a coach report.</p>
      <Button size="lg" className="mt-4" onClick={onTurnOn}>Turn on advanced mode</Button>
    </div>
  );
}

function NotLoaded({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="surface-card p-5">
      <h2 className="text-lg font-bold">{what} could not be loaded</h2>
      <p className="type-supporting mt-1">Check the connection, then try again.</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>Try again</Button>
    </div>
  );
}

const Placeholder = () => <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-2xl bg-muted" />;
