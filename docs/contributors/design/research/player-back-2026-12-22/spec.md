# The player's way back: rulings

> The owner's package of 2026-12-22, as written; recorded as
> [D787](../../../decisions/working-notes.md#d787--the-players-way-back-is-in-the-bar-the-bar-shows-the-film-this-device-played-a-guest-stays-on-the-playback-page-amending-d763-d766-d782-2-d753-2-d548-d555-8-d407-9-d364-14-d372-9-and-d722-67),
> with the settlements and the owner's answers to the fit report, which change P1, P9, P13 and P16.
> The mockups are in the operations repository at `orpheum-ops/design/player-back-2026-12-22/`, as
> their made-up titles keep them out of this one.

Numbered `P<n>`, so that they do not collide with the revamp's `R<n>` or the bar's `B<n>`. Do not
reopen them in the build; where one cannot be built as written, stop and ask the owner.

"Bar" is the bar of what plays (D766). "Way back" is the player's one ← (R41), drawn as ‹. "Remote"
is the Play page while this device casts.

## Why

On its film's Play page the bar drops what plays and shows the pill alone, while the film's name
and the way back stand at the top of the player. The owner wants the bar to stay the same bar on
every page, with the way back in it, and an upright phone's controls within reach of the thumb.

## In the window

- **P1. The bar keeps what plays on the film's Play page.** ‹ · poster, title and times · Talk (in a
  session) · the pill. No transport: the player above has it. A computer's is one 64 px row; a
  phone's is two, ‹ and what plays over Talk and the pill. Mockups 1 and 3.
- **P2. ‹, poster, title and times are one button: the way back.** It does exactly what ← does
  today (`useBackPress`): the same page, the same stop with the place kept, the same treatment of a
  click with a modifier. A guest's differs (P17). The poster and title do not open the Play page
  here; it is already open.
- **P3. ‹ stands exactly where × stands on other pages**, so poster and title do not move when the
  player opens or closes. There is no × on the film's Play page.
- **P4. The ← over the film goes, and so does the ← and name above the film on an upright phone.**
  The page keeps its heading for a screen reader.
- **P5. The bar does not hide with the controls over the film.** Its times are the player's own,
  live, and follow a seek at once. Its thin progress line is not drawn here: the timeline is above.

## Full screen

- **P6. A computer: one row under the timeline.** Way back at the left; previous, back 10 s,
  play/pause, forward 10 s and next **centred on the screen**; sound, audio and subtitles, settings,
  a line, Talk, the pill and leave full screen at the right. Mockup 2, first.
- **P7. Where that row does not fit, the way back stands above the timeline**, level with the times,
  and the transport returns to the left of the buttons' row. "Does not fit" means the right-hand
  group would come within 16 px of the centred transport; with Talk and "On This device · Together"
  that is below about 1,330 px. Measure it, or use one breakpoint that is safe for that case.
  Nothing overlaps and nothing wraps. Mockup 2, second.
- **P8. A phone on its side: always P7's arrangement**, with the transport in the middle of the
  picture as today. Mockup 4.
- **P9. In full screen the way back's second line is the show and episode**, "The Lantern Keepers ·
  S1 E4", under the episode's name. A film's is its year and first two genres,
  "2019 · Drama, Mystery"; where neither is known the name stands alone, centred on the poster's
  height. Mockup 9. Both lines end in "…" when short of room. The way back hides and shows with the
  rest of the controls, and nothing of it stays at the top of the picture.

## The time it ends

- **P10. "Ends ‹clock›" is always shown, and shown once.** It needs no hover or focus.
  - Where the bar shows what plays, Ends is there: "18:02 / 44:10 · Ends 21:40", next to the poster.
    The timeline above it shows the position alone, "18:02 / 44:10". So in the window, on an
    upright phone and on the remote.
  - Where there is no bar, Ends stands by the timeline's position, in one line. So in full screen,
    and on a television's Play page.
  - It moves on while paused, as the bar's does. Where the length is not known there is no Ends.

## The phone

- **P11. On a phone the bar's × is on the left**, before the poster, as on a computer. Its centre is
  the centre of the first button under it: play when nothing plays or for a film, previous for an
  episode that has one. Mockup 5.
- **P12. Held upright, the Play page is black and its controls are a grey panel at the bottom.**
  The player and the remote are alike. The page is the video's black (`--color-video-background`);
  the panel is the bar's grey (`--color-surface-raised`), its corners round, 16 px from the screen's
  sides and 12 px above the bar. It holds the timeline with the position under it, the pad, and the
  buttons' row. The last buttons stand 24 px clear of the bar. The picture stays at the top, and
  spare room goes between the picture and the panel. Mockup 3. The page around the film is black on
  a computer too (mockup 1).
