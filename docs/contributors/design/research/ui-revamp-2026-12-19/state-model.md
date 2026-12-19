# The session: one state model

Rule R1 in `rulings.md`. This file says what the one store holds, which states it can be in, and
how it moves between them. It describes behaviour, not code: names in `code style` are suggestions
to be fitted to the repo's own naming.

## Why

The audit found "what is playing, where, and with whom" spread over separate stores that each
derive their own view: `useLive`, `PlaybackTarget`, `PlaysWhere`, together-state, the
together-storage memberships, the voice contexts and session-panel-open. Every screen combined them
differently, which is where the dead ends came from (a cast waiting forever, a timeline at 0:00, a
session started without showing it). D740 §1 already asked for "one store of the session's state";
check how far that went before building (PLAYBOOK.md, slice 1) and finish it rather than adding a
second one.

## What it holds

```
session = { film, position, output, company, control }
```

- **film**: what is playing (film, episode or track), with its queue, or nothing.
- **position**: where in it. Owned here, so every view and every hand-over reads the same value.
- **output**: where it plays. `this device`, `another screen ‹id›`, or `handing over to ‹id›`
  (transient, R33).
- **company**: who with. `alone`, `hosting` (with its people and their states, including
  "invited, not here yet"), or `guest of ‹host›`.
- **control**: what this person may do: for a host or someone alone, everything; for a guest, the
  rights the host gave (play, pause, seek, set separately in the API and together by the Can
  control switch, R24).

Every screen reads it. Only the sheet and the Play button write to it (plus the player's own
transport, which writes `position`).

## The states

`output` × `company`. Every cell is allowed.

| output ↓ · company → | Alone | Hosting | Guest |
| --- | --- | --- | --- |
| **This device** | Plain playback. Chips: This device · Alone. | Everyone follows your position. Chips: This device · With N. Talk in the bar. | Watching along. No play, pause or seek unless the host gives Can control; then they appear, and go if it is taken back. |
| **Another screen** | This window is a remote (R44). Position carried over, never reset. | The cast screen is your picture; the group follows you. Both chips lit. | Your own choice (R26). Your screen follows the group; the host controls the film, never where you watch it. |
| **Handing over** | Keeps playing here until the other screen accepts (R33–R35). | Same; the group keeps following the copy playing here. | Same, for the guest's own screen. |

A session with no film is valid: the idle bar (R12) shows the chips, and a host may invite people
before choosing a film (R32).

## Transitions that must hold

Each of these is a test in slice 1, written against the store, not against a screen.

1. **Hand over → accepted.** Output becomes the other screen at the position it had when it
   accepted. Playback here stops only then.
2. **Hand over → 30 s pass.** Output returns to this device, still playing, at the current
   position. The card says the screen didn't answer, with Try again and Pick another (R34).
3. **Hand over → declined.** Same as 2, with "‹screen› said no."
4. **Hand over → Cancel.** Same as 2, with no card.
5. **Stop there (while casting).** Output becomes this device at the cast screen's last position.
6. **First invite link made.** Company becomes hosting with one invited person, at once (R32).
7. **End before anyone joins.** Company returns to alone; nothing else changes.
8. **End for everyone (host).** Company returns to alone; output and position unchanged; the page
   stays (R25).
9. **Leave (guest).** Company returns to alone; the guest keeps their page (R25).
10. **Can control given / taken.** The guest's control changes at once on every surface (R24); a
    notice says it was given.
11. **Back from a solo film on this device.** Picture-in-picture where available, else stop with
    the position saved for Resume (R41). With company or another screen, back leaves the player
    and playback goes on in the bar.
12. **Rename a screen.** Every open list shows the new name at once (R22).
13. **Position never resets.** No transition above may set position to 0 unless the person chose
    "From the start".

## Who writes what

- The Play button sets `film`, and starts it on `output`.
- The sheet's Playing on sets `output`; its Watching with sets `company` and, for a host, each
  guest's `control`.
- The transport (bar, pad, full screen, keys) changes playing/paused and `position`, within
  `control`.
- Nothing else writes the session. A component that needs to know whether someone may do
  something asks the one rights function D740 §1 already names; one that shows a name uses the one
  name function.
