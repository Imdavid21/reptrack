import { useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FormSheet, SubmitButton, TextField } from '@/components/advanced/FormSheet';
import { LoadError, PageSkeleton } from '@/components/dataroom/DataroomStates';
import { Row } from '@/components/dataroom/Rows';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { useAdvancedLabData, useAdvancedMode, type GymProfile } from '@/hooks/useAdvancedMode';
import { useWayBack } from '@/hooks/useReturn';
import { describeGym, formatPlates, gymInUse, HEAVIEST_BAR, nearestLoads, readPlates, STANDARD_BAR, STANDARD_PLATES } from '@/lib/advanced/plates';
import { needConnection } from '@/lib/connection';
import { formatNumber, joinNames } from '@/lib/dataroom/format';
import { readNumber } from '@/lib/physique';
import { toast } from '@/lib/toast';

interface LabPageProps {
  title: string;
  /** What the page is for, in one sentence. */
  note: string;
  /** Where the back button leads when the page was opened directly. */
  backTo?: string;
  children: ReactNode;
}

/** Frame of the Lab's tools. What is inside loads its data once advanced mode is known to be on. */
export function LabPage({ title, note, backTo = '/app/dataroom/lab', children }: LabPageProps) {
  const back = useWayBack(backTo);
  const { settings, isLoading, error } = useAdvancedMode();
  return (
    <MainLayout showBack backTo={back} hideNav>
      <div className="pb-12">
        <header className="mb-5">
          <h1 className="type-page-title">{title}</h1>
          <p className="type-supporting mt-1.5 text-pretty">{note}</p>
        </header>
        {error ? <LabError /> : isLoading ? <PageSkeleton /> : settings.enabled ? <div className="space-y-10">{children}</div> : <AdvancedModeOff />}
      </div>
    </MainLayout>
  );
}

/** Loads whatever is missing on the page once more. */
export function LabError() {
  const queryClient = useQueryClient();
  return <LoadError onRetry={() => void queryClient.refetchQueries({ type: 'active', predicate: ({ state }) => state.status === 'error' || state.fetchStatus === 'paused' })} />;
}

function AdvancedModeOff() {
  return (
    <div className="surface-card p-5">
      <h2 className="text-lg font-bold">Advanced mode is off</h2>
      <p className="type-supporting mt-1">This page is part of it. You can turn it on in the Lab.</p>
      <Button asChild size="lg" className="mt-4"><Link to="/app/dataroom/lab">Open the Lab</Link></Button>
    </div>
  );
}

export default function GymProfiles() {
  return <LabPage title="Gyms" note="The bar and plates of the gyms you train in. The Plates page works with them."><Gyms /></LabPage>;
}

function Gyms() {
  const { gyms, isLoading, error, saveGym } = useAdvancedLabData();
  // The gym stays in the form while the sheet slides away.
  const [form, setForm] = useState<{ gym?: GymProfile; isOpen: boolean }>({ isOpen: false });
  if (error) return <LabError />;
  if (isLoading) return <PageSkeleton />;
  const inUse = gymInUse(gyms);
  return (
    <div className="space-y-4">
      {gyms.length > 0 ? (
        <ul className="surface-card divide-y divide-border overflow-hidden">
          {gyms.map(gym => <li key={gym.id}><Row title={gym.name} detail={describeGym(gym)} value={gym === inUse ? 'In use' : undefined} onClick={() => setForm({ gym, isOpen: true })} /></li>)}
        </ul>
      ) : (
        <div className="surface-card p-5">
          <h2 className="text-lg font-bold">No gym saved yet</h2>
          <p className="type-supporting mt-1 text-pretty">Until you add one, the Plates page assumes a {describeGym()}.</p>
        </div>
      )}
      <Button size="lg" className="w-full" onClick={() => setForm({ isOpen: true })}>Add a gym</Button>
      <FormSheet open={form.isOpen} onOpenChange={isOpen => setForm(current => ({ ...current, isOpen }))} title={form.gym ? 'Edit gym' : 'Add a gym'} description="Enter the weight of the bar and every size of plate there is.">
        <GymForm gym={form.gym} gyms={gyms} save={saveGym} onDone={() => setForm(current => ({ ...current, isOpen: false }))} />
      </FormSheet>
    </div>
  );
}

