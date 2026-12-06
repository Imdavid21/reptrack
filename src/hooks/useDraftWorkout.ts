import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { WorkoutExercise, Habits } from './useWorkouts';
import { useAuth } from './useAuth';

export interface DraftWorkout {
  day: string;
  dayName: string;
  date: string;
  weekNumber: number;
  exercises: WorkoutExercise[];
  habits: Habits;
  currentExerciseIndex: number;
  currentSetIndex: number;
  step: 'select-day' | 'review' | 'exercises';
  lastSavedAt: string;
  workoutStartTime?: string;
  manualStart?: string;
  manualDuration?: number;
  saveId?: string;
  resumePath?: string;
  elapsedSeconds?: number;
  pausedSeconds?: number;
  pauseStartedAt?: string;
  pauseIntervals?: Array<{ pausedAt: string; resumedAt?: string }>;
  version?: number;
}

type SyncStatus = 'checking' | 'device' | 'synced';
type Conflict = { local: DraftWorkout; cloud: DraftWorkout };

const DRAFT_KEY = 'fittrack_draft_workout';
const CLOSED_KEY = 'fittrack_draft_closed';
const PENDING_CLOSE_KEY = 'fittrack_draft_pending_close';
const MAX_AGE = 7 * 24 * 3_600_000;
const MAX_TOMBSTONES = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const draftStorageKey = (userId: string) => `${DRAFT_KEY}_${userId}`;
const closedKey = (userId: string) => `${CLOSED_KEY}_${userId}`;
const pendingKey = (userId: string) => `${PENDING_CLOSE_KEY}_${userId}`;

const hasSets = (draft: DraftWorkout) => draft.exercises?.some(ex => ex.sets?.some(set => set.completed)) ?? false;
const doneSets = (draft: DraftWorkout) => (draft.exercises ?? []).reduce((sum, ex) => sum + (ex.sets ?? []).filter(set => set.completed).length, 0);
const stamp = (draft: DraftWorkout) => new Date(draft.lastSavedAt).getTime();
const fresh = (draft: DraftWorkout) => {
  const time = stamp(draft);
  return Number.isFinite(time) && time <= Date.now() + 300_000 && Date.now() - time < MAX_AGE;
};

/**
 * Parse a draft date. Date-only strings ("2026-12-05") are local calendar days,
 * but `new Date("2026-12-05")` is UTC midnight, which is the previous day for
 * every account west of UTC and made those drafts vanish from the dashboard.
 */
export function parseDraftDate(value: string | undefined | null): Date {
  if (!value) return new Date();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  return new Date(value);
}

export function draftDateKey(draft: DraftWorkout): string {
  const parsed = parseDraftDate(draft.date);
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function isResumableDraft(draft: DraftWorkout | null | undefined): boolean {
  return !!draft && Array.isArray(draft.exercises) && draft.exercises.length > 0 && draft.step !== 'select-day' && hasSets(draft) && fresh(draft);
}

/**
 * Two copies of the same workout (same save id) are one linear history: the newer
 * copy wins unless it has fewer logged sets, which means sets would be lost.
 * Different save ids are different workouts and always need an explicit choice.
 */
export function recoveryConflict(local: DraftWorkout | null, cloud: DraftWorkout | null): boolean {
  if (!local || !cloud || !isResumableDraft(local) || !isResumableDraft(cloud)) return false;
  if (local.saveId !== cloud.saveId) return true;
  if (JSON.stringify(local.exercises) === JSON.stringify(cloud.exercises)) return false;
  const localTime = stamp(local), cloudTime = stamp(cloud);
  if (localTime === cloudTime) return true;
  const [older, newer] = localTime < cloudTime ? [local, cloud] : [cloud, local];
  return doneSets(older) > doneSets(newer);
}

// ---------------------------------------------------------------------------
// One shared store per tab. Every component that calls useDraftWorkout reads and
// writes the same copy, so a stale instance (dashboard card, update prompt) can
// never overwrite newer progress or resurrect a finished workout on this device.
// ---------------------------------------------------------------------------
interface StoreState { userId: string | null; draft: DraftWorkout | null; cloudDraft: DraftWorkout | null; conflict: Conflict | null; loaded: boolean; syncStatus: SyncStatus }
const EMPTY: StoreState = { userId: null, draft: null, cloudDraft: null, conflict: null, loaded: false, syncStatus: 'checking' };

let state: StoreState = EMPTY;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getSnapshot = () => state;
function setState(patch: Partial<StoreState>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); }

