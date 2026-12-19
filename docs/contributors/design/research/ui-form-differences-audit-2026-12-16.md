> **ABOUTME:** An audit of the web client's navigation, posters and other pages: where a television, a browser and a phone still behave differently without the device demanding it, where the code repeats, and why.
> **ABOUTME:** Research for the owner, not a decision; nothing here is built. Read at "docs: the direction-key walk's rules are decided as D730, and the plan says the cycle is closed".

# How the rails, the posters and the pages differ between devices, and where their code repeats

The owner, 2026-12-16: "There should not be much of difference in how they behave other than what
the paradigms of TV, browser, and phone demand, but I have noticed numerous behavioral differences
in them nonetheless ... find the remaining differences in behaviors and places where the code seems
to be doing mostly the same thing, and tell me what they are, and why they exist."

Method: three readers each read one area's files in `web/apps/web/src/` (tests only to confirm),
and the lead checked their main findings against the code. Nothing was run on a device. An item
marked *(read, not seen)* follows from the code and has not been watched happening.

## 1. Why the differences exist

Four causes account for nearly all of them.

1. **Each form was built whole, at a different time, to a different handoff.** The desktop rail,
   the phone's tabs and the television's rail each got their own file, their own way of opening a
   panel and their own way of returning focus. D729 made their *drawing* one; their *behaviour*
   (what opens, what closes, where focus goes) is still three sets of hooks.
2. **A workaround for one device became that device's behaviour.** A television's page is hidden
   and not inert under the panel because `inert` was slow on a Fire TV (D729 §5); that one choice
   then needed its own hook to close a panel focus had escaped. The other forms never got it, nor
   needed it, and the two paths drifted.
3. **"Which device is this" is asked in many ways.** A television is the user agent; a phone is a
   width in one place, a width or a height in another, a coarse pointer in a third. Code written
   against one test behaves differently at the edges from code written against another.
4. **A page was written before the shared part existed, or beside it.** `Page`, `ConfirmDialog`,
   `UpTrail`, arrival marks and the hover gate each came after pages that already did the job by
   hand, and those pages were not moved.

## 2. Behavioural differences the device does not demand

### The navigation

| # | What differs | Desktop rail | Phone | Television | Why |
| --- | --- | --- | --- | --- | --- |
| N1 | Where focus is as the panel opens | the wordmark | the wordmark | the place the person is at | cause 1; `useFocusFollowsOpening` and `panelArrivalIn` are separate |
| N2 | Where focus goes as the panel closes at a choice | back on Menu, then the page takes it (D730 §7) | back on More | the page | cause 1; one rule after D730 would be "the page" for all |
| N3 | The Libraries list opened from the panel's row, then closed | focus on the rail's Libraries, panel closed | on the Libraries tab, else More | the panel opens again, focus on its Libraries row | cause 1; only the television remembers where the list was opened |
| N4 | What is out of reach while the Libraries list is open | the rail still takes focus | the tabs still take focus (meant) | the rail is inert | cause 1 |
| N5 | The system's Back with the panel or the list open *(read, not seen)* | n/a | leaves the page; nothing holds a history entry | closes or asks to leave | cause 2: only the television and dialogs call `holdBack`; a phone's Back gesture needs it as much |
| N6 | An arrow entering the bar lands on the current place | yes | no (`isCurrentEntered: false`) | the panel does it | no reason written for a phone; small, a phone with a keyboard |
| N7 | Focus on an item | bars, no ring | the browser's ring; no rule of its own | bars, no ring | the tabs' stylesheet was not touched by D729 §3 |
| N8 | Server's sign that something needs the admin | a badge, the count in its name | More: a different glyph, the count in its name | as the rail | the panel's Server row has the badge but its name says no count, in all three; two comments still name an Attention row that is gone |
| N9 | Menu says it is expanded | always says no (`isOpen={false}`) | More says so correctly | n/a | a slip: the rail is inert while open, so it was never noticed |
| N10 | A row keeps its hover look after a tap *(read, not seen)* | n/a | yes: `.navigation__item:hover` and `.navigation__row:hover` are outside `@media (hover: hover)` | n/a | cause 4 |
| N11 | The panel's and the list's widths | 13rem and 17.5rem | the phone's own | both one width | two tokens on a desktop, one on a television |

Demanded by the device, and to keep: a television's panel opens as focus reaches its rail (its
items are icons alone) and its Back asks to leave (D722 §11); a phone has no foot (five tabs) and
its tabs stay in reach under the panel; Home is not where a television's focus starts; a
television's page is hidden, not inert (D729 §5).

