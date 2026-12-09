> **ABOUTME:** An audit of the web client (2026-12-09) for values read as a page draws that change
> with no redraw, which the React Compiler (D650) now keeps stale: what was found, fixed and left.

# Reads the React Compiler keeps stale (2026-12-09)

- **Status:** The four findings a person would see are fixed on `main`. The rest are listed below
  and in the plan
  ([Next batch](../plans/navigation-and-widgets-answers-2026-10-27.md#next-batch-the-draw-time-reads-the-compiler-audit-left-found-2026-12-09)).

## Why

Since D650 the React Compiler keeps what a component or hook works out as it draws, for as long
as the values it was worked out from are the same ones. A read of something that changes with no
new prop or state (the clock, an element, a kept object's fields, storage, a module's cache) is
then kept from the first drawing. D650 §3 forbids such reads, and no lint can find them inside a
called function. Two were found by failing tests as the compiler was turned on. This audit looked
for the rest.

## How

An agent built every one of the 723 non-test source files of `web/apps/web/src` and
`web/apps/cast-receiver/src` with the compiler itself and read the checks it generated, so each
finding names the values the kept result is really keyed on. It then searched each kept block for
reads of elements, globals, clocks, storage, module-level bindings and methods of the client's
own classes, and judged each hit by hand. Methods with common names (`get`, `has`, `subscribe`)
were followed only for `Remembered` and the tab's answers, so the audit is not proof of absence.

Thirteen files the compiler declines to build are left as they were written and are safe:
`use-pages.ts`, `use-resource.ts`, `use-request.ts`, `watched-mark.tsx`, `warm-on-press.ts`,
`update-read.ts`, `too-slow-at-lowest.ts`, `seek-ahead.ts`, `link-wait-bar.ts`, `home-read.ts`,
`film-waiting.ts`, `file-retire.ts` and `discovery-reach.ts`. They read refs as they draw, by
design (the hand-rolled stores, D648), and making them compile would buy little.

## Fixed

Each by a commit on `main` with a test that fails without it.

1. **"Ends at" on a paused film** kept the time it had when the film paused, on the overlay, the
   page's controls and a cast's remote. The clock is now read in an effect (`ends-at.ts`).
2. **A title or series page loading again** (a change of season in a fresh tab) showed
   "Loading…" where it showed the page before: `useRemembered` kept "nothing remembered" from
   its first drawing. It now keeps the last value as state.
3. **The sound-on pill and corner notes of a session or a cast** stood under the film, not on
   it, where the kept video was placed in its stage after they drew. The stage is now found by a
   hook that looks again as the page's elements change (`useFilmsStageAround`).
4. **The frame-timing note** (found before the audit) restarted its sample at each redraw.

## Left

None of these is known to show a person anything wrong. Each still breaks D650 §3 and should
become state or an effect's read, with a test.

| Where | What is read as it draws | When it could be stale |
| --- | --- | --- |
| `cast-devices-open.ts`, `useDevicesOpen` | the tab's held list of devices | the menu open since before the list was held, then a failed read while reconnecting: no reach found, since a new device changes the ids it is keyed on |
| `play-up.tsx`, `OpeningTop` | the tab's held title | a player opened with no title held never gains its top from a later read; it is meant to be read once as the page opens |
| `rail-letters.ts`, `useRailLetters` | the lists kept for the tab | the letter rail a beat late; the list reports its own letters after |
| `player-overlay.tsx`, `card-menu-hint.ts` | whether the pointer is coarse, the input mode | a device that changes its pointer while the page is open |
| `card-menu-hint.ts` | storage, for whether the hint is due | the hint stays one change of focus longer |
| `timeline.tsx`, `TimeUnderPointer` | the window's width | the picture under a resting pointer keeps its size through a resize |
| `cast-frame-sheets.ts` | an image's loaded width | none seen: its load also sets state |
| `loader-at-client-origin.tsx` | the address and storage, through `startAtClient` | it now runs once for each value, not at each drawing |

Reads of a link's rights from the connection's snapshot (`together-viewer-following.ts`,
`together-guest-controls.tsx`, `together-viewer.tsx`) are kept for the same connection. They are
right while a link's rights never change and a film is on only after the welcome that gives
them, which is so today.

Whether the page is on a television (`isOnTelevision` and the input mode's words) is kept once
for each drawing in fourteen places. A device's user agent does not change, so nothing shows.
