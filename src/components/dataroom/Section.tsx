import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

interface SectionProps {
  title: string;
  /** One sentence on how to read what follows. */
  note?: ReactNode;
  /** Where the full picture is. */
  link?: { to: string; label: string };
  /** Something to do here, in place of a link. */
  action?: { label: string; onClick: () => void };
  className?: string;
  children: ReactNode;
}

const BESIDE_TITLE = '-my-2.5 inline-flex min-h-11 shrink-0 items-center gap-0.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground';

export function Section({ title, note, link, action, className, children }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={className}>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id={id} className="text-xl font-bold">{title}</h2>
          {note && <p className="type-supporting mt-0.5 text-pretty">{note}</p>}
        </div>
        {link && <Link to={link.to} className={BESIDE_TITLE}>{link.label}<ChevronRight className="h-4 w-4" aria-hidden /></Link>}
        {action && <button type="button" onClick={action.onClick} className={BESIDE_TITLE}>{action.label}</button>}
      </div>
      {children}
    </section>
  );
}

/** Sections one below the other on a phone and side by side on a desktop. */
export const Columns = ({ children }: { children: ReactNode }) => <div className="grid gap-10 lg:grid-cols-2 lg:items-start">{children}</div>;
