import { Component, lazy, Suspense, useId, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { findMovement } from '@/lib/movement/catalog';
import { cn } from '@/lib/utils';

/** A failed download stays failed for as long as the component lives, so every opening makes a new one. */
const loadPanel = () => lazy(() => import('./MovementPanel').then(module => ({ default: module.MovementPanel })));

/** Whatever goes wrong with the figure, the workout around it goes on. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert" className="type-supporting">The movement could not be shown. Check your connection, then hide it and show it again.</p> : this.props.children; }
}

/** Closed until asked for. Give it the exercise as key, so that the next exercise starts closed too. */
export function MovementToggle({ exercise }: { exercise: string }) {
  const [Panel, setPanel] = useState<ReturnType<typeof loadPanel> | null>(null);
  const open = Panel !== null;
  const panel = useId();
  const movement = useMemo(() => findMovement(exercise), [exercise]);
  if (!movement) return null;
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setPanel(open ? null : loadPanel())} className="-mx-2 flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
        {open ? 'Hide' : 'Show'} the movement<ChevronDown aria-hidden className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      <div id={panel} className={cn(open && 'mt-2')}>
        {Panel && (
          <Guard>
            <Suspense fallback={<div role="status" aria-label="Loading the figure" className="h-[clamp(240px,36svh,340px)] animate-pulse rounded-2xl bg-muted/50" />}>
              <Panel exercise={exercise} movement={movement} />
            </Suspense>
          </Guard>
        )}
      </div>
    </div>
  );
}