Not explained in the code: a television shows no "now playing" place (`app-shell.tsx`).

### The posters

| # | What differs | Where | Why |
| --- | --- | --- | --- |
| P1 | A poster lifts under a pointer; under focus it gets a ring and no lift; after a tap it may stay lifted *(read, not seen)* | `poster-card.css`: the lift is outside `@media (hover: hover)`, the "…" rule beside it is inside | cause 4 |
| P2 | A card's menu: a remote holds OK or presses Menu, a pointer or finger presses "…"; a right-click does nothing on a card and opens the menu on a file's row | `card-hold.ts`, `file-browser.tsx` | the remote's way is demanded (D597); the missing right-click is two authors |
| P3 | The grid's "more to come" handling never runs: `PosterGrid` takes `toCome`, `isLoadingMore` and `onNearEnd` and marks itself growing, and its one caller passes none of them | `browse.tsx`, `library-browse.tsx` | the list's end moved to `EndOfList` and the grid's own path was left; its comment describes what no longer happens, and the engine's rule for a growing grid is reached only by tests |
| P4 | A poster not yet read: Home draws a blank that takes no focus, Browse one that does | `home.tsx` `WaitingRow`, `browse.tsx` `PosterToCome` | two purposes, one look, two drawings |
| P5 | Only Browse's grid reads ahead and ranks what is in view; Home's rows and the seasons' row do not | `browse.tsx` | not explained; likely harmless on short rows |
| P6 | A season scrolled into view may sit under the row's fade; a poster scrolled by the row's arrows does not | `series-season-shown.ts` sets `scrollLeft` by hand, `poster-row-ends.ts` knows the row's padding | cause 4 |
| P7 | A rule making Browse's posters smaller in one layout does nothing | `browse.css` sets `--size-poster-min` on the grid, which sizes by `--poster-width` | left behind by the magnification work |
| P8 | Episodes and a person's titles are lists of their own, not poster cards: other marks, no one tab stop for the list | `series.tsx`, `credits.tsx` | partly meant (a 16:9 row); the marks and the keys differ unasked |

Demanded or decided, and to keep: a row's page arrows are a mouse's alone; a row snaps under a
finger alone; a row's Up and Down go to the nearest poster of the next row (D719, D720); the grid
and the alphabet rail trade arrows (D730 §5); nothing wraps.

### The other pages

