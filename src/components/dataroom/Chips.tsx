import { cn } from '@/lib/utils';

interface ChipsProps<T extends string> {
  /** What is being chosen, for screen readers. */
  label: string;
  options: readonly { value: T; label: string }[];
  isOn: (value: T) => boolean;
  onToggle: (value: T) => void;
  /** Break into rows instead of scrolling sideways. */
  wrap?: boolean;
}

/** Filters that do not fit in a segmented control. One or several can be on. */
export function Chips<T extends string>({ label, options, isOn, onToggle, wrap = false }: ChipsProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('flex gap-2', wrap ? 'flex-wrap' : '-mx-4 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden')}>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={isOn(option.value)} onClick={() => onToggle(option.value)} className={cn('min-h-11 lg:min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors', isOn(option.value) ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-muted-foreground hover:text-foreground')}>{option.label}</button>
      ))}
    </div>
  );
}
