# Plan: the left sidebar ("design A")

Where it stands: [status.md](../../status.md), row `sidebar-navigation`.

Agreed by the owner on 2026-12-14 and recorded as D722; part 3 keeps the questions as they
were asked, with the answers after them. Source: the
handoff as the other agent remade it on 2026-12-14 after the lead's comments on the first one
(`sidebar-nav-handoff.md`, 563 lines, its `README.md`, eighteen mockups), read against the tree at
"docs(orders): the 12-14 batch is closed, the films' list carried to the next, and the sidebar is the
work now". This file replaces the plan written against the first handoff. Where the handoff and its
mockups disagree, the handoff wins (its own rule). It asks for its own decision (the next free
D-number) and for a stop at every conflict with a recorded one: those are the questions in part 3.

**Decided by the owner (2026-12-14), not asked again here:** the views that gathered every library
of a kind, Films and Series, go; each library is a place of its own; the navigation is built so
that a music kind joins later with no change to it (music itself is not built).

## 1. What the handoff asks for, in short

The handoff is the specification; this is only what the plan below leans on.

- **Destinations:** Home (`home.tsx`), the person's favorite libraries, Libraries (the list of all
  of them), and for an admin Attention (only while something needs it) and Manage. `/films` and
  `/series` lead to Home for a few weeks, easy to delete. This device, Account, About and Sign out
  are in an Account menu on the rail and in the open panel.
- **Desktop, tablet, a phone on its side** (a window at least about 600 px wide): a 76 px rail with
  an icon and an 11 px label per item, at most five favorites; a 280 px panel over the content with
  a backdrop; closed on every load.
- **A phone upright** (narrower): a 72 px bar of up to five tabs (Menu, Home, then every library
  when there are at most three, else the first two favorites and Libraries) and a drawer that stops
  at the bar.
- **Television:** a rail without labels (Home, favorites, Libraries, Account), a panel that opens
  when focus reaches the rail, no Manage pages, an Update row for an admin while one waits.
- **Libraries and favorites:** one ordered list per person, kept on the server, split by a line;
  above it the favorites. It opens as a flyout beside the rail, a sheet on a phone. A row is moved
  by dragging, by press and hold, by a held Select on a TV, by a Move item for the keyboard and by
  named actions for a screen reader.
- **The Manage page:** a list of the admin pages beside the chosen one; on a phone the list, then
  the page under a "‹ Manage" link.
- **Now playing:** one bar for a cast, a Watch Together session or both, with one session card (a
  sheet on a phone); it replaces the Cast and Watch Together signs. Both are started from the player
  and the title page. Not on a TV.
- **Attention:** an amber item on the rail for admins; a waiting update is one of the things it
  counts, and the separate update marks go, but for the Manage list's Update row and the TV's row.
- **Part two** (the admin and account pages) comes after, with its own decision and plan.

## 2. What exists today

