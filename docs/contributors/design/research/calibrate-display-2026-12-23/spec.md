# Calibrate display: rulings

Numbered `C<n>`. Do not reopen them in the build; where one cannot be built as written, stop and ask
the owner.

"Margin" is how far in from one edge of the page its arrow's tip stands, as a share of the page's
width (left, right) or height (top, bottom). "Drawn" is anything a person reads or presses.

Pixels are of a screen 1,920 × 1,080, a Fire TV's Silk page being half that in CSS pixels.

## Why

Some televisions cut off the edges of the picture, by different amounts at each edge, and a page
cannot ask how much. Today every television gets the same margins, so one that cuts nothing off
wastes room (the owner's Fire TV), and one that cuts much still loses something.

## The four margins

- **C1. Four margins, each set alone:** left, right, top, bottom. Nothing keeps two of them equal.
- **C2. They start careful:** left and right 2%, top and bottom 4%. What is drawn stands 10 px
  further in (C4), so a television nobody has calibrated draws at 48 px from the left and right and
  54 px from the top and bottom.
- **C3. From 0 to 8%,** in steps of about 10 px: 0.5% of the width, 1% of the height.
- **C4. What is drawn stands 10 px inside the margin:** 0.5% of the width, 1% of the height. So one
  press too many cuts off nothing. At a margin of 0 this is not added; C14's least gaps hold.
- **C5. Kept on the television,** in this browser, as Poster size is; not with the person, and not
  sent to the server.

## The page

- **C6. Under This device, on a television only.** A heading "Screen edges" after Poster size: "Some
  TVs cut off the edges of the picture. Fit Orpheum to this one, so that it fills the screen and
  nothing is lost. Kept in this browser.", and a button "Calibrate display". Mockup 6.
- **C7. The page has the whole screen:** no rail and no bar. The press that opens it asks the browser
  for full screen, so that no toolbar hides an edge. It leaves full screen as it closes. Where the
  browser refuses, the page works all the same, in the window it has.
- **C8. A line and four arrows.** One line runs round the page, just outside the margins; inside it an
  arrow at the middle of each edge points outwards, its tip exactly on the margin. The line touches
  the tips and lies wholly outside them, so at a margin of 0 the line is off the page and the arrows
  are whole. Outside the line is black, inside it the page's dark grey. Mockup 1.
  Line 6 px; arrows 72 px across and 36 px deep; both in the accent colour.
- **C9. The exercise:** "Adjust each edge until the line disappears and you see only the arrow tips."
  A line still showing: move that edge out. An arrow missing or without its point: move it in.
  Mockups 2 and 3.
- **C10. Two buttons for each edge,** just inside it: up and down at the top and the bottom, left and
  right at the left and the right. A button moves its edge the way it points, one step a press.
  They stand still while the edges move, so a pointer presses one again and again, and at 8% nothing
  touches them. At the end of an edge's range the button that would go further is grey, keeps its
  focus, and does nothing.
- **C11. In the middle: Accept, Default, Cancel,** under the heading "Calibrate display" and C9's
  words. Accept is the main button.
  - **Accept** keeps all four and goes back to This device, drawn to them.
  - **Default** puts all four back to C2 on this page. Nothing is kept until Accept.
  - **Cancel** goes back with nothing changed. So does Back.
- **C12. Everything works by a click, and by focus and OK.** TV Bro, and Silk as it comes, move a
  pointer with the remote and give the page no arrow key. Silk with spatial navigation on gives it
  the arrows, which move between the buttons as on any page; they never move an edge themselves.
  Nothing depends on holding a button: TV Bro cancels a held press, and a held Up in Silk leaves the
  page. The page opens with focus on Accept, where a stray press changes nothing.
- **C13. It opens at the margins in effect,** those kept or C2's.

## What the margins move

Each edge follows its own margin alone. All of it is in this table; "m" is the margin with C4's 10 px.

| Distance from the edge | Today | At C2's default | At 0 | At 4% | Rule |
| --- | --- | --- | --- | --- | --- |
| Left, to the rail's items | 24 | 48 | 24 | 86 | max(24, m) |
| Right, to the page and the bar's contents¹ | 48 | 48 | 24 | 86 | max(24, m) |
| Top, to the page | 32 | 54 | 24 | 54 | max(24, m) |
| Top, to the rail's items | 54 | 54 | 24 | 54 | max(24, m) |
| Bottom, under the bar's contents | 54 | 54 | 0 | 54 | m |
| Bottom, under the rail's items | 54 | 54 | 24 | 54 | max(24, m) |
| A film's controls and offers, left and right | 64 | 64 | 64 | 86 | max(64, m) |
| A film's controls and offers, top and bottom | 48 | 54 | 48 | 54 | max(48, m) |
| Subtitles, from the picture's foot | 54 | 54 | 54 | 54 | max(5%, m) |

¹ The bar keeps its own padding of 20 px inside this, as today.

- **C14. The least gaps are 24 px** at the rail's items and the page, so nothing touches the frame of
  a set that cuts nothing off. Under the bar's contents it is 0: the bar is then its own height.
- **C15. Backgrounds run to the edge of the screen,** the rail's, the bar's and a title's backdrop
  (D788). Only what stands on them moves.
- **C16. The rail widens by what its left margin adds.** Its items keep their size and the 24 px at
  their right, so the rail is 24 px wider than today at the default, and the width it has today at 0.
  The room between the rail and the page is not at an edge of the screen, and stays 48 px.
- **C17. Posters keep their number across** (Poster size), and take the width the margins leave.
- **C18. The film always fills the screen.** It is never made smaller. The playback buttons stay in
  the middle of the film even where the left and right margins differ.
- **C19. Pop-ups, dialogs, corner notes, the alphabet beside a list and the panel that opens over the
  rail stand inside the margins too,** each at the larger of its own room from the edge and m.
- **C20. A film cast to this television's Orpheum uses its margins.** A Chromecast does not: it has no
  page to set them on, and keeps its own.

Mockups 4 and 5 show C14–C18.

## The mockups are about margins

What they show of the rail, the bar and the player is rough where it is not about margins; the app
as built holds there. Red in mockup 5 is what the set cuts off; the app draws no such thing.
