# Slice 4: full screen

**Goal:** full screen is the bar over the picture, readable over any frame, and never a second
set of controls.

- **Rulings:** R50–R59; the values in `components.md` "Full screen, over the picture".
- **Mockups:** row G (all five frames, including the two over pure white).
- **Depends on:** slices 0 and 2.

## Conflict to settle before building

R54 keeps the controls up while paused. D701 says a pause shows no overlay, and D712 amends it.
INTEGRATE.md records the new decision superseding that part; check it is recorded before this slice
starts.

## Build

1. The bar's over-the-picture variant on desktop, with exit full screen in the place of full
   screen; ← and Esc per R51.
2. Hiding: 3 s after the last move while playing; stays while paused, while a menu is open, while
   the timeline is held.
3. "Ends at" on hover of the time (R52); the speaker button with hover slider where there is no
   touch (R53).
4. Offers moved bottom-right with their own backing (R56); the talking face top-right (R57).
5. Phone landscape full screen with the pad on the picture (R58); guest without control sees an
   empty middle and a view-only timeline.
6. The dim, shades, shadows and solid track (R59).
7. No full screen button while casting (R55).

## Delete

The old full-screen rows: the "Ends at" line, the offers' top-right position, the full-screen
button row with its own Together and Cast signs.

## Tests

- Hiding rules (playing, paused, menu open, timeline held).
- R51's two exits go to different places.
- No full screen control while casting.
- A screenshot test over an all-white frame where the repo has screenshot tests; otherwise a
  verification-queue item for the owner to check on a phone and a television.

## Done when

Row G can be reproduced on staging over a dark and a white frame, desktop and phone landscape.