let engineUser: string | null = null;
let generation = 0;
let attached = 0;
let ready = false;
let blocked = false;
let current: DraftWorkout | null = null;
let teardown: (() => void) | null = null;

// One queue per account prevents an older, slower request from overtaking a newer snapshot.
const queues = new Map<string, Promise<void>>();
function enqueue(userId: string, task: () => Promise<void>) {
  const previous = queues.get(userId) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  queues.set(userId, next);
  void next.finally(() => { if (queues.get(userId) === next) queues.delete(userId); }).catch(() => {});
  return next;
}

function readList(key: string): string[] {
  try { const parsed = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : []; } catch { return []; }
}
function writeList(key: string, list: string[]) {
  try { if (list.length) localStorage.setItem(key, JSON.stringify(list.slice(-MAX_TOMBSTONES))); else localStorage.removeItem(key); } catch { /* storage unavailable */ }
}
const isClosed = (userId: string, saveId: string | undefined) => !!saveId && readList(closedKey(userId)).includes(saveId);
function markClosed(userId: string, saveId: string) {
  const closed = readList(closedKey(userId));
  if (!closed.includes(saveId)) writeList(closedKey(userId), [...closed, saveId]);
}
function addPending(userId: string, saveId: string) {
  const pending = readList(pendingKey(userId));
  if (!pending.includes(saveId)) writeList(pendingKey(userId), [...pending, saveId]);
}
function removePending(userId: string, saveId: string) { writeList(pendingKey(userId), readList(pendingKey(userId)).filter(id => id !== saveId)); }

function writeLocal(userId: string, draft: DraftWorkout | null) {
  try {
    if (draft) localStorage.setItem(draftStorageKey(userId), JSON.stringify(draft));
    else localStorage.removeItem(draftStorageKey(userId));
  } catch (error) { console.error('[workout-recovery] device save failed', error); }
}

function readLocal(userId: string): DraftWorkout | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftWorkout;
    if (parsed && Array.isArray(parsed.exercises) && fresh(parsed) && !isClosed(userId, parsed.saveId)) return parsed;
    localStorage.removeItem(draftStorageKey(userId));
  } catch { try { localStorage.removeItem(draftStorageKey(userId)); } catch { /* ignore */ } }
  return null;
}

/** Close the account snapshot for a workout that was finished or discarded. Retried until it succeeds. */
async function closeRemote(userId: string, saveId: string) {
  const previous = queues.get(userId);
  if (previous) await previous.catch(() => {});
  if (!navigator.onLine) return;
  const { error } = await supabase.rpc('close_workout_recovery', { p_save_id: saveId });
  if (error) console.warn('[workout-recovery] account close failed', error.message);
  else removePending(userId, saveId);
}
async function retryPendingCloses(userId: string) {
  for (const saveId of readList(pendingKey(userId))) await closeRemote(userId, saveId);
}

function publish(snapshot: DraftWorkout) {
  const userId = engineUser;
  const saveId = snapshot.saveId;
  if (!userId || !saveId || !ready || blocked || !navigator.onLine || !hasSets(snapshot)) return;
  void enqueue(userId, async () => {
    if (engineUser !== userId || blocked || isClosed(userId, saveId) || current?.saveId !== saveId) return;
    const { error } = await supabase.rpc('save_workout_recovery', {
      p_save_id: saveId, p_snapshot: snapshot as unknown as import('@/integrations/supabase/types').Json, p_saved_at: snapshot.lastSavedAt,
    });
    if (engineUser !== userId) return;
    if (error) { console.warn('[workout-recovery] account save failed', error.message); setState({ syncStatus: 'device' }); }
    else if (current?.lastSavedAt === snapshot.lastSavedAt) setState({ syncStatus: 'synced' });
  });
}

