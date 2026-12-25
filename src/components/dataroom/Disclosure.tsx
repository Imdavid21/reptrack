import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** A card that stays closed until it is asked for. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group surface-card overflow-hidden">
      <summary className="box-border flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">{title}<ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden /></summary>
      {children}
    </details>
  );
}
