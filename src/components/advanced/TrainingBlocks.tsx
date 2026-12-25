import { useState, type FormEvent } from 'react';
import { addDays } from 'date-fns';
import { Chips } from '@/components/dataroom/Chips';
import { OpenRow, Row, RowList } from '@/components/dataroom/Rows';
import { Section } from '@/components/dataroom/Section';
import { Segmented } from '@/components/dataroom/Segmented';
import { Button } from '@/components/ui/button';
import type { TrainingBlock, useAdvancedLabData } from '@/hooks/useAdvancedMode';
import { useKeptState } from '@/hooks/useReturn';
import type { BodyTimeline } from '@/lib/avatar/timeline';
import { needConnection } from '@/lib/connection';
import { trainedIn, WEEKS_BEFORE, type BlockFigure } from '@/lib/dataroom/blocks';
import { formatNumber, plural } from '@/lib/dataroom/format';
import { FOCUS_MUSCLES } from '@/lib/dataroom/nextWorkout';
import { formatDate, formatPeriod, inOrder, phaseOf, weekOf } from '@/lib/dataroom/periods';
import { localDateKey, parseDateKey } from '@/lib/dateKey';
import { toast } from '@/lib/toast';
import { FormSheet, SubmitButton, TextField } from './FormSheet';

interface TrainingBlocksProps {
  timeline: BodyTimeline;
  blocks: TrainingBlock[];
  save: ReturnType<typeof useAdvancedLabData>['saveBlock'];
}

const dayBefore = (key: string) => localDateKey(addDays(parseDateKey(key), -1));

export function TrainingBlocks({ timeline, blocks, save }: TrainingBlocksProps) {
  const [isStarting, setIsStarting] = useState(false);
  const [open, setOpen] = useKeptState<string | null>('open block', null);
  const today = localDateKey();
  const running = blocks.find(block => phaseOf(block, today) === 'running');

  const end = async (block: TrainingBlock) => {
    try {
      needConnection();
      await save.mutateAsync({ ...block, endsOn: today, status: 'completed' });
      setOpen(null);
    } catch {
      toast.error('The block was not ended. Check your connection and try again.');
    }
  };

  const row = (block: TrainingBlock) => {
    const phase = phaseOf(block, today), trained = trainedIn(timeline, block, today);
    const focus = block.focus?.trim();
    const text = {
      title: block.name,
      detail: `${focus && focus.toLowerCase() !== block.name.toLowerCase() ? `${focus} | ` : ''}${formatPeriod(block, today)}`,
      value: phase === 'ended' ? 'Ended' : phase === 'planned' ? 'Planned' : weekOf(block, today),
      valueDetail: trained && plural(trained.workouts, 'workout'),
    };
    if (!trained) return <Row {...text} />;
    return (
      <OpenRow {...text} open={open === block.id} onToggle={() => setOpen(open === block.id ? null : block.id)}>
        <Trained figures={trained.figures} until={formatDate(dayBefore(block.startsOn), today)} />
        {phase === 'running' && <div className="px-4 pb-4"><Button variant="outline" disabled={save.isPending} onClick={() => end(block)}>End the block today</Button></div>}
      </OpenRow>
    );
  };

  return (
    <Section title="Training block" className="min-w-0" note={blocks.length ? undefined : 'Name the next weeks of training and compare them with the weeks before.'} action={{ label: 'New block', onClick: () => setIsStarting(true) }}>
      {blocks.length > 0 && <RowList name="blocks" items={inOrder(blocks, today)} keyOf={block => block.id} initial={3}>{row}</RowList>}
      <FormSheet open={isStarting} onOpenChange={setIsStarting} title="New training block" description="It compares the next weeks with the ones before, and the coach report names it. It changes no sets or weights.">
        <BlockForm running={running} save={save} onDone={() => setIsStarting(false)} />
      </FormSheet>
    </Section>
  );
}

/** Averages a week in the block, each with the same figure from the weeks before it. */
function Trained({ figures, until }: { figures: BlockFigure[]; until: string }) {
  const isCompared = figures.some(({ before }) => before !== null);
  return (
    <>
      <ul className="divide-y divide-border">
        {figures.map(({ label, perWeek, before }) => <li key={label}><Row title={label} value={formatNumber(perWeek, 1)} valueDetail={before !== null && `${formatNumber(before, 1)} before`} /></li>)}
      </ul>
      {isCompared && <p className="type-caption border-t border-border px-4 py-3">Before is the {WEEKS_BEFORE} weeks up to {until}.</p>}
    </>
  );
}

const LENGTHS = ['4', '6', '8', '12'] as const;

function BlockForm({ running, save, onDone }: { running?: TrainingBlock; save: TrainingBlocksProps['save']; onDone: () => void }) {
  const [name, setName] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  const [weeks, setWeeks] = useState<(typeof LENGTHS)[number]>('6');
  const [isChecked, setIsChecked] = useState(false);
  const startsOn = localDateKey(), endsOn = localDateKey(addDays(new Date(), Number(weeks) * 7 - 1));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!name.trim()) return;
    try {
      needConnection();
      if (running) await save.mutateAsync({ ...running, endsOn: running.startsOn < startsOn ? dayBefore(startsOn) : startsOn, status: 'completed' });
      await save.mutateAsync({ name, focus, startsOn, endsOn, status: 'active' });
      onDone();
    } catch {
      toast.error('The block was not saved. Check your connection and try again.');
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <TextField label="Name" placeholder="Winter strength" maxLength={80} value={name} onChange={setName} problem={isChecked && !name.trim() ? 'Give the block a name' : undefined} />
      <div>
        <p className="mb-1.5 text-sm font-semibold">Focus, if it has one</p>
        <Chips label="Focus, if it has one" wrap options={FOCUS_MUSCLES.map(muscle => ({ value: muscle, label: muscle }))} isOn={muscle => muscle === focus} onToggle={muscle => setFocus(muscle === focus ? null : muscle)} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-semibold">Weeks</p>
        <Segmented label="Weeks" options={LENGTHS.map(value => ({ value, label: value, name: `${value} weeks` }))} value={weeks} onChange={setWeeks} />
        <p className="type-supporting mt-2">{formatPeriod({ startsOn, endsOn, status: 'active' }, startsOn)}{running && `. ${running.name} ends when this one starts.`}</p>
      </div>
      <SubmitButton isSaving={save.isPending}>Start the block</SubmitButton>
    </form>
  );
}