async function initialise(userId: string, gen: number) {
  ready = false;
  blocked = false;
  current = readLocal(userId);
  setState({ userId, draft: current, cloudDraft: null, conflict: null, loaded: false, syncStatus: 'checking' });
  const stale = () => gen !== generation || engineUser !== userId;
  const finish = (syncStatus: SyncStatus) => { ready = true; setState({ loaded: true, syncStatus }); };
  void retryPendingCloses(userId);

  // A workout that already finished must never be reopened from a leftover copy.
  const alreadySaved = async (saveId: string | undefined) => {
    if (!saveId || !UUID.test(saveId)) return false;
    const { data, error } = await supabase.from('workouts').select('id').eq('id', saveId).eq('user_id', userId).limit(1).maybeSingle();
    if (error) { console.warn('[workout-recovery] finish lookup failed', error.message); return false; }
    return !!data;
  };

  if (current && navigator.onLine && await alreadySaved(current.saveId)) {
    if (stale()) return;
    const saveId = current.saveId!;
    markClosed(userId, saveId); addPending(userId, saveId);
    current = null; writeLocal(userId, null);
    setState({ draft: null });
    void closeRemote(userId, saveId);
  }
  if (stale()) return;

  const { data, error } = await supabase.from('workout_recovery_snapshots').select('save_id,snapshot,status').eq('user_id', userId).maybeSingle();
  if (stale()) return;
  if (error) { console.warn('[workout-recovery] account load failed', error.message); finish('device'); return; }
  // Finished or discarded on another device or app (the installed PWA and the browser keep separate storage): the account says it is closed, so this device's copy must go too.
  if (data?.status === 'closed' && current?.saveId && current.saveId === data.save_id) {
    markClosed(userId, current.saveId);
    current = null; writeLocal(userId, null);
    setState({ draft: null });
  }
  const remote = data?.status === 'active' ? data.snapshot as unknown as DraftWorkout : null;
  let cloud = remote && Array.isArray(remote.exercises) && fresh(remote) && remote.saveId === data?.save_id ? remote : null;
  if (cloud?.saveId && (isClosed(userId, cloud.saveId) || await alreadySaved(cloud.saveId))) {
    if (stale()) return;
    markClosed(userId, cloud.saveId); addPending(userId, cloud.saveId);
    void closeRemote(userId, cloud.saveId);
    cloud = null;
  }
  if (stale()) return;

  const latestLocal = current;
  setState({ cloudDraft: cloud });
  if (cloud && latestLocal && recoveryConflict(latestLocal, cloud)) {
    blocked = true;
    setState({ conflict: { local: latestLocal, cloud } });
    finish('device');
    return;
  }
  if (cloud && (!latestLocal || stamp(cloud) > stamp(latestLocal))) {
    current = cloud;
    writeLocal(userId, cloud);
    setState({ draft: cloud });
    finish('synced');
  } else if (latestLocal && cloud && latestLocal.lastSavedAt === cloud.lastSavedAt) finish('synced');
  else finish('device');
  if (latestLocal && current === latestLocal && (!cloud || stamp(latestLocal) > stamp(cloud))) publish(latestLocal);
}

