# Slice 2: the bar everywhere, and the player as the bar expanded

**Goal:** one bar on every route, idle or playing; the player's controls are that bar; handing
over keeps playing.

- **Rulings:** R2, R5, R10–R15, R30 (Continue watching and Next Up only; the title page comes in
  slice 7), R31, R33–R35, R40–R45, R90.
- **Mockups:** rows A, C, D, E, F.
- **Depends on:** slices 0 and 1.

## Build

1. NowPlayingBar on every route, the player included; idle form with nothing playing.
2. The desktop player full window, its controls the bar plus Audio & subtitles, Settings and
   full screen (the menus' contents stay as they are until slice 5).
3. The phone player's one fixed layout (R42) and the remote (R43–R45), both drawing the Pad.
4. One back arrow with the PiP rule (R41); where the platform has no PiP, stop and keep the place.
5. The hand-over note in the player and in place of the pad (R33, R44), with its no-answer and
   declined cards (R34).
6. "Play on ‹screen›" when a screen was picked while idle (R31).
7. Register the ControlSet with the browser's Media Session, so the lock screen and notification
   follow the same set and rights (R90).

## Delete

The compact phone bar; "Back to video"; the player's breadcrumb and "Back to…"; the player's own
Play-on and Watch Together buttons and signs; "How it plays" on the remote; `PageHasTopBarContext`
and the branch that reads it; the separate guest-only controls, if any survived D740.

## Tests

- The bar is present on every route (a route table test).
- Back from a solo film: PiP where the API exists, stop with position saved where it does not.
- The phone player keeps one layout under mouse and touch at 360 px.
- Hand-over: playing here during the wait; 30 s, declined and Cancel each leave it playing here at
  the right position.
- A guest without Can control has no transport anywhere, including Media Session actions.

## Done when

Rows A, C, D, E and F can be reproduced on staging, desktop and phone, and everything under Delete
is gone.