| # | What differs | Where | Why |
| --- | --- | --- | --- |
| G1 | Which page marks where focus arrives. About a dozen do (Library: Scan; This device: the name; a title: its main action); About, Switch user, Account, Users, Jobs, System, Update, Library ordering, the settings' list and Privacy mark none | each page | cause 4; D730 §7 covers them from the navigation only |
| G2 | So inside Server's or Manage's frame, choosing a row moves focus to the page for some rows and leaves it on the row for others *(read, not seen)* | the frame's list is inside `main`, so its rows open pages "from within the page" (`input-layer-run.ts`) | G1 |
| G3 | The frame opened from the rail may put focus on the list's first row, not the page's content, where the page marks nothing *(read, not seen; Manage on a desktop was seen landing on Account's field)* | `pageArrivalIn` falls back to the first control of `main` | G1 |
| G4 | On a phone, Back on a frame's page opened by its address does not lead to the list *(read, not seen)* | `UpToParent` sets no Back target; `UpTrail` does | two parts for one job |
| G5 | Server's and Manage's frames open their first page under different conditions | `app-shell.tsx` (`useAdminFramed`, `firstPageOf`) | written a cycle apart |
| G6 | A page's head: three pages use `Page`; about thirteen write their own section and heading, so have no job line, no place for actions and not `Page`'s width rule | About, Account, Switch user, Users, Jobs, System, Update, This device, Library, Files, Identify, Privacy, Sound timing | cause 4 |
| G7 | Asking before something irreversible: a dialog for Sign out; an inline Keep and Confirm for a library's new folder; Switch user's Sign out carries no danger mark, so focus may arrive on it | `app-shell.tsx`, `repoint-root.tsx`, `switch-user.tsx` | cause 4; the last is new with D730 §7 and worth a look first |
| G8 | "Go to" in the folder chooser is hidden on a television, with no reason written | `file-browser-choose.tsx` | probably typing with a remote; unexplained |
| G9 | Between 576 and 599 wide the phone's tabs show, but dialogs and sections lay out as on a desktop | `36rem` in `page.css`, `section.css`, `modal-dialog.css`; `599px` elsewhere | cause 3 |

Back, Escape and the return of focus on Back are one mechanism everywhere; loading and errors go
through `Loaded` and `StatusNote` but for Home, the file browser and the settings' list.

## 3. "Which device is this" is asked eight ways

- A television: the user agent (`isOnTelevision`); in one place `isFireTv` alone, with a reason.
- A phone, in code: width under 600 (`phone-width.ts`); width under 600 or height under 500
  (`usePhoneWindow`); a coarse pointer and a short side under 600 (`magnification.ts`); portrait
  and a coarse pointer (`input-mode.ts`).
- Touch, in code: a coarse pointer (`inputModeNow`). In stylesheets: `(hover: hover)`;
  `(hover: hover) and (pointer: fine)`; `(hover: none) and (pointer: coarse)`. A Fire TV's Silk
  says coarse and hovering, so it is touch to the code and not to the stylesheets.
- `input-mode.ts` says components ask it and never the queries; a stylesheet cannot ask it. No
  class on the root says the input mode or the form, so each stylesheet writes its own query.

## 4. Code doing mostly the same thing

Navigation:

1. `useFavoritesRoom` and `usePanelFavoritesRoom`: one measuring, two selectors.
2. Three listeners that close on a press: `usePressCloses`, `useLinkPressCloses`, the list's own.
3. Three "focus follows opening" effects: the panel's, the list's, the television's.
4. Two memories of where focus was on the page: `useLastFocusOnPage` and the television's.
5. Back answered in four places: the tabs, `useRailPanel`, the list's keys, the television's.
6. `NavigationPanel` and the television's panel draw the same head and places; the items and the
   rows (`MainPlaces` and `PanelPlaces`, `FootPlaces` and `PanelFoot`, Libraries twice) are pairs.
7. The `nav` element, the list of libraries' props and the class of a current item are each
   written three times or more.
8. Stylesheets: a tab and a rail's item share about ten declarations; the television's sheet sets
   the rail's sizes again one by one as shares of the width (noted at D729's close).

Posters:

9. Room for the focus ring: a row pads its list, the grid pads each item.
10. Leaving undrawn what is off screen: a row by the row, the grid by the item, each its own guess.
11. Scrolling a poster into a row: P6's two ways. The blank poster: P4's two drawings.

Pages:

12. A list with a marked current row, written four times: the frames' list, the panel's rows, the
    settings' list, the list of libraries.
13. Thirteen hand-written page heads beside `Page` (G6); four pages place `UpTrail` by hand.
14. The sign-out question's four strings passed in two places; Sign out offered in two.
15. `SettingRow` and `KeyRow`: one look, two rules for where focus arrives.
16. Two subscriptions to a media query: `phone-width.ts` and `input-mode.ts`.

## 5. What the lead would propose, for the owner to choose from

Nothing was started when this was written. In the order the lead would take them:

1. **One behaviour for a panel in all three forms** (N1 to N5, N9; duplication 2 to 6): one hook
   saying what opens it, where focus goes on opening and closing, what Back does and what the
   Libraries list returns to, with the television's opening on focus and its leave question as its
   only declared differences. Needs the owner's word on N1 and N2: the lead proposes the
   television's (open on the current place, close onto the page).
   **Taken up in part** (the owner, 2026-12-16: "yes"): N1, N2, N3 and N5 are decided and built as
   D731, the television's two hooks for it now one (`usePanelFocus`). N4 and N9 stand.
   **N4 and N9, done** (the owner, 2026-12-19): the rail is inert while the list of libraries is
   open, as a television's is, and Menu's `aria-expanded` says when the panel it opened is open.
2. **Every page marks its arrival, or the frame marks its page** (G1 to G3, G7), so a page takes
   focus the same way however it was opened; and Sign out is marked dangerous.
   **Taken up in part** (the owner, 2026-12-16): G2 and G3 are decided and built as D732: a frame
   entered takes focus on its menu, and a row chosen or Right moves it to the page. G1 outside the
   frames and G7 stand.
   **Done** (the owner, 2026-12-16): G1 and G7 as D733, one rule for every page that marks no
   arrival, in place of a mark on each.
3. **One answer to "which device"** (§3, G9, N10, P1): the input mode and the form as classes on
   the root, the stylesheets' queries replaced by them, and one phone width.
   **Done** (the owner, 2026-12-16) as D734: the two answers are attributes on the root, every
   stylesheet reads them (`device-on-root.test.ts` fails one that asks for itself), and N10 and P1
   are mended by it.
