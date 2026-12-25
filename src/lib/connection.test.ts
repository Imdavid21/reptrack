import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadState, needConnection } from './connection';

afterEach(() => vi.restoreAllMocks());

describe('needConnection', () => {
  it('stops a change that would wait in silence', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(needConnection).toThrow('No connection');
    online.mockReturnValue(true);
    expect(needConnection).not.toThrow();
  });
});

describe('loadState', () => {
  const loaded = { data: [], error: null, fetchStatus: 'idle' }, loading = { data: undefined, error: null, fetchStatus: 'fetching' };
  const failure = new Error('refused');

  it('loads until everything is there', () => {
    expect(loadState(loaded, loading)).toEqual({ isLoading: true, error: null });
    expect(loadState(loaded, loaded)).toEqual({ isLoading: false, error: null });
    // Not started yet, because the account is not known.
    expect(loadState({ ...loading, fetchStatus: 'idle' }).isLoading).toBe(true);
  });
  it('reports a failure instead of loading on', () => {
    expect(loadState(loading, { data: undefined, error: failure, fetchStatus: 'idle' })).toEqual({ isLoading: false, error: failure });
  });
  it('treats waiting for a connection as a failure', () => {
    expect(loadState({ ...loading, fetchStatus: 'paused' })).toMatchObject({ isLoading: false, error: { message: 'No connection' } });
  });
  it('keeps what was loaded before when loading it again fails or waits', () => {
    expect(loadState({ ...loaded, error: failure }, { ...loaded, fetchStatus: 'paused' })).toEqual({ isLoading: false, error: null });
  });
});