- **P13. The buttons' row is balanced.**
  - With full screen in it (the player): sound, audio and subtitles, and settings at the left, full
    screen at the right. The first is centred under back 10 s, full screen under forward 10 s.
  - Without it (the remote): the buttons are centred, the middle one under pause.
- **P14. It fits without scrolling.** Mockup 3 is a phone 360 px wide with the browser's bars at the
  top and bottom. There the pad's buttons are 44 px, play 52 px, and the rows 8 px apart; a taller
  screen has the pad's usual sizes. No button is under 44 px. Where a screen is shorter still, the
  picture gets smaller, its shape kept, before anything scrolls.
- **P15. Nothing stands above the remote's picture while a film plays there.** The ← and "On: ‹TV›"
  go: the bar has the way back and the name, and the pill names the screen.

## A guest in Watch Together

- **P16. A guest stays on the playback page for as long as they are in the session**, signed in or
  not. Only the host browses, and a film the host changes to is the whole group's. A guest browsing
  leaves it unclear which film the bar should show, so it is not allowed. Today a signed-in guest may
  go anywhere and come back by the bar (D364 §14, D372 §9, D722 §6–§7); that ends. So a guest never
  meets the bar's ×.
  **The browser's or phone's own Back asks P18's question.** Today it takes a signed-in guest to the
  page before, still in the session, which this rules out; leaving is all it could do. Closing the
  window asks nothing: it does not leave, and the guest can come back (D780 §2). **Another page of
  the app, opened by its address or in a second tab, goes to the group's film**, since the browser
  keeps the membership for every tab.
- **P17. A guest's ‹ does what the Leave button in the Watch Together pop-up does**, and ends in the
  same place: in the window, in full screen, and while they wait for the host to put a film on. A
  host's ‹ is P2's: the session goes on.
- **P18. Leaving asks first, everywhere a guest can do it.** Today it leaves at once, and it cannot
  be undone. The question is "Leave Watch Together?", under it "You can't undo
  this. The others keep watching.", with **Keep watching** and **Leave**. Keep watching closes the question and changes nothing; the film
  plays on behind it. It is the app's own confirm (`ConfirmDialog`): a dialog on a computer, a sheet
  from the bottom on a phone, over the picture in full screen. Mockup 6.
- **P19. Leave is red.** Red is for what cannot be undone, whether it affects other people or only
  the person pressing it. So the question's Leave is the filled red, and the pop-up's Leave button
  the red outline, as `ConfirmButton` and `ConfirmDialog` draw them by default.

## Who has no ‹ in the bar

- **A television** draws no bar on a Play page, so its top row stays as it is. P10 and P16–P19 apply.
- **Wherever the bar shows no film** outside full screen, the way back stays where it is today: the
  remote before a film is on it is one. No state of the player, opening and failing included, may be
  left without a way back it has now.

## The remote is the player

- **P20. The remote looks and behaves as the player does, on every device, and is the same code.**
  Only the target differs. On a computer it is the player's window; on a phone on its side, the
  player's layout for that; upright, P12's. Today's two columns go. Mockup 8.
  What differs, and nothing else:
  - the picture is the still of where the TV is;
  - there is no full screen (R55), so on a phone on its side the bar stays, and has ‹, the name and
    Ends; the timeline shows the position alone (P10);
  - the sound controls set the TV's volume: in the sound menu, and on an upright phone in the pad's
    volume row too (R43);
  - the controls stay shown, since there is no film here to uncover.
- **P21. On an upright phone offers stand in the picture's bottom right corner**, 12 px in, as in
  full screen (R56): Up next, Skip and Still watching, on the player and the remote alike. The card
  has its words without the still, which would make it cover half the picture. No button moves when
  an offer comes or goes. Mockup 7. The note of what was skipped is no offer: it stands at the top
  of the panel, above the timeline, where it moves no button either.

## Unchanged

Esc and the leave-full-screen button (R51); hiding after 3 s and staying while paused (R54); no full
screen while casting (R55); offers in full screen at the bottom right above the controls (R56), which
now stand higher where P7 or P8 applies; the talking face (R57); picture-in-picture off (D773); which
buttons the pad shows (R43, R45), a film's empty first row and a guest's missing pad included; the
waiting note in the pad's place (R44).