- **The shell:** `web/apps/web/src/app-shell.tsx` (711 lines) and `app-shell.css` (402): a sticky
  `header` banner (`data-focus-container`, `data-focus-covers-top`) holding one `nav`: the laurel
  or wordmark as the way home and the app's opening focus (`openingMark`); Films, Series and
  Libraries as icons (Libraries a `DropDown` of the person's libraries, by name, then "Libraries");
  at the end the realm mark, the **status tray** and one **menu** (`DropDown`): "Signed in as … on
  …" with the realm, Manage's places (each marked when its page needs attention), the admin's
  account at the discovery, Develop, This device, Account, About, Report a problem (D524), Switch
  household (D308, under a loader), Sign out (asks first). The admin away from home sees the
  `AdministerFromHome` note instead of Manage (D297 §6). Menu rows: `listed-page.tsx` (`app-shell-menu-place.tsx` before slice 11).
- **What the shell's first read draws together** (D476): the banner waits inert, keeping its room.
- **Banner helpers:** `banner-height.ts` (keeps `--banner-height`, read by `browse.css` for the
  alphabet rail and `play-castee.css`), `banner-back.ts` (Back on Films, Series or Libraries focuses
  the banner's current place first, holding a history entry on a TV; README invariant, VQ375),
  `banner-put-away.ts`, `shell-banners.tsx` (security update, admin only) and `notice-note.tsx`.
- **Status tray:** `status-tray.tsx`: Cast and Watch Together signs (D364 §12–14, their dialogs
  over the page) and the admin's warning sign to Needs attention (D280 §4, D517, D538 §12).
- **Focus:** `focus-engine.ts` (containers, `data-focus-top-line` of D714, `covers-top`, roving,
  entry), `focus-navigation.ts`, `focus-memory.ts`; `navigation.ts`'s `holdBack` (Silk's Back is a
  history step, never a key: idiosyncrasies.md); `modal-layer.ts` (native modal dialogs);
  `input-buttons.ts`; `input-mode.ts` (`isOnTelevision`, `useIsUpright`, `uprightQuery`, D555 §8).
- **Layout:** `layout.tsx` (`Stack`, `Cluster`; D716: a CSS rule repeating a part is refused by
  `make check-layout-repeats`). Window breakpoints 600 px and 1200 px, for margins and poster sizes
  only (ui.md rule 9). Tokens in `tokens.css`: `--layer-sticky` and the rest, `--duration-*`
  zeroed under reduced motion. TV side margin is 3% of the width (D692); sizes follow the device's
  magnification (D688, D697).
- **Routes** (`router.ts`): no `/manage`; `/system`, `/network`, `/jobs`, `/failed-files`, etc.;
  an old-address mechanism (`/remote-access` → `/network`; `old-addresses.tsx`).
- **Pages re-homed later:** `account.tsx`, `this-device.tsx`, `about.tsx`, `system*.tsx` (16
  files), `network.tsx`, `update-page.tsx`, `jobs.tsx`, `failed-files*.tsx`, `needs-attention.tsx`.
- **The "hide" flag:** a per-person choice, "Show on Home" (`leftOutOfHomeLibraryIds` in GET /me's
  preferences; `library-configure.tsx`). "Show in Films/Series" is another one.
- **Tests that know the banner:** `app-shell.test.tsx`, `app-shell.browser.test.tsx`,
  `app-shell-read.test.tsx`, `banner-back.test.tsx`, `libraries-menu.test.tsx`,
  `update-menu.test.tsx` and about 20 other browser tests that reach `.app-shell__` classes
  (`input-pages*.browser`, `input-walk`, `arrival`, `up-trail`, `poster-grid`, `play-layout`, …).
- **Page size ceilings:** `web/apps/web/src/home-imports.test.ts`.
- **What the remade handoff assumes and the code does not have** (read 2026-12-14):
  - **The Libraries page** is `/browse` (`library-browse.tsx`): one library at `/browse?library=<id>`,
    every library together at `library=all`. It has no kind filter. `/libraries` is the admin's
    list. Films and Series are `Browse` in `browse.tsx`, which the library page shares `PosterGrid`,
    `AlphabetRail` and `ListingTools` with. Old addresses move in `movedPath` (`router.ts`).
  - **No per-library "hide" set by the admin exists.** "Show on Home" is each person's own choice
    (`leftOutOfHomeLibraryIds`, D366 §5); `left_out_libraries` is each person's choice of what Films and
    Series gather (D349), which loses its meaning with them.
  - **No order of libraries set by the admin exists:** the server and the client both sort by name.
  - **A library's item count is not sent to a person who does not administer**
    (`internal/core/api/libraries.go`).
  - **Preferences** are one table, `preference` (person, scope, axis, a JSON value), written by
    `PUT /me/preferences` and carried in GET /me. No ordered list of anything is kept for a person.
  - **A kind** is `film`, `series` or `other`, a closed set in the SDK's types. `icons.tsx` has no
    icon for `other`.
  - **A cast and a Watch Together session start** from the tray, on any page, and from the player's
    top row. Nothing on a title's page starts either. A cast is a session with a device, begun
    before anything plays (D364).
  - **Away from the Play page** the cast's dialog shows the device, the way to the film's page and
    Stop casting: no pause, no seeking, no change of device. The remote is the Play page (D555).
    There is no bar of any kind.
  - **A waiting update is already counted** by Needs attention (`needs_attention_pages.go`), each
    page with its count; the menu's Update mark (D462 §8) is the separate one.
  - **Not in the app today:** dragging to reorder, a held OK on a remote (`input-buttons.ts` says a
    held OK must not act twice), `role="menu"` (the `DropDown` moves by the focus engine's arrows),
    a flyout. A press and hold opens a row's ⋯ in the file browser only. A dialog is already a
    sheet on a phone (`modal-dialog.tsx`).
  - **Type:** the smallest size token is 14 px, and a poster's caption goes down to 12 px. ui.md
    rule 9 lets the window's 600 px breakpoint set only margins and poster sizes.

## 3. Questions for the owner

Each has a recommendation. Nothing is built until they are answered. The first eight are where the
handoff rests on something the code does not have; the rest were asked of the first handoff and
are still open. What the remade handoff settled is listed after them.

1. **"Hide" does not exist as the handoff describes it.** It says a library an admin marked "hide"
   starts below the line for a new person, and "add no second flag". There is no such flag: "Show
   on Home" is each person's own, so it cannot say anything of a person who is new. (a) no such
   default: every library starts as a favorite; (b) a new admin setting per library, "Starts out of
   the menu", which is the second flag. *Recommend (a).* "Show on Home" stays what it is, a person's
   choice of what fills Home's rows, apart from favorites: confirm.
2. **"The admin's order" does not exist.** Libraries sort by name. (a) a person's list starts in
   name order; (b) the admin gets an order to set (a column, an admin control, its own tests).
   *Recommend (a)*: each person orders their own list anyway.
3. **How favorites are kept and sent (the handoff's own stop).** *Propose:* one new preference of
   the person, in the table that holds the others, so no migration: the ordered ids and how many of
   them are above the line. GET /me's `preferences` gains `libraryOrder: {libraryIds,
   favoriteCount}` and `PUT /me/preferences` takes it whole. The server answers a list that is
   always complete: a library the person can see and has not placed is put at the foot of the
   favorites, one they can no longer see is left out, and with nothing stored the answer is every
   library in name order, all favorites. So "a new library joins each person's favorites" needs no
   write to anyone's row, and two devices cannot disagree about a library neither has seen. Agree?
4. **The item count in the list.** The server gives counts only to an admin today. (a) send every
   person a count of titles per library; (b) no count in the list. *Recommend (a)*, counted as the
   library's page counts (titles for a film or series library, files for another).
5. **Every library together (`library=all`) is a third gathering,** and the only place a search
   reaches across libraries (D349: the Libraries page replaced Search). (a) keep it as the first row
   of the libraries list, "All libraries", never a favorite; (b) it goes with Films and Series, and
   a search is within one library until search is designed. *Recommend (a)*: (b) takes a capability
   away. With Films and Series gone, the choice of what they gather (`left_out_libraries`) is
   removed with its control: confirm.
6. **Where a cast and Watch Together start.** The handoff moves the start to the player and the
   title page. The player has both; a title's page has neither, and a cast today begins with
   choosing a device before anything plays (D364 §12, on any page). (a) a title's page gains "Play
   on…" (choose a device, then it plays there) and "Watch together" beside Play, and the start from
   anywhere goes; (b) as (a), and the session card can also be opened from the Account menu to
   choose a device with nothing playing. *Recommend (a)*; it amends D364 §12 and D280 §1.
7. **A cast with nothing playing.** The bar "shows only while something plays", yet a cast outlasts
   a film (D364: whatever is played next plays there). With the tray gone, nothing would show that
   the device is still held, or offer Stop casting. *Recommend:* the bar stands while a session
   exists, and says "Nothing playing" on the device's name when it is idle.
8. **The bar's controls.** Pause, 10 s back, 30 s forward and the position exist for a cast only on
   the Play page, as its remote (D555); "Change device" exists nowhere. *Recommend:* the bar and the
   card send the same commands as the remote, and allow what the Play page allows that person (a
   guest of a session included); "Change device" opens the device list and moves the cast. If
   moving a cast without ending it is not possible in today's model, it is "Stop casting" and a new
   start, and the lead says so before building it.
9. **Moving a row on a TV by holding Select for a second.** No held button does anything in the app
   today, and whether Silk reports a held Select as one press, many or none is not known. The lead
   tries it on the stick first. If it cannot be told from a press, *recommend* the TV moves a row
   from the row's ⋯ ("Move", then the arrows, Select to drop, Back to cancel), as the keyboard does.
10. **The 11 px label.** The app's smallest text is 12 px, on a poster's caption; its smallest
    token is 14 px. *Recommend* 12 px as one new token for the rail's and the bar's labels, scaled
    by a TV's magnification like every size (D688, D697). 76 px holds about nine letters at that
    size before the ellipsis.
11. **The Account menu as `role="menu"`.** Nothing in the app is an ARIA menu; the one pop-up list
    is the `DropDown`. *Recommend* the Account menu is a `DropDown` given the menu roles, not a
    second pop-up mechanism (AGENTS.md rule 11). The same part serves a row's context menu in the
    libraries list.
12. **The realm, and the menu's other rows.** The Account menu shows the name and "the household".
    Today's menu also has Report a problem (D524 §2), Switch household (D308 §8) and the admin's
    account at the discovery. *Recommend:* the realm is the household line in the Account menu and
    stands under the wordmark in the panel, so it is in view when either is open and not otherwise
    (D297 §5 says every screen: confirm); Report a problem and Switch household before Sign out in
    both; the discovery account as the last row of the Manage list.
13. **UI gallery for a developer who is not an admin.** The developer audience is a server setting,
    not a kind of admin, and such a person has no Manage page. *Recommend:* last in the Manage list
    for an admin, and a row before About in the Account menu for anyone else who has it.
14. **Motion.** The panel "slides"; nothing is said of reduced motion, which the owner's Mac has
    on. *Recommend* no slide and no fade anywhere, one code path (§37).
15. **The TV's margins.** 48 px and 54 px of a 1920 × 1080 picture are 2.5% of the width and 5% of
    the height; Silk draws 960 × 480, and D692 (2026-12-13) set the side margin at 3% of the width.
    The handoff says the narrower side is on purpose. *Recommend* the decision amends D692 to 2.5%
    and sets the rail and the panel as shares of the width (128 and 512 of 1920): confirm, or keep 3%.
16. **TV Back.** "Back with the panel closed opens it; Back with it open closes it; Back again then
    asks before leaving." After the second Back the panel is closed, so the third is the first
    again. Nothing asks before leaving today. *Recommend:* Back with focus in a top-level page's
    content opens the panel on the current place; Back with the panel open asks "Leave Orpheum?",
    and Right closes the panel. Top-level is Home and a library's page.
17. **The TV's Update row.** No Manage page appears on a TV, yet Update is one. *Recommend* the row
    is the note alone ("An update is waiting; administer from … "), not a link; an admin address
    typed on a TV still opens, as today.
18. **The current tab on the phone's bar** is shown by the accent colour alone in the mockup (ui.md
    rule 10). *Recommend* a short bar over it too.
19. **The phone's "‹ Manage".** Admin pages already draw a trail (`up-trail.tsx`, D418 §3).
    *Recommend* the trail is that link, one way up; the system's Back steps history.
20. **The rail on a Play page.** The handoff hides the bars during playback. *Recommend* rail, tabs
    and now-playing bar are all absent on every Play page, the upright one (D556) included, and on
    the page kept under it (D637).
21. **The decision.** Recorded at the next free D-number with these answers, amending D349 (Films
    and Series), D366 §5 only if question 1 changes it, D280 §1 and §4 and D364 §12–14 (the tray),
    D462 §8 (the update's mark), D692 if 15, and ui.md rule 9 (the window's 600 px also chooses the
    navigation's form). Agree?

**The owner's answers (2026-12-14):** 1, 2, 4 and 7 as recommended. 3: as proposed if it is the
cleanest way, and a migration is no reason to hold back in beta; the lead keeps the preference,
since the table already holds a person's sets of libraries and a list that is completed on reading
needs no row per library. 5: neither; every library together goes too, since it becomes harder once
music is mixed in, and a search across libraries with its results in a table is a later
enhancement. 6: (a), and while a session is on a title's Play reads "Watch together", "Play on X"
or "Watch together on X". 8: as recommended, and the bar must lead to the full Play page, where
every control is. 9 to 21: as recommended.

**Later, not in this work:** a search across libraries, results in a table (the owner, 2026-12-14).

**Found and decided since (2026-12-14):**

- **Slice 1 is built** (2026-12-14), the commit "feat(web)!: each library is a place of its own,
  and the Films and Series views are gone": on main, not released. D722 §13 records what was
  decided as it was built.

- **Question 9, a held Select on a TV: it can be told from a press.** Silk sends a held OK as
  unmarked `keydown`s, the first 433 ms after the press and then about every 35 ms
  (idiosyncrasies.md, "Silk on Fire TV sends a held OK's repeats as fresh presses"), and the input
  layer's `createKeyHolds` already tells them as a hold (`CommandHold`); a card's "…" already opens
  by a long press of Select (D597), so the question's "no held button does anything" was wrong. The
  list's rows read the hold from there, and a row opens its library on release, not on the press,
  or a hold would open the library first. A Select injected by adb reached no listener of the page
  in Silk on the test stick, so the walk of it needs the remote in a hand: a VQ item with slice 5.
- **Home's "See all" is removed** (the owner): the Newest films and Newest series rows gather from
  every library, and with the Films and Series views gone no one library is all of them. The rows
  themselves stay on Home (the owner). In slice 1.
- **Slice 2 is built** (2026-12-14): on main, not released. A person's preferences (`GET /me`,
  `GET /me/preferences`) carry `libraryOrder`, `{libraryIds, favoriteCount}`, always every library
  they reach; `PUT /me/preferences` takes one whole, and it may name fewer libraries than they
  reach, those unnamed standing as unplaced. Each library (`GET /libraries`, the shell) carries
  `titleCount`, counted by the queries its page's total is counted by, so the two cannot differ.
  **For the owner to weigh:** that count costs about 60 ms for a library of 3,500 films and 25 ms
  for one of 200 series at the reference scale on the sandbox, on every read of the libraries, the
  shell's first read among them. Should it show on a NAS, the count can be kept as the scan files
  titles and read from there; not built, since it is a second way to count (principles: one way)
  until the cost is seen. Since D723 §5 (2026-12-15) the shell and the rail carry no count; only
  the admin's Libraries pages ask for it (`GET /libraries?titleCounts=true`).
- **Slice 3 is built** (2026-12-14): on main, nothing drawn. `web/apps/web/src/navigation-places.ts`
  answers the form (a television's whatever its width, tabs at a phone's width, else the rail), the
  places of each form's bar, how many favorites a measured length has room for (five at most), the
  phone's tab rule, the account's rows and which place a route is at. **Built where the handoff
  and D722 are silent, for the owner to change at a look:** Account is the place a person is at on
  Account, This device, About and the sound timing test; the UI gallery is at Manage for an admin
  and at Account for a developer who does not administer; a title's page, a person's and any other
  are at no place; a television's account rows are This device and Account alone, as the handoff's
  panel lists them, so a television has no Sign out, Report a problem or Switch household there
  unless the owner says otherwise (slice 6 draws it).
- **Slice 4 is built** (2026-12-14): on main, not released. A window at least 600 px wide that is
  no television's has the rail, its panel and the Account menu; a phone and a television keep the
  banner until slices 6 to 8, and the banner's own tests run at a phone's width. **Built to stand
  until a later slice, or where the handoff is silent, for the owner to change at a look:**
  - the rail's Libraries opens a list of the libraries beside the rail (a link where there are
    fewer than two) until slice 5's list takes its place, and the panel's Libraries is a heading
    over the libraries the rail does not show;
  - Manage opens its places in a list beside the rail, and is a heading over them in the panel,
    until slice 11's page;
  - the Cast and Watch Together signs stand at the rail's foot, above Manage, until slices 9 and
    10 give them their bar and marks;
  - the Account menu's first row is named "Account", and its rows without a drawing in the
    handoff (About, Report a problem, Switch household, the UI gallery) keep an icon's room empty;
  - a favorite the libraries read does not name is not drawn, and a person whose answer carries no
    order has no favorites, their libraries reached through Libraries alone;
  - there is no rail on the Play page, and the page has no banner's height above it with the rail;
  - a Play page with neither rail nor bar keeps Cast's and Watch Together's signs in its own
    controls, out of full screen as in it: the overlay's bottom row over the film, and the menus'
    row under a film held upright and on the cast's remote. A phone on its side has them there
    too: no form draws a rail on the Play page (D722 §12);
  - a television's page as a computer's window draws (960 px wide, no television's browser) holds
    five posters a row beside the rail where it held six;
  - a poster's width loses the rail's 4.75rem on a desktop and a tablet, the counts as they were
    (the owner: "We can first try keeping the counts as they are, and I'll visually inspect").
- **Slice 5 is built** (2026-12-14): on main, not released. The rail's Libraries opens the list of
  the person's libraries beside the rail, the favorites above the line "Only in this list", each
  row its kind's icon, its name and its count of titles, the library the person is in marked. A
  choice goes there and closes it; Libraries again, Escape and a press outside close it too. A row
  moves by a mouse's drag, by a finger's press held half a second, by its menu's Move and then Up
  and Down (OK drops it, Back puts it back), and by the menu's Move up, Move down, Add to favorites
  and Remove from favorites. A move is drawn at once, in the rail too, and written when dropped; a
  write the server refuses puts the row back and says why under the list. **Built where the
  handoff is silent, or to stand until a later slice, for the owner to change at a look:**
  - a row's menu is a "…" at its end, named "Move" and the library's name, and opens too at a
    mouse's secondary button and at the Menu key; the mockup draws no opener for it;
  - while the keys move a row the hint under the list reads "Up and Down move it. OK drops it,
    Back puts it back.";
  - Left from a row closes the list, focus back on the rail's Libraries, as Left closes any
    chooser; Right goes to the row's "…";
  - a person who reaches one library has no list: Libraries goes straight to it, as in slice 4;
  - the panel's Libraries stays a heading over the libraries the rail does not show; it does not
    open the list;
  - a phone's sheet has nothing that opens it until slice 6 builds the tabs, and a television's
    held Select takes a row in slice 8, with the television's rail; VQ495 walks the pointer and
    the finger, and the remote's walk is slice 8's;
  - the list's code is in every page's first load, 3 to 4 kB gzipped, so it opens with nothing to
    wait for (`home-imports.test.ts`'s ceilings raised with that reason).
- **Slice 6 is built** (2026-12-14): on main, not released. A window narrower than 600 px that is
  no television's has a bar of tabs at the bottom in the banner's place: Menu, Home, and every
  library of a person who reaches three or fewer, else their first two favorites and Libraries,
  the place the person is at marked. Menu opens the panel as a drawer that stops at the bar, and
  closes it; the bar stays in reach beside the open drawer, the content alone dimmed and inert. A
  tab goes to its place and closes what is open. Libraries opens the list of libraries as a sheet
  over the bar. The page ends above the bar, the alphabet rail is shorter by it, and Up and Down
  leave nothing focused under it. VQ496 walks it on the Pixel 3a and the iPhone, turned both ways.
  **Built where the handoff is silent, or to stand until a later slice, for the owner to change at
  a look:**
  - the Cast and Watch Together signs, and an admin's warning, stand over the open drawer's head
    and nowhere else on a phone, until slice 9's bar for what plays elsewhere takes them; a press
    on a sign opens its dialog and leaves the drawer open;
  - where every library is a tab the bar has no Libraries, so the drawer has a Libraries row that
    opens the sheet, which is where a person with two or three libraries moves them; the rail's
    panel keeps Libraries as a heading, as slice 5 left it;
  - the Menu tab is marked while the drawer is open, beside the mark of the place the person is at;
  - a phone on its side is 600 px wide or more, so it has the rail, as a tablet does.
- **Slice 7 is built** (2026-12-14): on main, not released. A phone on its side has the rail, with
  as many favorites as its height has room for, every item of it whole, and Libraries leading to
  the rest. The count was one too many before: the measure left room for Libraries' item and
  forgot Home's, so in a window too short for all five the last favorite pushed Libraries out of
  sight, on a desktop's short window too. The panel scrolls under its head, which stays, opens
  with the place the person is at in view, and keeps the row an arrow moves to in view.
  `src/navigation-rail.browser.test.tsx` lays it out in both browsers at 760×360.
  **Built where the handoff is silent, for the owner to change at a look:**
  - a rail too short even for its fixed items (360 px for an admin today: Menu, Home, Libraries,
    two signs, Manage and Account come to about 440 px) keeps Home and Libraries whole and scrolls,
    no scrollbar drawn, focus bringing an item into view; Manage's list and the Account menu still
    open beside it, uncut. The handoff's mockup shows no such rail; after slice 9 takes the signs
    off it an admin's fits 360 px without scrolling;
  - at 360 px a person who is no admin sees no favorite on the rail, where the handoff's mockup
    shows one: the Cast sign stands where it would, until slice 9;
  - the panel's head (its Menu button and the house's name) stays as the panel scrolls.
- **Slice 8 is built** (2026-12-14): on main, not released. A television has a rail of icons at
  the left in the banner's place (Home, the favorites, Libraries, Account), 6.667% of the width,
  with a panel of 26.667% that opens over the page as focus reaches the rail and names each
  place; the page under it is dimmed and inert. Left from a page's edge reaches the rail; Right,
  a choice of a place or a press on the dimmed page closes the panel, focus back where it was.
  Back in a top-level page opens the panel on the place the person is at; Back with the panel
  open asks "Leave Orpheum?", Cancel focused; Back in the list of libraries goes to the panel.
  Silk's Back, a step of the history, is answered the same by an entry held for it. The side
  margin is 2.5% of the width (D722 §11, amending D692). VQ497 walks it on the Fire TV in Silk,
  and takes VQ375's place.
  **Built where the handoff is silent, or to stand until a later slice, for the owner to change at
  a look:**
  - confirming "Leave Orpheum?" steps back past every entry of the app, which is all a page can
    do; what Silk shows then is VQ497's to report;
  - Up from the top of a page with nothing above it may reach the rail, where Up finds nothing
    else; on Home it goes to the gear;
  - the Cast and Watch Together signs and an admin's warning stand over the open panel's head, and
    nowhere while it is closed, until slice 9's bar takes them;
  - a television's panel has This device and Account and no Manage, Sign out, Report a problem or
    About; Account's page keeps what it had;
  - the panel's text is at the app's television sizes, not the mockup's; its wordmark alone is a
    share of the width;
  - an admin with an update waiting is told so in the panel, with the address they administer
    at, and has no Update page to go to;
  - an entry of the history is held on every top-level page for Silk's Back; what it costs each
    arrival is timed in VQ497;
  - holding Select to move a row of the list of libraries is not built: ⋯ and Move stand, as on a
    desktop;
  - the app opens on a television with focus on the page's own arrival and the panel closed, not
    on the rail's Home, since focus on the rail opens the panel;
  - a poster's caption is 17.15% of its width from eight a row on, where it was 16%: the same 18 px
    at seven a row beside the rail;
  - Left with nothing more to the left of focus goes to the rail by a mark of what stands at a
    side of the screen, new in the focus engine: a poster row keeps Left to its own line, and no
    icon of the rail is level with it. A desktop's rail is not marked so; say if it should be;
  - the UI gallery's sample of the tray keeps four classes named for the banner, and
    `--banner-height` stays at 0, until slices 9 and 12.
- **Slice 9 is built** (2026-12-14): on main, not released. A title's page has "Play on…" and, to
  a person who may host, "Watch together" beside Play; with a cast or a session on, both are gone
  and Play reads "Play on ‹device›", "Watch together" or "Watch together on ‹device›" (question 6).
  While this device sends a cast a receiver has taken, or is in a session, a bar stands along the
  bottom of every page but a Play page: the film, which leads to its Play page, where every
  control is (question 8); step back, pause and step forward and the timeline, the Play page's
  own remote; and a sign for the cast and one for the session, which open the session card (what
  plays, Change device and Stop casting, who is in the session, a host's Invite and a guest's
  Leave, and the way back to the player). A phone's bar is one press over its tabs, with Pause
  and a line of progress, and its card a sheet. The tray's Cast and Watch Together signs are gone;
  the tray keeps an admin's warning until slice 10. VQ498 walks it on the stick, the Pixel and
  two desktop browsers.
  **Built where the handoff is silent, or to stand until a later slice, for the owner to change at
  a look:**
  - a device **receiving** a cast has no sign of it off its own pages: the tray's sign that said
    "Cast from ‹device›" went with the tray's, and the bar is the sender's;
  - a television draws no bar: a title's page starts a cast or a session there, and the player's
    own signs stand over a film;
  - the bar is not drawn on a guest's own `/together` page, which waits for the group's film;
  - a guest's bar holds a connection to the session for as long as it stands, and a guest who is
    browsing is taken home and told why when the session ends;
  - the card is a dialog in the middle of a desktop's window, as every dialog is; the mockup
    draws it as a popover above the bar;
  - Change device moves the film from where it stood at the press, paused where it is on the
    device it leaves;
  - a host's Invite opens the whole of Watch Together's dialog, where the session is also ended,
    not the invitation alone;
  - the number on the session's sign is the people in the session, the host among them; a
    phone's "With N" is the others;
  - a session's bar has a poster and a length only where the group names the title it plays;
  - "Watch together" on a title's page opens the session's dialog and starts nothing on that
    title: the title is played into the session by its Play, which then reads "Watch together";
  - a start stays under its own open dialog until that closes, so a session started in the
    dialog does not take the dialog away;
  - the row's order is Play, Start over, "Play on…", "Watch together", then Next episode; a
    series' own Play of its next episode reads as it did;
  - an old `/watch-together` address with no session on goes home and opens nothing;
  - a phone's alphabet rail and the bar are both at the right of the bottom, and may meet
    (VQ498's step 8);
  - the page-weight ceilings rose 2 kB for the entry and every other page and 5 kB for a Play
    page: the bar's code and words load only once something is on, but it shares the transport
    with the Play page, and the shared parts compress worse apart (the reason is beside the
    ceilings, `web/apps/web/src/home-imports.test.ts`).
- **Slice 10 is built** (2026-12-14): on main, not released. While anything needs an admin, a
  waiting update among it, the rail carries an amber "Attention" above Manage, named "N things
  need attention" and leading straight to the page of them; the open panel and a phone's drawer
  hold the same in words as a row above Manage; a phone's Menu tab carries the warning's mark.
  Nobody but an admin sees any of it, and nobody else's page asks the server for it. The tray is
  gone from the navigation: what it kept running on every page (a cast's end, its rejoining, the
  card's closing as the page moves) is mounted with the navigation instead.
  **Built where the handoff is silent, or to stand until a later slice, for the owner to change at
  a look:**
  - a **television** shows nothing of what needs an admin: the warning at its panel's head went
    with the tray, and the handoff lists no admin's place on a television but Update, whose "New"
    pill stays;
  - the count is of things, as the page of them lists them: a server before the pages is counted
    from its counts;
  - the Menu tab says the count after what it does ("Open menu, 2 things need attention"), the
    mark alone being nothing to a screen reader;
  - the Manage places still carry their own warning and "! Update" marks, under the rail's Manage
    and in the panel, until slice 11 makes them the Manage page's list with its pill;
  - the UI gallery's sample of the old tray stays until slice 12 removes the banner's remnants.
- **Slice 11 is built** (2026-12-14): on main, not released. Manage is a page at `/manage`. In a
  window with room it is Manage's name over two columns: the list of an admin's pages in today's
  order, the one shown marked, and the page chosen beside it, unchanged. On a phone the list
  stands alone at `/manage`, each page a full-width row with an arrow, and a page stands whole
  under "‹ Manage". The rail, the panel and a phone's drawer lead to Manage by one link and list
  none of its pages; a television has no Manage.
  **Built where the handoff is silent, for the owner to change at a look:**
  - "a phone" is a window of a phone's width or one under 500 px high, a phone on its side,
    which has the rail and still no room for the list beside a page;
  - in a window with room "Manage" above the columns is a line of text, no heading, since the
    page beside the list keeps its own; on a phone's list it is the page's heading;
  - `/manage` in a window with room is replaced in the history by Identify, the list's first
    page, so Back does not come back to it; a television and anyone with no Manage are sent on
    the same way;
  - an admin away from home keeps `/manage`, with where they administer in the list's place;
  - "‹ Manage" stands only on a page the list names: a page beneath one (a library, a user, a
    setting's page) keeps its own trail up to that page, one way up (question 19);
  - each row keeps its warning mark while its page needs the admin (D538 §12), which no decision
    removed; Update's row carries the pill alone, and is said "Update, an update is waiting";
  - the list ends with the admin's account at the discovery, then the UI gallery, as D722 §9
    orders them (answers 12 and 13 each said "last"); the account opens in a new tab;
  - the list stays in view as the page beside it scrolls.
- **Slice 12 is built** (2026-12-14): on main, not released. What the old banner left behind is
  gone: its height (`--banner-height` and the file that set it to nothing), its stylesheet rules,
  the status tray's stylesheet and words, and the UI gallery's sample of the tray, which drew a
  thing the app no longer has. What outlived the tray is named for what it is now: the cast sign a
  title's start shows is `cast-start-sign.tsx`, the starts' dialogs load through
  `start-dialog-code.tsx`, and the Menu and sign icons carry `navigation__menu-icon` and
  `sign-icon`. The tests that measured from the banner's bottom measure from the window's top or
  the navigation, and the README's invariants name the navigation where they named the banner.
  **Left, for the owner's word:** the focus engine still has its way to keep a focused element
  clear of something fixed over the page's top (`coversTopAttribute`, focus-engine.ts and
  scroll-into-view.ts), which nothing in the app sets now; its tests use a stand-in. Taking it
  out removes those tests, so it is proposed, not done.
- **Agreed by the owner, in slice 1:** a title page's genre link goes to the library the person
  came through, else the title's first; Up with no trail goes to the Libraries page; a library of a
  kind with no icon of its own shows the general Libraries icon.
- **Posters a row may need revisiting** (the owner): the rail is always present beside the page on
  a desktop, a television and a phone on its side, and D697 §3 reckons a poster's width from the
  whole screen less the margins, the alphabet rail's gutter and the gaps, with no rail in it. Left
  alone, a full-screen window shows one poster fewer a row than the count the person set. The lead
  proposed, and the owner agreed to try first (2026-12-14): the counts stay as they are, so the
  reckoning takes the rail's width off as it takes the margins, the count set is the count seen
  and each poster is a little narrower. Built so in slice 4; the owner looks at it on the devices
  before deciding whether D697 §1's numbers (a television 4, 7, 11; a desktop 5, 9, 14), chosen
  without a rail, change. Nothing of D697 is amended until then.

**Settled by the remade handoff:** the tray's place (the Attention item, the bar and the card); a
Home entry, the wordmark not a link; the form by the window's width, about 600 px, in any
orientation; a waiting update as one of the warnings; the libraries' list in place of "most
opened"; the Libraries drop-down's end; names in view on the rail; focus never resting on a TV's
closed rail.

## 4. Build order

Every slice ships alone, keeps every route working, passes `make check` and adds tests that fail
when reverted. Nothing is released to production until the last slice is in, since the signs and
the banner change under people's hands in between. The lead's own devices: desktop Chromium,
Firefox and WebKit through Playwright; the Fire TV stick (Silk, 960 × 480) and the Pixel 3a through
the NUC7's adb; the iPhone. The owner judges the look, the words, his own TV and his Mac.

**Slice 0. The decision and the parts.** The decision from the answers; ui.md's catalogue (rule 1)
gains the navigation panel, the libraries list and the now-playing bar; rule 9 amended. Small.

**Slice 1. Libraries as places.** `/films` and `/series` move to Home through `movedPath`, in one
place with a note of when to delete. `Browse`'s gathering and `library=all` go; what the library page shares with
`Browse` stays. `left_out_libraries` goes from the API, the store's reading and the Configure dialog. An
icon for `other`, and one function from a kind to its icon and its words that answers a kind it
does not know with the general library icon: tested with an invented kind, which is the whole of
what music needs from the navigation. The banner still stands, without Films and Series. Tests: the
two redirects; the kind function; the tests of Films and Series are removed with the pages, under
`Test-Weakened` (the behaviour is gone on the owner's word). Medium.

**Slice 2. The order of libraries, on the server.** Question 3's preference and question 4's count:
`internal/core/preferences/`, the API's bodies, `make generate`. Tests: the complete-list rule (a
new library, one no longer seen, nothing stored), the line's bounds, a write naming a library the
person cannot see is refused. Medium.

**Slice 3. What the navigation holds.** One list of destinations (Home, the favorites, Libraries,
Attention, Manage, the account's rows) and one choice of form (rail, tabs or television) from the
window's width and `input-mode.ts`, each a plain function; how many favorites fit, from a measured
height or width, capped at five; the phone's tab rule. Nothing drawn yet. Tests: every audience,
every form, the cap, the tab rule at three and four libraries, Libraries current in a library that
is not shown. Small.

**Slice 4. The desktop rail, the panel and the Account menu.** The
rail with labels, the panel and its backdrop, focus in and back, Esc; `inert` on what is behind,
not `showModal`, so the phone's bar can share it; the Account menu on the `DropDown`. The Cast and
Watch Together signs stand at the rail's foot until slice 9 replaces them. `banner-height.ts` and
`--banner-height` are retired; the tests that reach `.app-shell__` classes move to roles and names.
Large: most of the churn is here.

**Slice 5. The libraries list.** The flyout beside the rail and the sheet on a phone: rows, the
line, the current library, a choice navigates and closes. Then moving: one model of a move (take,
step, cross the line, drop, cancel) with a test of its own, driven by the pointer (a drag by
mouse, press and hold by touch, written on pointer events, no package), by the row's menu and the
arrows, and by named actions. A move is shown at once and written when dropped; a failed write puts
the row back and says so. Large.

**Slice 6. A phone upright.** The tabs, the drawer that stops at them, the two together as the
modal area, the bottom room for the content and the alphabet rail, nothing focused under the bar.
Walk: Pixel 3a and iPhone, turned both ways. Medium.

**Slice 7. A phone on its side.** Fewer favorites by height, the scrolling panel. Small.

**Slice 8. Television.** The rail and panel as shares of the width, opening when focus enters,
Back per question 16 with `holdBack` for Silk, the libraries list beside the rail, moving per
question 9. Built on the focus engine's containers, no global key handler. Walk: the stick, every
top-level page, each Back, timed in a trace. Large.

**Slice 9. Now playing.** The bar, the session card and the phone's sheet, from the same state the
tray and the Play page's remote read (`page-live.ts`, `playing-here.ts`); the starts on a title's
page per question 6; the tray's Cast and Watch Together signs and their dialogs removed, and
`old-addresses.tsx` led to the card. Tests: the bar for a cast, a session, both and neither; the
card's sections; a command from the bar reaches the device. Walk: a cast to the stick from the
Pixel and from the desktop; a session of two. Large.

**Slice 10. Attention and the update.** The amber item with its count in its name, the mark on the
phone's Menu tab and the drawer's row; the menu's Update mark removed, the Manage list's pill kept.
Small: the count is already the server's.

**Slice 11. The Manage page.** `/manage`, the list beside the page, list then page on a phone, UI
gallery and the discovery account at its end. Medium.

**Slice 12. The old banner goes,** with what the slices left unused and the README invariants that
name it. Small.

Then the whole `make check-pr` once, a staging deploy, and a `VQ<n>` item for each behaviour only a
device confirms (a TV's Back, edges and held Select; a phone's inset, rotation and press and hold).
Part two follows with its own decision and plan.

## 5. Risks and unknowns

- **TV speed.** Silk is slow; a write that restyles the whole page is costly (`banner-height.ts`'s
  note), and `inert` toggled on the whole content on every open may restyle all of it: measure the
  open and close on the stick in a trace, and if slow, make only the panel modal on TV (focus is
  arrow-driven there and cannot escape by Tab). Mount the panel once and show it, rather than build
  it on open. Keep the focus search's cost flat: the rail adds five targets; never ask
  `isDrawn` of the hidden panel's rows.
- **The focus engine.** Today Up from a page's top line reaches the banner; with no banner it goes
  nowhere, and D714's top-line rule and D713's scroll-clear-of-the-banner (`covers-top`,
  `rowHeadingAttribute`) need re-reading. Left at a row's start now opens a panel: a row that
  scrolls sideways must take Left first (containers already do). Focus memory must put focus back
  on the content after the panel closes.
- **The Play page.** It fills the window (D418) and keeps the page under it (D637); the rail, bar
  and panel must stay below the player's layers and draw nothing on a kept page. The upright Play
  page's column layout (`play.css`) uses `.app-shell:has(...)` today.
- **Two modal mechanisms.** Native modal dialogs (`modal-layer.ts`) and an inert-based panel side by
  side: a dialog opened from the panel (Sign out's confirm) must close the panel first, and Esc must
  close only the innermost (ui.md rule 5).
- **Landmarks and keyboard.** One `nav` landmark, the panel its expanded state (the mockups draw two
  `nav`s); the menu button with `aria-expanded` and `aria-controls`; the rail before `main` in Tab
  order; Esc returns focus to the opener. The phone's bar is in the same `nav`.
- **Rules the mockups break.** Inline styles, raw colours and raw `z-index` (ui.md rule 11, §34):
  everything becomes tokens; flex rows written by hand that repeat `Cluster`/`Stack` are refused by
  `make check-layout-repeats` (D716). The mockups' icons for Home, Manage (gear), This device, About
  and Sign out are new drawings: they go into `icons.tsx` (one library), no icon package (rule 3 of
  AGENTS.md: a dependency is the owner's).
- **Page size ceilings** (`home-imports.test.ts`): the shell is on every page; new icons and the
  Manage page's frame add weight. The lead may raise a ceiling with its reason; a big jump is
  investigated first.
- **Words.** New catalogue keys (Home, Open menu, Close menu, You, Watch, the Update and New pills,
  "All libraries ({{count}})" with plural forms, "‹ Manage"). The pill's "Update" sits beside an
  "Update" page: the owner may want other words. Every word through `t()`.
- **Tests that select by class.** About 25 test files reach `.app-shell__` today; rewriting them is
  most of slice 4's size, and they must keep asserting the same behaviour (rule 5).
- **The fit count.** Measuring the panel's free height needs layout; on TV, once per open at most.
- **Unknown:** whether the iPhone's safe-area insets behave in an installed app (D715) as in Safari.
- **Dragging.** Three inputs to one move, none of them in the app today: a press and hold must not
  also open the browser's own menu or start a scroll on Safari and Chrome for Android, and a drag
  must not swallow the click that navigates. Idiosyncrasies are likely; they are looked up and
  recorded as they are met.
- **The bar and a cast's truth.** The bar shows a position the device reports; a lag or a lost
  report shows there first. It reads what the remote reads and adds no second copy of the state.
- **Size.** This is about twice the first plan: thirteen slices, five of them large, with server
  work in one. It is the next several batches, not one.

## 6. Rough size

| Slice | Size |
| --- | --- |
| 0. Decision and the parts | small |
| 1. Libraries as places | medium |
| 2. The order of libraries, on the server | medium |
| 3. What the navigation holds | small |
| 4. Desktop rail, panel, Account menu | large |
| 5. The libraries list and moving | large |
| 6. A phone upright | medium |
| 7. A phone on its side | small |
| 8. Television | large |
| 9. Now playing | large |
| 10. Attention and the update | small |
| 11. The Manage page | medium |
| 12. Remove the old banner | small |

Part two is not sized here; its Server and Network pages are the larger half.
