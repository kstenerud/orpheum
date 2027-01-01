# Slice: calibrate display

Where it stands: [status.md](../../status.md), row `calibrate-display`.

**Goal.** A person on a television fits Orpheum to what their set shows, one edge at a time, with a
pointer or a remote, and everything the app draws stands inside it from then on.

**Rulings.** C1–C20 ([spec.md](../research/calibrate-display-2026-12-23/spec.md)), with the handoff's INTEGRATE.md, Step 4; built as D814.

**Mockups.** `1-page.png` (the page at 1,920 × 1,080), `2-right-and-too-far.png`,
`3-finding-the-edges.png`, `4-nothing-cut.png`, `5-edges-cut.png`, `6-this-device.png`, kept
privately with the handoff (their made-up titles stay out of this repo).

## Build

The order is a suggestion. Steps 1 to 3 can land first: they change only the default.

1. **The four margins in one module,** beside `magnification.ts` and shaped like it: the kept value,
   its default and range, reading a kept value that is broken or out of range as the default, and
   four custom properties on the root, one for each edge, holding C4's m. Applied where
   `applyMagnificationHere` is, in the client's start and the loader's, before either draws. The
   key goes in `client-keys.ts`. Off a television nothing is set, and nothing changes.
2. **Every place in the table reads those four,** with its own least gap by `max()`:
   - `navigation-television.css`: the rail's width, its inset at the left, `--navigation-edge` split
     into top and bottom, and `--navigation-panel-start`;
   - `now-playing.css`: `--now-playing-television-below` and the `2.5vw` at the right;
   - `app-shell.css`: the television's top and right padding, with `--space-page` split (INTEGRATE.md,
     Step 2);
   - `browse.css`: the alphabet, which is fixed near the screen's right edge;
   - `tokens.css`: `--screen-edge-room-*`, which pop-ups, dialogs and corner notes already use.
   `televisionPageMargin` and the constants these replace go. The posters' width
   (`televisionShares`) follows the right margin and the rail's new width.
3. **The film.** `player-overlay.css`'s padding by `max()`, its offers with it. Its grid centres the
   transport in the padding box, so with unequal sides correct it back to the film's middle (C18), and
   measure `isBackAboveTheTimeline` by what is left. `drawPageCaption` already takes a `marginShare`;
   `subtitles.ts` must pass the television's. That share is of the picture's height, not the page's:
   a wide film with black above and below needs less, or none beyond its 5%.
4. **The page,** at `/this-device/calibrate-display`, beneath This device as `sound-timing` is, in
   `holdsFullScreen`. Its press asks for full screen by `askPageFullScreen`, in the press itself.
   Drawn from four numbers held by the page; Accept alone writes them.
5. **This device's section** (C6), by `isOnTelevision()`, words in `en-devices.ts`.

## Tests

The margins:

- Each edge's value moves what stands at that edge and nothing at the other three.
- Kept, read again at the next start, in the loader and the client alike; nothing kept, a broken value
  and one out of range each give the default.
- Every row of spec.md's table at the default, at 0 and at 4%, within 1 px (browser test). Set the
  four to different values in at least one case, so that a swapped edge fails.
- The rail's and the bar's grounds reach the screen's edges at every setting.
- Seven posters stay seven across at 0 and at 8% on both sides.
- With 5% at the left and 1% at the right, the transport's centre is the film's within 1 px, and
  nothing in the row overlaps.
- Subtitles stand at 5% with a bottom margin of 4% or less, and higher above that; for a wide film,
  by the picture and not the page.
- On a computer and a phone nothing differs from before.

The page:

- Each of the eight buttons moves its own edge, the way it points, one step; the other three stay.
- At 0 no part of the line is on the page and each arrow is whole; at every step the tip stands on
  the margin (browser test).
- No button moves as an edge does, and at 8% on every side no arrow or line touches a button.
- At either end of the range the button is announced as disabled, keeps focus and does nothing.
- Accept keeps all four and goes back; Default changes only the page; Cancel, Escape and leaving full
  screen unasked keep what was there before.
- A click works with no key ever pressed, and focus and OK with no pointer; the arrows reach every
  button from every other.
- A full screen the browser refuses leaves the page working.
- This device shows the section on a television and nowhere else.

`magnification.test.ts` pins `2.5vw`, and `navigation-television.browser.test.tsx` the bar inside the
safe margins (D788): both hold still at the default, so change what they read, not what they expect.

## Done when

- The tests pass, and staging matches the mockups.
- The D-entry is written, the changed rulings are marked, and the ui.md catalogue is current.
- A verification-queue item covers, on the owner's Fire TV in Silk, with its pointer and with spatial
  navigation on, and on the TCL TV in TV Bro:
  1. the page takes the whole screen, with no toolbar over an edge;
  2. the line can be made to go at each edge with the arrow left whole, seen from the couch;
  3. Back, and what it does in each browser;
  4. after Accept, nothing on Home, in the bar, over a film, or in its subtitles is cut off, and on a
     set that cuts nothing off the wide margins are gone;
  5. the margins are still there after the television is restarted.
