import { useState, type FormEvent } from 'react';
import { Chips } from '@/components/dataroom/Chips';
import { OpenRow, Row, RowList } from '@/components/dataroom/Rows';
import { Section } from '@/components/dataroom/Section';
import { Button } from '@/components/ui/button';
import type { TrainingExperiment, useAdvancedLabData } from '@/hooks/useAdvancedMode';
import { useKeptState } from '@/hooks/useReturn';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { needConnection } from '@/lib/connection';
import { compareExperiment, formatMeasure, measureBefore, measureLabel, measureOf, MEASURES } from '@/lib/dataroom/experiments';
import { formatDate, inOrder, phaseOf, type PeriodPhase } from '@/lib/dataroom/periods';
import { localDateKey } from '@/lib/dateKey';
import { readNumber } from '@/lib/physique';
import { toast } from '@/lib/toast';
import { FormSheet, SubmitButton, TextField } from './FormSheet';

interface ExperimentsProps {
  timeline: BodyTimeline;
  experiments: TrainingExperiment[];
  save: ReturnType<typeof useAdvancedLabData>['saveExperiment'];
}

export function Experiments({ timeline, experiments, save }: ExperimentsProps) {
  const [isStarting, setIsStarting] = useState(false);
  const [open, setOpen] = useKeptState<string | null>('open experiment', null);
  const today = localDateKey();
  const shown = inOrder(experiments.filter(({ status }) => status !== 'cancelled'), today);

  const end = async (experiment: TrainingExperiment) => {
    try {
      needConnection();
      await save.mutateAsync({ ...experiment, endsOn: today, status: 'completed' });
      setOpen(null);
    } catch {
      toast.error('The experiment was not ended. Check your connection and try again.');
    }
  };

  const row = (experiment: TrainingExperiment) => {
    const phase = phaseOf(experiment, today);
    const text = describe(experiment, phase, timeline, today);
    if (phase !== 'running') return <Row {...text} />;
    return (
      <OpenRow {...text} open={open === experiment.id} onToggle={() => setOpen(open === experiment.id ? null : experiment.id)}>
        <div className="p-4"><Button variant="outline" disabled={save.isPending} onClick={() => end(experiment)}>End the experiment today</Button></div>
      </OpenRow>
    );
  };

  return (
    <Section title="Experiments" className="min-w-0" note={shown.length ? 'Each number is the average of up to two weeks. The first comparison comes after one week.' : 'Change one thing, such as an earlier bedtime, and see whether one number changes with it.'} action={{ label: 'New experiment', onClick: () => setIsStarting(true) }}>
      {shown.length > 0 && <RowList name="experiments" items={shown} keyOf={experiment => experiment.id} initial={4}>{row}</RowList>}
      <FormSheet open={isStarting} onOpenChange={setIsStarting} title="New experiment" description="It starts today. The number you follow is compared with its average of the last two weeks.">
        <ExperimentForm timeline={timeline} save={save} onDone={() => setIsStarting(false)} />
      </FormSheet>
    </Section>
  );
}

function describe({ name, metric, baseline, target, startsOn, endsOn }: TrainingExperiment, phase: PeriodPhase, timeline: BodyTimeline, today: string) {
  const measure = measureOf(metric), start = formatDate(startsOn, today);
  if (!measure) return { title: name, detail: `"${metric}" is not something the log can follow` };
  const label = measureLabel(measure), valueDetail = target !== null && `goal ${formatMeasure(measure, target)}`;
  if (phase === 'planned') return { title: name, detail: label, value: `Starts ${start}`, valueDetail };

  const end = phase === 'ended' ? endsOn : null;
  const { before, since, day, isFirstWeek } = compareExperiment(measure, timeline, { startsOn, baseline }, end ?? today);
  const from = before === null ? `since ${start}` : `${formatMeasure(measure, before)} ${measure.per ? 'before' : 'on'} ${start}`;
  return {
    title: name,
    detail: `${label} | ${from}${end ? `, ended ${formatDate(end, today)}` : ''}`,
    value: since !== null ? formatMeasure(measure, since) : !isFirstWeek ? 'Not logged' : end ? 'Too short' : `Day ${day}`,
    valueDetail,
  };
}

function ExperimentForm({ timeline, save, onDone }: Omit<ExperimentsProps, 'experiments'> & { onDone: () => void }) {
  const [name, setName] = useState('');
  const [measure, setMeasure] = useState(MEASURES[0]);
  const [target, setTarget] = useState('');
  const [isChecked, setIsChecked] = useState(false);
  const average = measureBefore(measure, timeline, localDateKey());
  const before = average === null ? null : Number(average.toFixed(measure.digits));
  const goal = readNumber(target);
  const goalIsWrong = goal !== null && !(goal >= 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!name.trim() || goalIsWrong) return;
    try {
      needConnection();
      await save.mutateAsync({ name, metric: measure.name, baseline: before, target: goal, status: 'active' });
      onDone();
    } catch {
      toast.error('The experiment was not saved. Check your connection and try again.');
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <TextField label="What do you change?" placeholder="Dinner before 8" maxLength={100} value={name} onChange={setName} problem={isChecked && !name.trim() ? 'Name what you change' : undefined} />
      <div>
        <p className="mb-1.5 text-sm font-semibold">What do you follow?</p>
        <Chips label="What do you follow?" wrap options={MEASURES.map(({ name: value }) => ({ value, label: value }))} isOn={value => value === measure.name} onToggle={value => setMeasure(MEASURES.find(item => item.name === value) ?? measure)} />
        <p aria-live="polite" className="type-supporting mt-2">{before === null ? `${measure.name} was not logged in the last two weeks, so there is nothing to compare with yet.` : `${measureLabel(measure)}: ${formatMeasure(measure, before)}${measure.per ? ' on average over the last two weeks' : ''}.`}</p>
      </div>
      <TextField label={`Goal, if there is one${measure.unit ? ` (${measure.unit})` : ''}`} inputMode="decimal" className="tabular-nums" value={target} onChange={setTarget} problem={isChecked && goalIsWrong ? 'Enter a number' : undefined} />
      <SubmitButton isSaving={save.isPending}>Start the experiment</SubmitButton>
    </form>
  );
}
