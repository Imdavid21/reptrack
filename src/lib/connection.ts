/**
 * Throws without a connection. A request would otherwise wait for one in silence, and a form could not say that nothing
 * was saved.
 */
export function needConnection(): void {
  if (!navigator.onLine) throw new Error('No connection');
}

interface Loadable { data: unknown; error: Error | null; fetchStatus: string }

/**
 * Whether queries that are all needed are still loading or could not be loaded. What was loaded once stays in use when
 * loading it again fails, and a query that waits for a connection counts as failed: it could wait for hours.
 */
export function loadState(...queries: Loadable[]): { isLoading: boolean; error: Error | null } {
  const missing = queries.filter(query => query.data === undefined);
  const error = missing.find(query => query.error)?.error ?? (missing.some(query => query.fetchStatus === 'paused') ? new Error('No connection') : null);
  return { isLoading: !error && missing.length > 0, error };
}
