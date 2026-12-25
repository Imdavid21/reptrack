import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { subDays } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { useDailyMetrics } from '@/hooks/useDailyMetrics';
import { formatDay, formatFullDay } from '@/lib/dataroom/format';
import { dayLabel, readSleep, readWeight, splitHours, WEIGHT_KG } from '@/lib/dataroom/history';
import { localDateKey, parseDateKey } from '@/lib/dateKey';
import { toast } from '@/lib/toast';

interface MetricEditorProps {
  what: 'weight' | 'sleep';
  date: string;
  /** In kg or hours. Null when the day has none yet. */
  value: number | null;
  open: boolean;
  onClose: () => void;
}

/** "today", "on Thu, Dec 24", and with the year when it is another one */
function onDay(date: string): string {
  const today = localDateKey();
  return date === today ? 'today' : `on ${date.slice(0, 4) === today.slice(0, 4) ? dayLabel(date) : formatFullDay(date)}`;
}

/** Corrects, adds or removes the weight or the sleep of a day. */
export function MetricEditor({ open, onClose, ...metric }: MetricEditorProps) {
  const { what, date } = metric;
  const night = what === 'sleep' && `The night from ${formatDay(localDateKey(subDays(parseDateKey(date), 1)))} to ${formatDay(date)}.`;
  return (
    <Drawer open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DrawerContent {...(!night && { 'aria-describedby': undefined })}>
        <div className="mx-auto w-full max-w-[560px] px-5 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle>{what === 'weight' ? 'Weight' : 'Sleep'} {onDay(date)}</DrawerTitle>
            {night && <DrawerDescription>{night}</DrawerDescription>}
          </DrawerHeader>
          <MetricForm key={`${what} ${date}`} {...metric} open={open} onClose={onClose} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function MetricForm({ what, date, value, open, onClose }: MetricEditorProps) {
  const day = parseDateKey(date);
  const { upsertMetrics, isUpserting } = useDailyMetrics({ from: day, to: day });
  const saved = what === 'sleep' && value !== null ? splitHours(value) : null;
  const [weight, setWeight] = useState(value === null ? '' : String(value));
  const [hours, setHours] = useState(saved ? String(saved.hours) : '');
  const [minutes, setMinutes] = useState(saved ? String(saved.minutes) : '');
  const [problem, setProblem] = useState('');
  const problemId = useId();
  const typed = what === 'weight' ? readWeight(weight) : readSleep(hours, minutes);
  const isOpen = useRef(open);
  useEffect(() => { isOpen.current = open; }, [open]);

  const store = async (next: number | null) => {
    setProblem('');
    try {
      // Without a connection the request would wait and say nothing.
      if (!navigator.onLine) throw new Error('offline');
      await upsertMetrics(what === 'weight' ? { date, bodyweight: next } : { date, sleep_hours: next });
      onClose();
    } catch {
      const failure = `Your ${what} was not ${next === null ? 'removed' : 'saved'}. Check your connection and try again.`;
      if (isOpen.current) setProblem(failure);
      else toast.error(failure);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed !== null) void store(typed);
    else setProblem(what === 'weight' ? `Enter a weight from ${WEIGHT_KG.min} to ${WEIGHT_KG.max} kg.` : 'Enter more than 0 and at most 24 hours.');
  };

  const field = (label: string, text: string, setText: (text: string) => void, inputMode: 'decimal' | 'numeric', autoFocus = false) => (
    <Field label={label} value={text} onChange={next => { setText(next); setProblem(''); }} inputMode={inputMode} autoFocus={autoFocus} problemId={problem && typed === null ? problemId : undefined} />
  );
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {what === 'weight' ? field('Weight (kg)', weight, setWeight, 'decimal', true) : (
        <div className="grid grid-cols-2 gap-3">
          {field('Hours', hours, setHours, 'numeric', true)}
          {field('Minutes', minutes, setMinutes, 'numeric')}
        </div>
      )}
      {problem && <p id={problemId} role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex gap-3">
        {value !== null && <Button type="button" variant="outline" size="lg" disabled={isUpserting} onClick={() => store(null)}>Remove {what}</Button>}
        <Button type="submit" size="lg" className="flex-1" disabled={isUpserting}>{isUpserting ? 'Saving' : `Save ${what}`}</Button>
      </div>
    </form>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (text: string) => void;
  inputMode: 'decimal' | 'numeric';
  autoFocus: boolean;
  /** The message that says why what was typed cannot be saved. */
  problemId?: string;
}

function Field({ label, value, onChange, inputMode, autoFocus, problemId }: FieldProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <Input id={id} value={value} onChange={event => onChange(event.target.value)} inputMode={inputMode} autoFocus={autoFocus} autoComplete="off" aria-invalid={Boolean(problemId)} aria-describedby={problemId} className="tabular-nums aria-[invalid=true]:border-destructive" />
    </div>
  );
}
