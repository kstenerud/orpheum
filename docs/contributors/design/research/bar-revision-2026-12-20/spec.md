# The bar, revised: rulings

> The owner's package of 2026-12-20, as written; recorded as
> [D766](../../../decisions/working-notes.md#d766--the-bar-revised-four-parts-a--that-empties-it-on-every-device-icon-transport-that-plays-in-place-and-one-pill-amending-d752-d753-2-d763-and-d764),
> with the settlements and the owner's answers to the fit report.

The owner's decisions for the bar of what plays, numbered `B<n>` so that they do not collide with
the revamp's `R<n>`. Each was settled against the mockups, kept in the operations repository at
`orpheum-ops/design/bar-revision-2026-12-20/` as their made-up titles keep them out of this one (a
"note" is a numbered note on a mockup's right-hand side). Do not reopen them in the build; where
one cannot be built as written, stop and ask the owner. Never pick a reading of your own.

"Bar" is `NowPlaying` (`now-playing-bar.tsx`, `now-playing-idle.tsx`, `now-playing-chips.tsx`,
`now-playing.css`) in every state it has: cast, hosting, guest, picture-in-picture, idle.

## Why

On main the bar (D752, D763) has three problems the owner named:

1. **It can never be emptied.** With nothing playing it shows the last thing played (D763), so a
   title someone would rather not leave on screen is always there.
2. **It blurs what is playing.** The idle bar's labelled Play and the playing bar's transport look
   alike, so "is this playing?" is unclear at a glance.
3. **It is tall on a phone.** Two rows under the browser's own bars, and the first row's Play button
   cuts the title short.

## Layout

- **B1. Four parts, always in this order:** × · what is playing · the transport · the pill. Each
  keeps its place whatever plays. Mockup 1, notes 1–4.
- **B2. Desktop: one row, 64 px.** × at the far left; poster, title and times next to it; the
  transport **centred on the browser window** (not on the space left over, and not on the bar
  beside the rail), so it never moves with the title's length; the pill at the right edge. The
  title ends in "…" before it reaches the transport. Mockup 1, note 3.
- **B3. Phone: two rows, the spill before the buttons.** Row 1: ×, poster, title and times, the
  title running the full width. Row 2: the transport at the left, then Talk (B10) and the pill at
  the right. The transport stays left-aligned on the phone, not centred (it would overlap the
  pill at 390 px). Sizes as D752 §3: buttons drawn 36 px, pill 30–32 px, each pressed over 44 px.
  Mockup 2, notes 9–10.
- **B4. What is playing is two lines and one button.** Title on top; below it
  "‹where it is› / ‹length› · Ends ‹clock time›". While paused, Ends moves on with the clock.
  Poster, title and times are **one** press target, which opens the play page (the remote while it
  is cast), as the Opener does today. Notes 2 and 9.

## The transport

- **B5. Icon buttons only, play or pause by state.** No labelled "Play" on the bar in any state,
  the idle bar included: the title page owns the labelled Play. Mockup 1, note 3.
- **B6. Per kind:** an episode (or a track) shows ⏮ ▶/⏸ ⏭. A film shows ▶/⏸ alone; it has no
  previous or next, and the slots are hidden, not greyed. On the last episode ⏭ is hidden; on the
  first, ⏮ is hidden. The back and forward 10 s buttons leave the bar (they stay in the player and
  the pad). Note 5.
- **B7. The transport never changes page.** It acts where the film plays.
  - ▶, ⏮ and ⏭ open picture-in-picture, and only for an item with video. Audio alone opens
    nothing.
  - ⏸ only pauses. It never opens picture-in-picture.
  - While cast, the picture is on the TV, so nothing opens here.
  - **Closing picture-in-picture pauses**, except in Watch Together, where the shared session plays
    on and only this device's window goes.
- **B8. A guest without Can control sees no transport at all** (hidden, not greyed), as R15 and
  R24 already say. Note 7.

## The pill

- **B9. One pill: "On ‹screen› · Alone" or "On ‹screen› · Together".** It replaces the two chips.
  ‹screen› is "This device", or the cast screen's name ("Living room"); while handing over it
  reads "→ Living room…". Grey at the default (this device, alone); **status blue** when the film
  is live beyond this screen, on another screen or with other people (D740 §2's roles stand). A
  long screen name ends in "…". It opens the session sheet at its top. Notes 4, 6.
- **B10. Talk stays, left of the pill,** whenever anyone else is in the session, as on main. On the
  phone it sits in row 2 between the transport and the pill.

## Closing: ×

- **B11. × closes what is playing and empties the bar.** The place is saved for Continue watching.
  What it does depends on the state: *A guest never meets it, and on a phone it stands at the left, by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67) (P11, P16).*

  | State | × does |
  | --- | --- |
  | Playing or paused here, alone (picture-in-picture included) | Stops it, closes any picture-in-picture window |
  | Cast, alone | Stops the cast: the TV stops too |
  | The idle bar's last thing played (D763) | Hides it (B13) |
  | A guest in Watch Together | Leaves the session (R25's Leave); the others keep watching |
  | The host of Watch Together with others in it | Asks first (B12) |

- **B12. The host is asked, nobody else.** "Stop for everyone?" / "‹names› are watching with you.
  Closing stops the film for all ‹n› of you and ends the session." / [Keep watching]
  [Stop for everyone]. The stop is a red outline (D740 §2: red for acts that end something for
  others); Keep watching is the safe choice and closes the question. A dialog on desktop, a bottom
  sheet on the phone. It is R25's End for everyone with the host's own film stopped as well.
  Mockup 3, notes 12–14.
- **B13. After ×, only the pill stays,** in a 48 px row on desktop and one 48 px row on the phone,
  so a screen and Watch Together can still be chosen before anything plays. **A hidden last thing
  played stays hidden on every device** until the person plays something again: the server keeps
  the hiding, and Home's `lastPlayed` (D763 §2) is left out while it holds. Playing anything
  brings the full bar back. Note 8, note 11.

## Unchanged

- On the play page of the film the bar plays, the bar is its pill (and Talk) alone, as main does
  (`useIsOnThePlayerOf`): the player's controls are the bar expanded. *Changed by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67): the bar keeps what plays there, with ‹ for × (P1–P3).*
- R13's rule that lit means blue, never salmon. R24's rights on every surface (R90), Media Session
  included.
- D764's Document picture-in-picture window, its bare look, and how its back-to-tab and close are
  told apart. Only what close does changes (B7).
