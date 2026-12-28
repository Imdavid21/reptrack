import { useId, useState } from 'react';
import { Disclosure } from '@/components/dataroom/Disclosure';
import { Segmented } from '@/components/dataroom/Segmented';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { useMeasurements, type MeasurementField, type Measurements } from '@/hooks/useMeasurements';
import { needConnection } from '@/lib/connection';
import { formatFullDay, formatNumber, formatDay } from '@/lib/dataroom/format';
import { localDateKey } from '@/lib/dateKey';
import { CM_PER_INCH, readNumber, readTape, TAPE_FIELDS, type TapeField, type TapeUnit } from '@/lib/physique';
import { toast } from '@/lib/toast';

const TAPE_LABELS: Record<TapeField, string> = {
  waist_cm: 'Waist', chest_cm: 'Chest', upper_arm_left_cm: 'Left arm', upper_arm_right_cm: 'Right arm',
  forearm_left_cm: 'Left forearm', forearm_right_cm: 'Right forearm', thigh_left_cm: 'Left thigh', thigh_right_cm: 'Right thigh',
  calf_left_cm: 'Left calf', calf_right_cm: 'Right calf', neck_cm: 'Neck', wrist_cm: 'Wrist',
};
const KNEE_LABELS = { knee_to_wall_left_cm: 'Left', knee_to_wall_right_cm: 'Right' } as const;
type KneeField = keyof typeof KNEE_LABELS;
const KNEE_FIELDS = Object.keys(KNEE_LABELS) as KneeField[];

const UNIT_KEY = 'reptrack-tape-unit';
const UNITS = [{ value: 'cm', label: 'cm', name: 'Centimetres' }, { value: 'in', label: 'inches' }] as const;
const inUnit = (cm: number, unit: TapeUnit) => formatNumber(unit === 'in' ? cm / CM_PER_INCH : cm, 1);

interface MeasurementsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The day being measured, today unless another one is given. A day that already has measurements opens with them. */
  date?: string;
}

