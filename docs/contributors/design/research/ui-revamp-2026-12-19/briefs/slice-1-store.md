# Slice 1: one session store

**Goal:** one store holds what plays, where and with whom; today's UI reads it; the stores it
replaces are gone.

- **Rulings:** R1, R5, R22 (rename freshness), R33–R35, and all of `spec/state-model.md`.
- **Mockups:** none; this slice changes no look.
- **Depends on:** slice 0 (ControlSet reads the store's shape).

## Reconcile first

D740 §1 and its plan already asked for "one store of the session's state", and slices of that
plan were built on 2026-12-18. Find what exists, and write in `progress.md` which of these are still
separate and who reads each: `useLive`, `PlaybackTarget`, `PlaysWhere`, together-state, the
together-storage memberships, the voice contexts, session-panel-open. Finish the existing store if
there is one; do not add a second.

## Build

1. The store per `state-model.md`, with `handing over` as a real output state.
2. The 30 s hand-over limit, declined and cancelled paths, all keeping playback here and the
   position (transitions 1–5).
3. The session starting at the first invite link (transition 6), and ending or leaving without
   moving the page (7–9).
4. A rename that reaches every open screen list at once (transition 12). Find why the list goes
   stale today (the audit saw a renamed device keep its old name) and fix the cause.
5. Move today's screens onto the store, unchanged in look.

## Delete

Each store listed above once nothing reads it; the remaining readers' own copies of derived state.

## Tests

One test per transition in `state-model.md` (1–13), against the store. These are behaviour, so
they are written before or with the code, not after the look.

## Done when

Every reader uses the store; the replaced stores are deleted; the transition tests pass;
`make check` passes. Not a design cycle: there is no look to judge, so build and check it as any
change (and the server side of the rename, if any, in a worktree).
