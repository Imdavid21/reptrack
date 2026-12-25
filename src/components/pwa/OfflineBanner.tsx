import { useLayoutEffect, useRef } from 'react';
import { WifiOff, RefreshCw, CloudOff } from 'lucide-react';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { cn } from '@/lib/utils';

export function OfflineBanner() {
  const { isOnline, pendingCount, isSyncing, processQueue } = useOfflineSync();
  const bar = useRef<HTMLDivElement>(null);
  // Every start and every renewed sign-in looks through the queue. Only a queue with something in it is worth a bar that moves the page.
  const isShown = !isOnline || pendingCount > 0;

  // Pages start below the bar, so it never covers a back button or the Dataroom tabs.
  useLayoutEffect(() => {
    if (!isShown || !bar.current) return;
    const page = document.documentElement;
    const observer = new ResizeObserver(() => page.style.setProperty('--banner-height', `${bar.current?.offsetHeight ?? 0}px`));
    observer.observe(bar.current);
    return () => { observer.disconnect(); page.style.removeProperty('--banner-height'); };
  }, [isShown]);

  if (!isShown) return null;

  return (
    <div
      ref={bar}
      role="status"
      aria-live="polite"
      className={cn(
        'fixed top-0 left-0 right-0 z-50 flex min-h-10 items-center justify-center gap-2 border-b border-border px-4 py-2 text-xs font-medium pt-[calc(0.5rem+env(safe-area-inset-top))]',
        isSyncing ? 'bg-foreground text-background' : 'bg-card text-foreground'
      )}
    >
      {!isOnline ? <>
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Offline. Active workout state stays on this device{pendingCount > 0 ? ` | ${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'} waiting to sync` : ''}.</span>
      </> : isSyncing ? <>
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>Syncing {pendingCount} pending {pendingCount === 1 ? 'change' : 'changes'}…</span>
      </> : <>
        <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{pendingCount} {pendingCount === 1 ? 'change is' : 'changes are'} waiting to sync.</span>
        <button onClick={() => void processQueue()} className="ml-1 min-h-8 font-semibold underline underline-offset-4">Sync now</button>
      </>}
    </div>
  );
}
