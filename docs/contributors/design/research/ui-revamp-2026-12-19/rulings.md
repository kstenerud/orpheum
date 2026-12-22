# Rulings

The owner's settled decisions for this revamp, each numbered `R<n>` so that briefs, the playbook
and the decision log can point at one. They were settled one by one against the mockups in
`../mockups/`, and the owner does not want them reopened in the build. Where one is unclear or
cannot be built as written, say so and ask (PLAYBOOK.md, "When the spec and the code disagree");
never pick a reading of your own.

A "row" is a row of the mockups (`../mockups/row-<letter>.png`), and a "note" is a numbered note
on that row's right-hand side.

## The five rules everything follows

- **R1. One session object.** What is playing, where, and with whom is one thing: where it plays ×
  who is watching. Casting and Watch Together are two fields of the same object, not two
  features. See `state-model.md`.
- **R2. The bar is always there.** On every screen, the player included. The player's controls are
  the bar, expanded. With nothing playing it shrinks to its two chips (R12). It is hidden only in
  full screen while the film plays (R50, R54). *Its idle form is replaced by [D766](../../../decisions/working-notes.md#d766--the-bar-revised-four-parts-a--that-empties-it-on-every-device-icon-transport-that-plays-in-place-and-one-pill-amending-d752-d753-2-d763-and-d764): after × the
  bar is the pill alone (B13).*
- **R3. One way to each thing.** The two chips open one sheet. No pop-up, dialog or menu
  duplicates any part of it.
- **R4. Cut to the audience.** Viewers see films. Admins see the server. Developers see
  diagnostics, and only when they ask.
- **R5. No dead ends.** Every waiting state has a time limit, a hint and a way back. Ending
  something leaves you where you were.

## The bar (rows A, D, E)

> **R10–R15 are replaced by [D766](../../../decisions/working-notes.md#d766--the-bar-revised-four-parts-a--that-empties-it-on-every-device-icon-transport-that-plays-in-place-and-one-pill-amending-d752-d753-2-d763-and-d764)** (the bar, revised, 2026-12-20), R11's back and forward
> 10 s buttons among them. Kept here as what the revamp built.

- **R10. Layout.** Left: poster, title, time; pressing it goes back to the film. Middle: the
  transport (R11). Right: the two chips, then Talk when anyone else is in the session.
- **R11. The bar's buttons.** Pause on every bar. Next whenever there is a queue (episodes,
  music). On desktop also: back 10 s and forward 10 s for films and episodes; previous for music.
  On the last episode, next is hidden, not greyed. No previous episode on the bar. Phone: pause,
  plus next when there is a queue; nothing else.
- **R12. The idle bar.** With nothing playing, the bar is the two chips alone, 48 px tall, no
  poster, title or transport. The chips sit exactly where they sit while playing. On the phone it
  is one thin row above the tabs; when a film starts, a film row grows above it and the chips do
  not move.
- **R13. The chips read the state aloud.** The output chip names where it plays ("This device",
  "Living room", "→ Living room…" while handing over). The company chip names who ("Alone",
  "With 2", "Invited · waiting", "With ‹host›" for a guest). Both light in status blue when
  not at the default, since either way the film is live beyond this screen (D740 §2's colour
  roles stand; salmon stays for the next thing to do). The mockups draw the lit company chip in
  salmon: build it blue. Either chip opens the sheet scrolled to its own section.
- **R14. Phone bar.** Film row on top, chip row below. The chips are real buttons, not details
  under the title. Pressing the film row opens the full-screen player.
- **R15. Same buttons when casting.** They act on the cast screen. In Watch Together, a guest
  without Can control (R24) sees none of them.

## The sheet (row B)

- **R20. One surface, two sections.** "Playing on" and "Watching with". A side sheet on desktop, a
  bottom sheet on phone. Closing it returns to the page you were on. It replaces every Play-on
  pop-up, the Watch Together pop-up, the invite dialog chain, the session panel, and `/cast-ready`
  and `/together` as destinations.
- **R21. Playing on** is one radio list of any kind of screen: Orpheum browsers and apps,
  Chromecast, AirPlay. Each row shows its name and when it was last seen. "Stop there" on the
  screen being cast to brings the picture back here at the same second.
- **R22. Naming screens, from the sender.** A screen is never named on the TV (no typing with a
  d-pad). The first time a cast to a new screen is accepted, the sender asks "Name this screen"
  with a filled-in suggestion that can be skipped. Every row has Rename… in its ⋮. Rows with the
  same name show when each was last used. A rename shows in every open picker at once (today's
  stale list is a bug to fix). Screens that report a name of their own (Chromecast, AirPlay) keep
  it; the prompt is only for those that don't.
- **R23. Watching with** shows each person's real state: host, watching, talking, invited and not
  here yet. Invite opens inline in the same sheet: a name, then the link with a QR code. Your mic
  and the Voices ↔ Film balance (R60) are here.
- **R24. Can control.** The host has one Can control switch per guest. It starts off at every join,
  whatever the host gave before: nothing is remembered between invites (amends D740 §3, which
  started a guest at the host's last-given rights). The host can flip it at any time. Play, pause and seek stay separate rights in the API;
  the switch sets them all at once. A guest without it has no playback controls at all, hidden
  rather than greyed, on every surface (bar, pad, full screen, lock screen, notification). When
  the right is given they appear with "You can now control playback"; when it is taken they go.
  The server enforces it.
- **R25. One ending per role.** Host: End for everyone, behind a confirm. Guest: Leave, never End.
  "Stop the film for everyone" is gone; that is just pause. Ending or leaving keeps you on the
  page you are on; nothing jumps to Home.
- **R26. A guest's screen is their own.** Where and how a guest watches is up to them alone. Their
  Playing on lists This phone, then the screens they can reach: Chromecast or AirPlay after joining
  by link, plus their own Orpheum screens once signed in. The host sees and controls none of it.
  While a guest's TV plays, the guest's phone is its remote.

## Starting and handing over (rows C, D, F)

- **R30. One Play button.** Every poster opens the title page, except Continue watching and Next
  Up, which play on one click (D188 stands). The title page has one button, "Play" or "Resume at
  ‹time›", with "From the start" beside it. No split button, and no label that changes with Watch
  Together. **On the page of the film playing now, the button opens it**: "Open
  remote" while it is cast, "Open player" while it plays here, with "From the start" beside it
  restarting it wherever it plays (extends D743 §1 to playing here). The card's ⋮ on Continue watching and Next Up adds "Go to title" beside Hide.
- **R31. Play goes where the output chip says.** Choosing a screen while idle is remembered, and
  the button then says where: "Play on Living room". Plain "Play" means this device.
- **R32. Watch Together starts at the first link.** The session exists from the moment the first
  invite link is made, and shows at once: the company chip reads "Invited · waiting". End cancels
  it before anyone joins. No more silent start.
- **R33. Handing over keeps playing here.** While another screen is asked to take the film, it
  keeps playing on this one. The waiting note says which screen, what to press ("Press OK on the
  Living room screen's remote"), where it will pick up, and counts down 30 s, with Cancel.
- **R34. Every wait ends.** No answer in 30 s: "‹screen› didn't answer. It may be asleep or on
  another app. You're still watching here." with Try again and Pick another. Declined: "‹screen›
  said no." on the same card.
- **R35. No state ever drops you at 0:00.** The position carries over every hand-over, cancel,
  stop and failure.

## The player (rows C, F, G)

- **R40. The player's controls are the bar, expanded.** The same chips, plus Audio & subtitles,
  Settings and full screen. No separate Play-on or Watch Together buttons. The desktop player is
  full window.
- **R41. One way out.** One back arrow (←). The breadcrumb and "Back to…" go. A solo film on this
  device goes into picture-in-picture where the platform has it (native apps; desktop browsers
  with the PiP API) and the bar shows it playing; pressing the PiP window or the bar returns to the
  player. Where there is no PiP, the film stops with its place kept for Resume. Never audio-only.
  Casting, Watch Together and music keep playing in the bar. *Its ← moves into the bar, or the bottom row in full screen, by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67) (P2, P4, P6–P8).*
- **R42. The phone player has one fixed layout**, the same with mouse or touch: picture, title,
  timeline, the pad, then the chip row. No flip between layouts, no horizontal overflow. *Changed by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67): no title above the timeline, and the controls are a panel at the bottom (P4, P12, P13).*
- **R43. The pad (the remote).** It holds every control: previous and next (episode or track), the
  10 s skips, pause, and volume. A button shows only where it can act: for a film the top row is
  empty; on the last episode next is gone. The volume row is the cast screen's and shows only when
  that screen reports a level. The bar shows a subset of the pad in the same order with the same
  icons.
- **R44. While casting the player is a remote**, with the pad, the chip row, Audio & subtitles and
  Settings. The old Together and Cast signs and "How it plays" are gone. While waiting for a
  screen to accept, the waiting note replaces the pad and the picture keeps playing on the phone.
- **R45. A guest without control** keeps volume (their own screen's level is theirs) and a
  view-only timeline; pause, seek and next are hidden.

## Full screen (row G)

- **R50. No second set of controls.** Full screen shows the bar over the picture: the same
  controls, order, icons and sizes as the player's bar, plus exit full screen where full screen
  was.
- **R51. Two exits, one meaning each.** Esc or the exit icon returns to the full-window player. ←
  leaves the player, as everywhere (R41).
- **R52. One time.** "Ends at" is no longer its own line; hovering the time shows it. *Changed by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67): Ends is always shown, once (P10).*
- **R53. Volume on a computer without touch** is a speaker button whose slider opens on hover; in
  full screen nothing else sets it.
- **R54. Hiding.** The controls hide 3 s after the last move while playing. **Paused, they stay.**
  They never hide while a menu is open or the timeline is held. *This reverses D701's "a pause
  shows no overlay" (see INTEGRATE.md).*
- **R55. No full screen while casting.** The button is hidden; this screen is the remote.
- **R56. Offers** (Skip intro, Up next, Still watching?) sit bottom-right, above where the control
  row would be, and show while everything else is hidden. Today they sit top-right. *Upright, they stand in the picture's corner by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67) (P21). Over the film, they sit top-right again by [D794](../../../decisions/working-notes.md#d794--an-offer-sits-at-the-films-top-right-amending-r56).*
- **R57. Who is talking.** In Watch Together a small face shows top-right while someone speaks,
  even with the controls hidden, then fades. Nothing else of the session shows over the film. *Top-left instead by [D796](../../../decisions/working-notes.md#d796--the-talking-face-sits-at-the-films-top-left-the-times-on-the-way-backs-posters-foot-and-a-series-people-folded-amending-r57-and-d791-2).*
- **R58. Phone full screen.** Landscape is full screen. The pad moves onto the picture: ← and
  title top-left; previous, skips, play and next in the middle; timeline and chip row at the
  bottom. Double-tapping a side still seeks 10 s. Turning the phone upright leaves full screen. *Changed by [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67): ← and the title stand above the timeline, level with the times (P8).*
- **R59. Readable over any picture.** While the controls show, the picture dims (40% on a phone,
  25% on a computer) under taller top and bottom shades; bare icons and text carry a soft shadow;
  the timeline's unplayed track is solid grey. Offers and the talking face bring their own dark
  backing, since nothing dims while the controls are hidden. Values in `components.md`.

## Sound, menus and quality

- **R60. Sound balance.** The app balances; the person gets one control. Voices are levelled on
  arrival by a slow automatic gain to one target loudness, with a cap on boost. Films are evened
  out by loudness measured once at scan time. The film dips a few dB while anyone talks and returns
  about half a second after; less or none while casting, where the TV's volume is set over the
  network. One slider, Voices ↔ Film, in Watching with, each person's own. Per-person volume moves
  to that person's ⋮ as Adjust volume (an offset from their levelled level), with Reset.
- **R61. Player menus: two buttons.** A speech bubble opens Audio & subtitles in one tap, two lists
  (audio tracks; subtitles with Off and Find subtitles…). Subtitle timing shows only while a
  subtitle is on: Earlier / Later in 0.1 s steps that repeat when held, the offset, Reset, saved
  for that file; optionally "Sync to this line". ⚙ Settings is a short list whose rows show their
  value and open their own page: Quality; Sound, with two switches, Even out loud scenes and Clear
  voices (hidden where unavailable). Levelling between films is always on.
- **R62. Gone from the player:** Start over (the timeline and the title page do it) and the
  per-file audio offset. The per-device audio offset moves to device settings as Audio delay. All
  player settings are each person's own; while casting they control the cast screen.
- **R63. Quality: two defaults.** Unlimited networks (Full) and Limited networks (Data saver, shown
  with GB an hour). Limited means mobile data, Wi-Fi the phone marks as limited, or the "This
  network is limited" switch on the player's Quality page. The row says what plays and why: "Auto
  · 720p · limited network". Browsers cannot see network limits, so there the switch is remembered
  by the public address the server sees, shown as "Remembered for this network · Forget". The
  defaults live in device settings beside Audio delay.

## Audience

- **R70. Viewers never see codecs, paths or error text.** The title page shows the synopsis, the
  top 8 of the cast, and "All cast and crew"; file details move to an admin-only ⋮. No "may be
  identified incorrectly" badge for viewers. "How it plays", Mb/s and raw microphone errors are
  gone from viewer surfaces. Errors are plain words with one action ("Try again", "Play here
  instead").
- **R71. Admins:** one "Server" entry in the rail, with its badge; everything admin lives under it.
  Fix identification and file information come from the title page's ⋮, for admins only.
- **R72. Developers:** the debug switch moves to Server › Developer, admin-only and per device.
  When on, its tools (Mb/s overlay, cast log, drop-connection tools, the Together roster) live in
  one Debug drawer, never inline.

## Navigation

- **R80. Desktop rail:** Home · Search · each favourite library (up to 5, the rest under
  Libraries) · Libraries; at the bottom You and, for admins, Server with its badge. The rail stays
  on the title page; the player is full window with the bar as its controls.
- **R81. Phone tabs:** Home · Search · Libraries · You. Other libraries live under Libraries. Server
  is inside You for admins. The bar sits above the tabs.
- **R82. You** holds the account, this device, sound timing and switch user. (Splitting today's
  Manage › Account into You / This device / Server is part of the deferred account work; for now,
  only its place in navigation changes.)

## Everywhere, not only the browser

- **R90. One control set per media type.** The controls are decided once for film, episode and
  music, and every surface shows a view of that set: bar, pad, full screen, and on the native apps
  the lock screen, notification, Control Center, headphones and car. Rights (R24) apply on all of
  them.
- **R91. Native apps** (when built) follow the same rulings: hardware volume keys drive the cast
  screen's level; invite links open the app where it is installed; Copy link becomes the share
  sheet; echo cancelling and levelling run without call mode taking over the film. Not built in
  this revamp; recorded so the web build does not close those doors.
