/** What a Dataroom page shows when it has no log to show. */
export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="surface-card p-5">
      <h2 className="text-lg font-bold">Your log could not be loaded</h2>
      <p className="type-supporting mt-1">Check the connection, then try again.</p>
      <button type="button" onClick={onRetry} className="btn-brutalist mt-4">Try again</button>
    </div>
  );
}

export function NothingLogged({ children }: { children: string }) {
  return (
    <div className="surface-card p-5">
      <h2 className="text-lg font-bold">Nothing logged yet</h2>
      <p className="type-supporting mt-1">{children}</p>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading your log" className="animate-pulse">
      <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map(i => <div key={i} className="h-20 rounded-2xl bg-muted" />)}</div>
      <div className="mt-6 h-52 rounded-2xl bg-muted/70" />
      <div className="mt-8 h-6 w-32 rounded-lg bg-muted" />
      <div className="mt-3 h-64 rounded-2xl bg-muted/70" />
    </div>
  );
}
