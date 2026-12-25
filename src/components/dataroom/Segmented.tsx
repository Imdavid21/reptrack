import { cn } from '@/lib/utils';

interface SegmentedProps<T extends string> {
  /** What is being chosen, for screen readers. */
  label: string;
  options: readonly { value: T; label: string; /** Read out in place of a short label. */ name?: string }[];
  /** Null as long as nothing is chosen. */
  value: T | null;
  onChange: (value: NoInfer<T>) => void;
  className?: string;
}

/** A row of choices where one is on. */
export function Segmented<T extends string>({ label, options, value, onChange, className }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('grid auto-cols-fr grid-flow-col rounded-xl bg-muted p-1', className)}>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value} aria-label={option.name} onClick={() => onChange(option.value)} className={cn('min-h-11 lg:min-h-9 min-w-0 truncate rounded-lg px-1 text-sm font-semibold tabular-nums transition-colors', value === option.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{option.label}</button>
      ))}
    </div>
  );
}
