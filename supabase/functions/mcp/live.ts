/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Live-session MCP surface: lets an assistant read the workout that is happening
 * right now. Nothing here
 * mutates historical workout rows; the live table is a mirror of the client's
 * in-progress session.
 */
import { categorizeDbError, withRetry } from "./core.ts";

type Client = any;
type Args = Record<string, any>;

async function run<T>(label: string, build: () => any): Promise<T> {
  return await withRetry(label, async () => {
    const { data, error } = await build();
    if (error) {
      const detail = [(error as any).message, (error as any).details].filter(Boolean).join(" | ").slice(0, 200);
      throw new Error(`${categorizeDbError(error)}${detail ? `: ${detail}` : ""}`);
    }
    return data as T;
  });
}

/** Sessions older than 8 hours are treated as abandoned, never as "live". */
const STALE_MS = 8 * 3_600_000;

function isLive(row: Args | null): boolean {
  if (!row || row.status !== "active") return false;
  const updated = Date.parse(row.updated_at ?? row.started_at ?? "");
  return Number.isFinite(updated) ? Date.now() - updated < STALE_MS : true;
}

async function liveRow(db: Client): Promise<Args | null> {
  const rows = await run<any[]>("live_session", () => db.from("live_workout_sessions").select("*").order("updated_at", { ascending: false }).limit(1));
  return rows?.[0] ?? null;
}

const envelope = (data: unknown, summary: unknown, metadata: Args = {}) =>
  ({ start_date: null, end_date: null, timezone: "", data, summary, metadata });

export async function getLiveWorkout(db: Client) {
  const row = await liveRow(db);
  const live = isLive(row);
  if (!live) {
    return envelope(null, { live: false, reason: row ? "no active session" : "no session recorded" }, { stale_session: !!row });
  }
  const exercises = Array.isArray(row!.exercises) ? row!.exercises : [];
  return envelope({
    session_id: row!.id,
    date: row!.date,
    workout_name: row!.day_name ?? row!.day,
    status: row!.status,
    started_at: row!.started_at,
    elapsed_minutes: Math.round((row!.elapsed_seconds || 0) / 60),
    current_exercise: row!.current_exercise,
    current_exercise_index: row!.current_exercise_index,
    current_set_index: row!.current_set_index,
    completed_sets: row!.completed_sets,
    total_sets: row!.total_sets,
    total_volume: row!.total_volume,
    exercises,
  }, {
    live: true,
    progress_percent: row!.total_sets ? Math.round((row!.completed_sets / row!.total_sets) * 100) : 0,
  }, { updated_at: row!.updated_at });
}