interface GymFormProps {
  /** Left out for one that does not exist yet. */
  gym?: GymProfile;
  gyms: GymProfile[];
  save: ReturnType<typeof useAdvancedLabData>['saveGym'];
  onDone: () => void;
}

const EXAMPLE = 100;

function GymForm({ gym, gyms, save, onDone }: GymFormProps) {
  const [name, setName] = useState(gym?.name ?? '');
  const [bar, setBar] = useState(String(gym?.barWeightKg ?? STANDARD_BAR));
  const [plates, setPlates] = useState((gym?.platesKg ?? STANDARD_PLATES).join(', '));
  const inUse = gymInUse(gyms);
  /** The Plates page works with one gym. Without another to choose from, it is this one. */
  const isOnlyChoice = !inUse || inUse.id === gym?.id;
  const [isChosen, setIsChosen] = useState(isOnlyChoice);
  const [isChecked, setIsChecked] = useState(false);

  const barWeightKg = readNumber(bar);
  const { plates: platesKg, wrong } = readPlates(plates);
  const isTaken = gyms.some(other => other.id !== gym?.id && other.name.trim().toLowerCase() === name.trim().toLowerCase());
  const problems = {
    name: !name.trim() ? 'Give the gym a name' : isTaken ? 'You already have a gym with this name' : undefined,
    bar: barWeightKg !== null && barWeightKg >= 0 && barWeightKg <= HEAVIEST_BAR ? undefined : `Enter what the bar weighs, up to ${HEAVIEST_BAR} kg`,
    plates: wrong.length ? `${joinNames(wrong)} ${wrong.length === 1 ? 'is not a plate' : 'are not plates'}` : platesKg.length ? undefined : 'Enter at least one plate, such as 20',
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (problems.name || problems.bar || problems.plates || barWeightKg === null) return;
    try {
      needConnection();
      // Only one gym can be marked as the one in use, so the other gives up its place first.
      if (isChosen && inUse?.isDefault && inUse.id !== gym?.id) await save.mutateAsync({ ...inUse, isDefault: false });
      await save.mutateAsync({ ...(gym && { id: gym.id }), name, barWeightKg, platesKg, isDefault: isChosen });
      onDone();
    } catch {
      toast.error('The gym was not saved. Check your connection and save it again.');
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <TextField label="Name" placeholder="Home" maxLength={80} value={name} onChange={setName} problem={isChecked ? problems.name : undefined} />
      <TextField label="Bar (kg)" inputMode="decimal" className="tabular-nums" value={bar} onChange={setBar} problem={isChecked ? problems.bar : undefined} />
      <div>
        <TextField label="Plates (kg), with commas between them" className="tabular-nums" value={plates} onChange={setPlates} problem={isChecked ? problems.plates : undefined} />
        <p aria-live="polite" className="type-supporting mt-2 text-pretty">{!problems.bar && !problems.plates && barWeightKg !== null && describeExample(barWeightKg, platesKg)}</p>
      </div>
      {isOnlyChoice ? <p className="type-supporting">The Plates page uses this gym.</p> : (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
          <input type="checkbox" checked={isChosen} onChange={event => setIsChosen(event.target.checked)} className="h-5 w-5 shrink-0 accent-foreground" />
          Use it on the Plates page instead of {inUse.name}
        </label>
      )}
      <SubmitButton isSaving={save.isPending}>Save gym</SubmitButton>
    </form>
  );
}

/** "100 kg is 25 + 15 kg on each side." */
function describeExample(bar: number, plates: number[]): string {
  const { below, above } = nearestLoads(EXAMPLE, bar, plates);
  if (below.total === above.total) return `${EXAMPLE} kg is ${formatPlates(below.plates)} on each side.`;
  return `${EXAMPLE} kg cannot be loaded with these. The nearest are ${formatNumber(below.total, 2)} and ${formatNumber(above.total, 2)} kg.`;
}
