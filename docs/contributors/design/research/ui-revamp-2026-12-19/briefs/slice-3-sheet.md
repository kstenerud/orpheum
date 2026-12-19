# Slice 3: the sheet

**Goal:** one sheet, opened by either chip, is the only place to choose a screen or manage who is
watching.

- **Rulings:** R3, R20–R26, R32, and R60's slider placement (the slider itself may wait for
  slice 5).
- **Mockups:** row B (host on desktop, guest on phone); row D for inviting with nothing playing.
- **Depends on:** slices 1 and 2.

## Build

1. SessionSheet: side sheet on desktop, bottom sheet on phone, opened at the chip's section;
   closing returns to the page.
2. Playing on: ScreenList with last seen, Stop there, ⋮ Rename…, and an empty state that says why
   nothing was found and what to try.
3. Name this screen, asked on the sender the first time a cast to an unnamed screen is accepted
   (R22).
4. Watching with: PersonRows with real states, Can control switch per guest (host only), Adjust
   volume in each person's ⋮, InviteInline, mic.
5. Endings: End for everyone with confirm (host), Leave (guest), neither moving the page (R25).
6. A guest's own screen choice, invisible to the host (R26).

## Delete

Every Play-on pop-up (three); the Watch Together pop-up; the invite dialog chain and its second
invite component; the session panel as a separate surface; `/cast-ready` and `/together` as places
people are sent (keep what a link needs to join, inside the sheet's flow); "Stop the film for
everyone"; the jump to Home after ending.

## Tests

- Either chip opens the sheet at its section; nothing else opens a screen list or an invite.
- Can control: off on join; on shows the controls on the guest at once with the notice; off hides
  them; the server refuses a guest's play/pause/seek without it.
- Ending and leaving keep the route.
- Rename shows in an already open list in another tab.

## Done when

Row B can be reproduced on staging with a host on one device, a guest on another and a cast screen,
and everything under Delete is gone.