4. **Remove what does nothing** (P3, P7, N8's comments), after the owner says whether the grid's
   own "more to come" is wanted back.
   The owner, 2026-12-16, of the grid's "more to come": "Let's see it in action on the tv, then
   I'll decide." It was wired into a library's page, and after the look the owner kept it ("The
   blank poster thing is useful, and improves performance on the TV"), so P3 is no longer dead.
   **Done** (the owner, 2026-12-16): P7's rule is removed and N8's two comments corrected.
5. **Pages onto `Page`** (G6, G4), page by page.
   **Done** (the owner's order, 2026-12-16), D735: the settings pages draw through `Page`, the one
   link up sets Back, and `page-heads.test.ts` fails a heading or a way up written beside it.
   Four pages not yet on it are in `code-debt.md`.
6. The rest of §4 as each file is next touched.
   **Ordered as a pass of its own** (the owner, 2026-12-16): "Anything that doesn't have a
   mechanical check on it will be missed by an LLM, so this would effectively never be done."
   Proposals 2 to 5 are ordered with it.
   **Navigation behaviour, done** (§4's 1, 2, 4 and 5): one measuring of the room for favorites,
   one listener of a press that closes, one memory of where focus was on the page, one answer to
   a command and one holding of the browser's Back; `navigation-duplications.test.ts` fails any
   of them written again. §4's 3 was two by D731: the panel's and the television's are one, and
   the list of libraries keeps its own, which opens a list and not a part.
   **Navigation drawing, done** (§4's 6, 7 and 8): the places of a bar and of a panel are one
   component told a look (`navigation-place-items.tsx`), so the panel's Server row says the count
   as the rail's does (N8); the `nav` and the list of libraries are drawn by one frame
   (`navigation-frame.tsx`); and in the four stylesheets what two parts share is one rule naming
   both, a television's sheet setting its sizes as custom properties the one rule reads. The same
   test fails a second `nav`, a second list, a place named or marked current outside the one
   component, two rules sharing more than three declarations, and a television's rule setting a
   property again.
   **Posters** (§4's 9, 10 and 11): the poster not yet here is one component (`PosterWaiting`),
   and a row scrolls to a poster in one place (`showPosterInRow`), so the season a series' page
   shows stands clear of the row's fade (P6, done); `poster-duplications.test.ts` fails a second
   drawing, a second sideways scroll, and two rules of a poster's sheets sharing more than three
   declarations. The ring's room and what is left undrawn (9, 10) are two ways for a reason, a
   row's being one box that scrolls: a row of `code-debt.md`, with what would end it.
   **Pages, done** (§4's 12, 14 and 15): a page of a frame's list is drawn, and the one shown
   marked, by the rules of the panel's row, which the list of libraries already used; the
   settings' list is another look, a name over a line with no row marked, and keeps its own. The
   question Sign out asks is said in one place (`signOutQuestion`), each confirm naming its
   action where the list of dangerous actions reads it; Sign out is offered on Switch user or
   sign out, and by the page a client that did not start shows, which has no shell. A row of a
   settings page, a setting's and a key's, is where focus arrives by one rule (`isArrivalRow`),
   so the keys' page arrives on its first key as a page of settings on its first setting.
   `page-duplications.test.ts` fails a row marked current in another sheet or file, the
   question's words or Sign out written elsewhere, and a row told its arrival by anything else.
7. **The rows of §2 no proposal took up** (the owner, 2026-12-19).
   **Done:** N7, a phone's tab with focus draws the white bar of the rail's items and not the
   browser's ring; G5, Admin's and Manage's own addresses open their first page by one rule
   (`listed-pages-start.ts`'s `firstPageOf`); P2, a mouse's right-click on a card opens its menu,
   as on a file's row, a finger's long press staying the browser's.
   **Left as they are**, each for the reason its row gives:
   - N6, an arrow entering a phone's tabs does not land on the current place: small, as it
     reaches only a phone with a keyboard.
   - N11, the panel's and the list's widths: two tokens on a desktop and one on a television, a
     difference of look, not of behaviour.
   - P5, only Browse's grid reads ahead and ranks what is in view: likely harmless on Home's and
     the seasons' short rows.
   - P8, episodes and a person's titles as lists of their own: partly meant, as a row of 16:9
     pictures.
   - G8, "Go to" hidden in the folder chooser on a television: probably because a path is typed
     with a remote.