function attachEngine(userId: string) {
  attached += 1;
  if (engineUser !== userId) {
    teardown?.();
    engineUser = userId;
    generation += 1;
    const gen = generation;
    void initialise(userId, gen);

    const flush = () => { if (current && !isClosed(userId, current.saveId)) writeLocal(userId, current); };
    const onVisible = () => { if (document.visibilityState === 'hidden') flush(); else if (current) { publish(current); void retryPendingCloses(userId); } };
    const onOnline = () => { if (current) publish(current); void retryPendingCloses(userId); };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== draftStorageKey(userId) || blocked) return;
      if (event.newValue === null) { if (current) { current = null; setState({ draft: null }); } return; }
      try {
        const incoming = JSON.parse(event.newValue) as DraftWorkout;
        if (fresh(incoming) && !isClosed(userId, incoming.saveId) && (!current || stamp(incoming) > stamp(current))) { current = incoming; setState({ draft: incoming }); }
      } catch { /* ignore unreadable value */ }
    };
    const timer = window.setInterval(flush, 5000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    teardown = () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
    };
  }
  return () => {
    attached -= 1;
    if (attached > 0) return;
    teardown?.(); teardown = null;
    engineUser = null; generation += 1; ready = false; blocked = false; current = null;
    state = EMPTY;
  };
}

function saveDraftFor(userId: string, data: Omit<DraftWorkout, 'lastSavedAt'>) {
  if (engineUser !== userId) return;
  const saveId = data.saveId || current?.saveId || crypto.randomUUID();
  // A finished or discarded workout stays closed, so a late autosave cannot reopen it.
  if (isClosed(userId, saveId)) return;
  const snapshot: DraftWorkout = { ...data, saveId, currentSetIndex: data.currentSetIndex ?? 0, version: 1, lastSavedAt: new Date().toISOString() };
  current = snapshot;
  writeLocal(userId, snapshot);
  setState({ draft: snapshot, syncStatus: 'device' });
  publish(snapshot);
}

async function clearDraftFor(userId: string) {
  if (engineUser !== userId) return;
  const saveId = current?.saveId;
  blocked = false;
  current = null;
  if (saveId) { markClosed(userId, saveId); addPending(userId, saveId); }
  writeLocal(userId, null);
  setState({ draft: null, cloudDraft: null, conflict: null });
  // The account copy may belong to a different save id than this device's (for example after a conflict); close it as well so it cannot return.
  const cloudId = state.cloudDraft?.saveId;
  const extra = cloudId && cloudId !== saveId ? cloudId : null;
  if (extra) { markClosed(userId, extra); addPending(userId, extra); }
  if (saveId) await closeRemote(userId, saveId);
  if (extra) await closeRemote(userId, extra);
}

function chooseDraftFor(userId: string, source: 'device' | 'account') {
  const conflict = state.conflict;
  if (engineUser !== userId || !conflict) return;
  const chosen = source === 'device' ? conflict.local : conflict.cloud;
  blocked = false;
  current = chosen;
  writeLocal(userId, chosen);
  setState({ draft: chosen, cloudDraft: source === 'account' ? chosen : state.cloudDraft, conflict: null, syncStatus: source === 'account' ? 'synced' : 'device' });
  if (source === 'device') publish(chosen);
}

export function useDraftWorkout() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (authLoading || !userId) return;
    return attachEngine(userId);
  }, [userId, authLoading]);

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const mine = !!userId && snapshot.userId === userId;
  const draft = mine ? snapshot.draft : null;

  const saveDraft = useCallback((data: Omit<DraftWorkout, 'lastSavedAt'>) => { if (userId) saveDraftFor(userId, data); }, [userId]);
  const clearDraft = useCallback(async () => { if (userId) await clearDraftFor(userId); }, [userId]);
  const chooseDraft = useCallback((source: 'device' | 'account') => { if (userId) chooseDraftFor(userId, source); }, [userId]);

  return {
    draft,
    cloudDraft: mine ? snapshot.cloudDraft : null,
    conflict: mine ? snapshot.conflict : null,
    chooseDraft,
    syncStatus: mine ? snapshot.syncStatus : 'checking' as SyncStatus,
    resumable: isResumableDraft(draft),
    loaded: authLoading ? false : userId ? mine && snapshot.loaded : true,
    saveDraft,
    clearDraft,
    hasProgress: draft ? hasSets(draft) : false,
  };
}
