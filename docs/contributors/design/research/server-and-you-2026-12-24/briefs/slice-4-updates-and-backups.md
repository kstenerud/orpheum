# Slice 4: updates and backups

**Goal:** one page for upkeep.

- **Rulings:** K45–K48. **Mockup:** `updates`.
- **Depends on:** slice 2.
- **Server work:** `lastCopyFailure` becomes a kind of attention item. Until slice 6 it may go in the
  API's `update` group.
  *Filed 2026-12-24: the check's switch on `/update` exists already; step 1 keeps it.*

## Build

1. `/update`, named Updates and backups, with today's Update page whole (K46) and the check's switch
   with its unanswered state.
2. Backups from System (K47): the last one from the list's newest, Back up now, how often, Backups kept
   with its three settings, the folder, and the copies folder where there is one.
3. The backup with the server's keys is its own row, "Move to another machine", with today's warning.
4. The entry's pill and mark.

## Delete

`SystemBackups` from System; the update check and backup frequency from Settings' short page.

## Watch

The `where` text tells people to copy backups elsewhere. Keep it as advice (K48).

## Tests

Each state of K46 (most exist in `update-page` tests); a failed copy is on the attention page and on
this one; `cross-release.spec.ts` opens `/update` by address and must still pass.
