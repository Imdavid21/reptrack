import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

const SECTIONS = [
  { label: 'Overview', path: '/app/dataroom' },
  { label: 'Body', path: '/app/dataroom/body' },
  { label: 'Training', path: '/app/dataroom/training' },
  { label: 'Records', path: '/app/dataroom/records' },
  { label: 'Food', path: '/app/dataroom/nutrition' },
  { label: 'Recovery', path: '/app/dataroom/recovery' },
  { label: 'Activity', path: '/app/dataroom/activity' },
  { label: 'History', path: '/app/dataroom/history' },
  { label: 'Patterns', path: '/app/dataroom/explore' },
  { label: 'Lab', path: '/app/dataroom/lab' },
] as const;

export function DataroomSubnav() {
  const { pathname } = useLocation();
  const rail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = rail.current, active = row?.querySelector<HTMLElement>('[aria-current="page"]');
    // Sideways only. `scrollIntoView` would also move the page, which has just opened at its top.
    if (row && active) row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    // The page's own padding, which holds the phone's status bar, counts towards the sticky offset. Taking it off lets the
    // bar cover the strip behind the status bar once it is stuck.
    <nav aria-label="Dataroom sections" className="sticky top-[calc(-1*env(safe-area-inset-top))] z-30 -mx-4 mb-5 mt-[calc(-1*env(safe-area-inset-top))] border-b border-border bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur sm:-mx-5 md:-mx-6">
      <div ref={rail} className="relative mx-auto flex max-w-[1064px] overflow-x-auto overscroll-x-contain px-1.5 [mask-image:linear-gradient(to_right,transparent,black_20px,black_calc(100%-36px),transparent)] [scrollbar-width:none] sm:px-2.5 md:px-3.5 lg:justify-between lg:px-0 lg:[mask-image:none] [&::-webkit-scrollbar]:hidden">
        {SECTIONS.map(({ label, path }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/app/dataroom'}
            className={({ isActive }) => cn(
              'relative flex min-h-11 shrink-0 items-center px-2.5 text-sm font-semibold transition-colors',
              isActive ? 'text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
