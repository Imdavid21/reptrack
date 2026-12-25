import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useKeptState } from '@/hooks/useReturn';
import { formatNumber } from '@/lib/dataroom/format';
import { cn } from '@/lib/utils';

interface RowText {
  title: ReactNode;
  detail?: ReactNode;
  value?: ReactNode;
  valueDetail?: ReactNode;
  /** Small graphic between the text and the value. */
  graphic?: ReactNode;
}

const ROW = 'flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left';

function RowContent({ title, detail, value, valueDetail, graphic }: RowText) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        {detail && <span className="type-caption mt-0.5 block tabular-nums">{detail}</span>}
      </span>
      {graphic}
      {value != null && (
        <span className="shrink-0 text-right">
          <span className="block text-sm font-semibold tabular-nums">{value}</span>
          {valueDetail && <span className="type-caption mt-0.5 block tabular-nums">{valueDetail}</span>}
        </span>
      )}
    </>
  );
}

/** One line of a list: what it is on the left, its number on the right. */
export function Row({ to, onClick, ...text }: RowText & { to?: string; onClick?: () => void }) {
  const arrow = <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />;
  if (to) return <Link to={to} className={cn(ROW, 'transition-colors hover:bg-muted/50')}><RowContent {...text} />{arrow}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(ROW, 'transition-colors hover:bg-muted/50')}><RowContent {...text} />{arrow}</button>;
  return <div className={ROW}><RowContent {...text} /></div>;
}

/** A line that opens in place to show what is behind it. */
export function OpenRow({ open, onToggle, children, ...text }: RowText & { open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle} className={cn(ROW, 'transition-colors hover:bg-muted/50')}>
        <RowContent {...text} />
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div id={id} className="border-t border-border bg-muted/40">{children}</div>}
    </>
  );
}

interface RowListProps<T> {
  /** Unique on the page. A list that was opened further is still open when the person comes back from one of its rows. */
  name: string;
  items: T[];
  keyOf: (item: T) => string;
  /** Rows shown at first. */
  initial?: number;
  children: (item: T) => ReactNode;
}

const STEP = 20;

/** A card of rows that starts short and grows on request. */
export function RowList<T>({ name, items, keyOf, initial = 8, children }: RowListProps<T>) {
  const [limit, setLimit] = useKeptState(`${name} rows`, initial);
  // Hiding one or two rows behind a button takes more room than showing them.
  const shown = items.length <= limit + 2 ? items : items.slice(0, limit);
  const left = items.length - shown.length;
  const button = 'inline-flex min-h-11 items-center px-4 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground';
  return (
    <div className="surface-card overflow-hidden">
      <ul className="divide-y divide-border">
        {shown.map(item => <li key={keyOf(item)}>{children(item)}</li>)}
      </ul>
      {(left > 0 || limit > initial) && (
        <div className="flex items-center justify-between border-t border-border">
          {left > 0 && <button type="button" onClick={() => setLimit(limit + STEP)} className={button}>Show {left <= STEP + 2 ? `the last ${left}` : `${STEP} more`}</button>}
          {limit > initial
            ? <button type="button" onClick={() => setLimit(initial)} className={cn(button, 'ml-auto')}>Show fewer</button>
            : <span className="type-caption px-4 tabular-nums">{shown.length} of {formatNumber(items.length)}</span>}
        </div>
      )}
    </div>
  );
}