export function MeasurementsSheet({ open, onOpenChange, date = localDateKey() }: MeasurementsSheetProps) {
  const measurements = useMeasurements(date, open);
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="mx-auto w-full max-w-[560px] px-5 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle>Body measurements{date !== localDateKey() && `, ${formatFullDay(date)}`}</DrawerTitle>
            <DrawerDescription>Your 3D body takes its shape from these. Leave out what you did not measure.</DrawerDescription>
          </DrawerHeader>
          {measurements.data
            ? <MeasurementsForm key={date} saved={measurements.data} isSaving={measurements.isSaving} save={measurements.save} onDone={() => onOpenChange(false)} />
            : measurements.isError
              ? <div className="py-6"><p className="type-supporting">Your earlier measurements could not be loaded. Check your connection.</p><Button className="mt-4" variant="outline" onClick={() => measurements.refetch()}>Try again</Button></div>
              : <div className="h-80 animate-pulse rounded-2xl bg-muted" aria-label="Loading measurements" />}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

interface FormProps {
  saved: NonNullable<ReturnType<typeof useMeasurements>['data']>;
  isSaving: boolean;
  save: (values: Measurements) => Promise<unknown>;
  onDone: () => void;
}

function MeasurementsForm({ saved, isSaving, save, onDone }: FormProps) {
  const [unit, setUnit] = useState<TapeUnit>(() => (localStorage.getItem(UNIT_KEY) === 'in' ? 'in' : 'cm'));
  // Only what was typed. Saved sizes follow the unit; typed numbers stay as they are, because switching means "these are inches".
  const [typed, setTyped] = useState<Partial<Record<MeasurementField, string>>>({});
  const [checked, setChecked] = useState<ReadonlySet<MeasurementField>>(new Set());
  const [isEmpty, setIsEmpty] = useState(false);

  const tape = Object.fromEntries(TAPE_FIELDS.map(field => {
    const text = typed[field];
    return [field, text === undefined ? { cm: saved.values[field] } : readTape(field, text, unit)];
  })) as Record<TapeField, ReturnType<typeof readTape>>;
  const fat = typed.body_fat_percentage === undefined ? saved.values.body_fat_percentage : readNumber(typed.body_fat_percentage);
  const fatProblem = fat !== null && !(fat >= 3 && fat <= 60);
  const knee = Object.fromEntries(KNEE_FIELDS.map(field => {
    const value = typed[field] === undefined ? saved.values[field] : readNumber(typed[field]);
    return [field, value !== null && typed[field] !== undefined && unit === 'in' ? Math.round(value * CM_PER_INCH * 10) / 10 : value];
  })) as Record<KneeField, number | null>;
  const kneeProblem = (field: KneeField) => knee[field] !== null && !(knee[field] > 0 && knee[field] <= 30);

  const wrongUnit = TAPE_FIELDS.find(field => checked.has(field) && tape[field].problem === (unit === 'cm' ? 'too small' : 'too large'));
  const chooseUnit = (next: TapeUnit) => { setUnit(next); localStorage.setItem(UNIT_KEY, next); };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(new Set([...TAPE_FIELDS, 'body_fat_percentage', ...KNEE_FIELDS]));
    if (TAPE_FIELDS.some(field => tape[field].problem) || fatProblem || KNEE_FIELDS.some(kneeProblem)) return;
    const values = { ...Object.fromEntries(TAPE_FIELDS.map(field => [field, tape[field].cm])), body_fat_percentage: fat, ...knee } as Measurements;
    const nothing = Object.values(values).every(value => value === null);
    setIsEmpty(nothing && !saved.checkinId);
    if (nothing && !saved.checkinId) return;
    try {
      needConnection();
      await save(values);
      onDone();
    } catch {
      toast.error('Measurements were not saved. Check your connection and save again.');
    }
  };

  const field = (name: MeasurementField, label: string, shown: string, problem?: string) => {
    const before = saved.before[name], isTape = name !== 'body_fat_percentage';
    return (
      <Field
        key={name} label={label} value={typed[name] ?? shown} problem={checked.has(name) ? problem : undefined}
        hint={before && `${isTape ? `${inUnit(before.value, unit)} ${unit}` : `${formatNumber(before.value, 1)}%`} on ${formatDay(before.date)}`}
        onChange={text => { setTyped(current => ({ ...current, [name]: text })); setIsEmpty(false); }}
        onLeave={() => setChecked(current => new Set(current).add(name))}
      />
    );
  };
  const shownTape = (name: TapeField | KneeField) => { const cm = saved.values[name]; return cm === null ? '' : inUnit(cm, unit); };
  const tapeProblem = (name: TapeField) => {
    const { problem } = tape[name];
    return problem && (problem === 'not a number' ? 'Enter a number' : `${problem === 'too small' ? 'Too small' : 'Too large'} for ${unit === 'cm' ? 'centimetres' : 'inches'}`);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <Segmented label="Unit" options={UNITS} value={unit} onChange={chooseUnit} />
      {saved.convertedFromInches && <p className="type-supporting">This entry was saved with inches in place of centimetres. It is shown converted; save it to correct it.</p>}
      {wrongUnit && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
          <p className="text-sm">{unit === 'cm' ? 'Did you measure in inches?' : 'Did you measure in centimetres?'}</p>
          <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => chooseUnit(unit === 'cm' ? 'in' : 'cm')}>Use {unit === 'cm' ? 'inches' : 'centimetres'}</Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {TAPE_FIELDS.map(name => field(name, `${TAPE_LABELS[name]} (${unit})`, shownTape(name), tapeProblem(name)))}
        {field('body_fat_percentage', 'Body fat (%)', saved.values.body_fat_percentage === null ? '' : String(saved.values.body_fat_percentage), fatProblem ? 'Enter 3 to 60' : undefined)}
      </div>
      <Disclosure title="Ankle mobility">
        <div className="px-4 pb-4">
          <p className="type-supporting">How far your toes can be from the wall while your knee still touches it, heel down.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {KNEE_FIELDS.map(name => field(name, `${KNEE_LABELS[name]} (${unit})`, shownTape(name), kneeProblem(name) ? `Enter up to ${unit === 'cm' ? 30 : 12}` : undefined))}
          </div>
        </div>
      </Disclosure>
      {isEmpty && <p role="alert" className="text-sm text-destructive">Enter at least one measurement.</p>}
      <Button type="submit" size="lg" className="w-full" disabled={isSaving}>{isSaving ? 'Saving' : 'Save measurements'}</Button>
    </form>
  );
}

interface FieldProps {
  label: string;
  value: string;
  hint?: string;
  problem?: string;
  onChange: (text: string) => void;
  onLeave: () => void;
}

function Field({ label, value, hint, problem, onChange, onLeave }: FieldProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <Input id={id} inputMode="decimal" autoComplete="off" value={value} onChange={event => onChange(event.target.value)} onBlur={onLeave} aria-invalid={Boolean(problem)} aria-describedby={problem || hint ? `${id}-hint` : undefined} className="tabular-nums aria-[invalid=true]:border-destructive" />
      {(problem || hint) && <p id={`${id}-hint`} className={problem ? 'mt-1 text-xs text-destructive' : 'type-caption mt-1'}>{problem ?? hint}</p>}
    </div>
  );
}
