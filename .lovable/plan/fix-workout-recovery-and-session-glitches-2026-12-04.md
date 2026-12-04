# Fix workout recovery and session glitches

## What you will see

- No surprise workout starts when opening or revisiting Train.
- Home and Train agree on which unfinished workout can be resumed.
- Closing the iPhone app and reopening it returns to the same workout, exercise, and set.
- Finishing or discarding a workout permanently removes its recovery state, including offline.
- Starting another workout without leaving Train still saves and recovers correctly.
- Planned workouts start once with a stable identity instead of competing with an older draft.
- Completion opens only after the workout and its completed sets are safely saved or queued.

## Changes

1. Make draft saving account- and session-aware so stale hook instances cannot resurrect a finished or discarded workout. Clear local recovery immediately, remember closed session IDs, retry account closure after reconnecting, and explicitly reopen persistence for a new workout.
2. Use one resume rule everywhere. Require a valid, fresh draft and explicit resume before entering an active workout; ignore empty or finished drafts consistently.
3. Protect workout identity during startup, sign-in refreshes, late history responses, and planned-workout handoffs. A restored Legs A session cannot be relabeled Push B.
4. Harden finishing: reject zero-set saves centrally, repair incomplete retries instead of accepting a parent workout row as complete, and prevent delayed live-session writes or disappearance-based navigation from causing post-workout glitches.
5. Keep the current design and workout content unchanged. Do not delete or modify the user's existing workouts during development.

## Technical notes

- Consolidate recovery ownership around `useDraftWorkout`, remove incidental draft writers from planned-workout UI, and add session-generation/tombstone safeguards.
- Add cancellation and account-ID guards to `AdaptiveWorkout` initialization; stabilize planned workout IDs and start actions.
- Update `useWorkouts`, offline completion handling, live-session termination, and completion navigation to use an explicit, verified finish result.
- Add focused regression tests for competing draft consumers, second workouts, restart/resume, offline close, delayed initialization, double starts, and incomplete save retries.
- Verify with the existing tests, a clean build, and an installed-iPhone-sized browser flow covering start, set logging, background/reopen, finish/discard, and a second workout.
