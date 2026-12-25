import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Figure { label: string; value: ReactNode; detail?: ReactNode }

/** Two to four numbers that belong together, in one card. */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <dl className={cn('surface-card grid gap-x-4 gap-y-5 p-4', items.length === 3 ? 'grid-cols-3' : 'grid-cols-2', items.length === 4 && 'sm:grid-cols-4')}>
      {items.map(({ label, value, detail }) => (
        <div key={label} className="flex min-w-0 flex-col">
          <dt className="order-2 text-sm font-medium leading-5">{label}</dt>
          <dd className="order-1 text-xl font-bold leading-7 tracking-tight tabular-nums">{value}</dd>
          {detail && <dd className="type-caption order-3 text-pretty">{detail}</dd>}
        </div>
      ))}
    </dl>
  );
}
