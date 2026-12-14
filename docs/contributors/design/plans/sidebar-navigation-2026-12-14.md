# Plan: the left sidebar ("design A")

Status: a plan for a later batch, for the owner to agree before any code changes. It builds nothing.
Source: the owner's handoff (`sidebar-nav-handoff.md`, its `README.md`, ten mockups, fifteen
screenshots), read 2026-12-14 against the tree at "docs(research): the millisecond's loss reaches
Matroska at 30 and 60 a second, not MP4". Where the handoff and its mockups disagree, the handoff wins
(its own rule). The handoff asks for its own decision (the next free D-number; D718 is the last today)
and for a stop at every conflict with a recorded one: those are the questions in part 3.

Two screenshots are broken captures (`phone-portrait-open.png` and `manage-phone.png` show only a
sliver of the bar on a blank page). The mockups' HTML says what they meant; the owner may want to
resend them.

## 1. What the handoff asks for

**Kept as today:** the destinations and their grouping (Watching; Manage, admins only; Develop;
Own), the filtering by audience, the nine Manage pages and their addresses, the realm mark in view,
the design tokens (no new colours, 44 px controls, the two-colour focus ring), the real wordmark
from `logo.ts` in the panel's header, `--font-body` everywhere else.

### Desktop and tablet (1280 × 800 mockup)

- **Closed:** a 64 px icon rail, fixed at the left, full height, surface colour, 1 px border on its
  right. Top to bottom: Menu; Home, Films, Series, Libraries; a flexible gap; Manage (admins only,
  an accent dot while an update waits, current on any Manage page); Account. Each icon has an
  accessible name and a tooltip. The current one: raised background, accent text (the mockup adds
  the 3 px inside bar here too).
- **Open:** a 280 px panel over the content, not pushing it, with a backdrop of about
  rgba(0,0,0,.65). Header (menu button, wordmark); Watch (Home, Films, Series, Libraries, then up
  to five libraries indented, smaller, muted); Manage as one row, with an "Update" pill while an
  update waits (the nine pages are not listed); You (This device, Account, About, Sign out) pinned
  to the bottom. Current row: raised background, accent text, 3 px accent bar inside its left edge,
  `aria-current="page"`.
- **Behaviour:** the menu button toggles; Esc or a click on the backdrop closes; choosing a
  destination navigates and closes; focus moves into the panel on open, is trapped there, and goes
  back to the menu button on close. **Closed on every page load** (nothing is kept).
- Content: a 64 px left margin, no top bar. Tablet is desktop. "Pick the breakpoint from the
  existing layout code; don't invent one."
- **Motion:** the text says the panel "slides over". No duration, no easing, and nothing about
  `prefers-reduced-motion`; the mockups have no animation at all.

### Phone upright (390 × 844)

- **Bottom bar,** 72 px, fixed, above the safe-area inset: five equal buttons with icon and label,
  Menu, Home, Films, Series, Libraries. Menu first (the drawer opens from the left) and carries the
  update dot.
- **Drawer:** the panel, about 300 px wide, from the left, stopping at the bar's top; the backdrop
  covers only the content. While open, Menu shows as current and a second tap closes it; the
  drawer's own hamburger closes it too. The other four bar buttons keep working (navigate, close).
  Drawer and bar together are the modal area: focus is kept inside both, and only the content is
  inert.
- Content: bottom room equal to the bar plus the inset. **The bar hides during playback.**
- On a Manage page no bar button is current.

### Phone on its side (844 × 390)

- As desktop: the 64 px rail and the overlay panel. The rail's padding is tightened so all icons
  fit in about 360 px of height; the panel scrolls (it is the one case where it does: no library
  rows fit).
- Upright or on its side is chosen "by orientation and size, not by the user agent". The handoff
  leaves open at what height the bar gives way to the rail.

### Television (1920 × 1080 mockup)

- TV is known only through `input-mode.ts`; spatial focus builds on `focus-navigation.ts` and
  `focus-engine.ts`, with no global key handlers.
- About 1.5× desktop: panel labels 22–26 px, rows at least 64 px. Margins 48 px left and right,
  54 px top and bottom ("the narrower side margin on purpose").
- **Rail:** 128 px with the margin, 64 px items: Home, Films, Series, Libraries, Account only.
- **Panel:** 512 px with the margin: the wordmark; Home, Films, Series, Libraries and the library
  rows; a divider; **Update** with a "New" pill (admins, while one waits) and under it the muted
  `nav.administerFromHome` / `nav.administerFromHomeAt` note; This device and Account pinned to the
  bottom. No Manage pages on TV; no About, no Sign out.
- **Keys:** Left from the leftmost content opens the panel, focus on the current destination. Back
  on a top-level page with the panel closed opens it; Back with it open closes it, focus back where
  it came from; "Back again then asks before leaving the app", matching what the player and other
  screens already do. Right, or a choice, closes it. No animation. The two-colour ring on every
  focusable item.

### The Manage page

- Desktop and tablet: heading "Manage", then two columns: the nine pages in today's order styled
  as panel rows (current marked, `aria-current="page"`), and the chosen page, unchanged, beside it.
  `/manage` shows the first page or redirects to it.
- Phone, both ways: the list alone, full-width rows with a chevron; a row opens its page full width
  under a "‹ Manage" link; that link and the system Back return to the list.
- The Update row carries the "Update" pill. TV: no Manage page.

### Libraries in the panel (every device)

- As many as fit without scrolling, at most five, the ones this person opens most; recomputed from
  the panel's real height on resize and rotation (five on desktop and TV, three upright, none on
  its side in the mockups).
- Leave out a library marked "hide", the setting that keeps it out of Continue watching and Up
  next; add no second flag. Ties and no history: the server's usual order.
- "All libraries (N)" in accent as the last row when the person can see more than are listed (N
  counts hidden ones too), to the Libraries page; absent when all are listed or none fit.
- Check whether the server records opens per person per library; if not, stop and agree its shape
  with the owner (it stores per-user data).

### Part two (after the sidebar, its own decision and plan)

One home per fact; status, then one main action, then a closed "Technical details" fold; problems
render only while they exist; one sentence of explanation; developer material for the developer
audience only. Manage becomes eight: Needs a match, Libraries, Users, Network, Server (was System),
Activity (Jobs and Failed files merged), Settings, Update, old addresses redirecting. Mockups give
Server (four cards), Network (status banner with Check now, Discovery, Your own relay, Home
network, Technical details, Change this server's key), Your account (Change password, Your devices
first, Playing, Trakt, Activate a device, Find this server, As an administrator) and This device
(one card per setting; Install Orpheum keeps D715 exactly). "Also worth doing" (Settings split,
fewer settings, naming a job's subject, Update's route) is for the owner first. This plan does not
plan part two beyond noting where the Manage page must leave room for it.

## 2. What exists today

- **The shell:** `web/apps/web/src/app-shell.tsx` (711 lines) and `app-shell.css` (402): a sticky
  `header` banner (`data-focus-container`, `data-focus-covers-top`) holding one `nav`: the laurel
  or wordmark as the way home and the app's opening focus (`openingMark`); Films, Series and
  Libraries as icons (Libraries a `DropDown` of the person's libraries, by name, then "Libraries");
  at the end the realm mark, the **status tray** and one **menu** (`DropDown`): "Signed in as … on
  …" with the realm, Manage's places (each marked when its page needs attention), the admin's
  account at the discovery, Develop, This device, Account, About, Report a problem (D524), Switch
  household (D308, under a loader), Sign out (asks first). The admin away from home sees the
  `AdministerFromHome` note instead of Manage (D297 §6). Menu rows: `app-shell-menu-place.tsx`.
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
- **Library order:** `sortedLibraries` sorts by name. **No record of opens** per person per library
  was found in `internal/store/queries/`: "most opened" is new work.
- **Tests that know the banner:** `app-shell.test.tsx`, `app-shell.browser.test.tsx`,
  `app-shell-read.test.tsx`, `banner-back.test.tsx`, `libraries-menu.test.tsx`,
  `update-menu.test.tsx` and about 20 other browser tests that reach `.app-shell__` classes
  (`input-pages*.browser`, `input-walk`, `arrival`, `up-trail`, `poster-grid`, `play-layout`, …).
- **Page size ceilings:** `web/apps/web/src/home-imports.test.ts`.

## 3. Questions for the owner

Each has options and a recommendation. Nothing is built until answered.

1. **Status tray (silent).** Cast, Watch Together and the warning sign live in the banner's tray
   (D280 §1: in view on every screen; D364 §12: their only entry points). With no top bar: (a) a
   group in the rail above Manage, and in the panel; on an upright phone a small corner cluster at
   the content's top right; (b) a slim strip over the content's top right on every device; (c) in
   the panel only. *Recommend (a)*: (c) breaks D280 §1, (b) brings back part of a top bar.
2. **Realm mark (said to stay, not placed).** (a) under the wordmark in the panel's header, plus
   the rail Account icon's name; (b) a line in the You group; (c) always in view in the rail.
   *Recommend (a)*; it is then not "in view on every screen" (D297 §5) while closed: confirm.
3. **The menu's other rows (silent):** "Signed in as … on …", Report a problem (D524 §2), Switch
   household (D308 §8), the admin's account at the discovery. *Recommend:* signed-in line in the
   panel header with the realm; Report a problem and Switch household in You before Sign out; the
   discovery account as the last row of the Manage page's list.
4. **Home (the handoff's own question).** A home page exists (`/`, screen `home`); the owner chose
   on 2026-10-25 "no Home entry; the logo". (a) a Home entry as designed, the wordmark not a link;
   (b) a Home entry and the wordmark also home. *Recommend (a)*: one way to each place (§41).
5. **Where the bottom bar takes over (the handoff's open question, and ui.md rule 9).** The window
   breakpoints may set only margins and poster sizes; the code's existing test for a phone held
   upright is `useIsUpright` (screen orientation and a coarse pointer). It also catches a tablet
   held upright, which the handoff wants as desktop. (a) upright alone: a tablet upright gets the
   bar; (b) upright and narrower than 600 px; (c) a new container or width rule. *Recommend (b)*,
   recorded as the shell's one use of a window breakpoint, amending rule 9; no height threshold,
   since on its side is the rail by orientation.
6. **Motion and reduced motion.** The desktop panel "slides"; TV does not; reduced motion is not
   mentioned, and the owner's Mac has Reduce motion on, so he would never see the slide. Rule 11
   zeroes every duration under reduced motion anyway. (a) no slide anywhere, one code path; (b) a
   `--duration-normal` slide on desktop and phone, none on TV and none under reduced motion.
   *Recommend (a)* (§37: short, rare, optional), the backdrop's fade included.
7. **TV sizes and margins.** The mockup is 1920 px; Silk draws 960 × 480 CSS px under the device's
   magnification (D688, D697). The side margin is 3% of the width by D692 (yesterday); the handoff's
   48 px of 1920 is 2.5%, and 54 px of 1080 is 5% top and bottom. (a) keep D692's 3% at the sides,
   5% top and bottom, rail and panel widths as shares of the screen; (b) the handoff's figures,
   amending D692. *Recommend (a)*.
8. **TV Back.** As written it loops: Back opens the panel, Back closes it, and Back again would
   open it again. Nothing in the app asks before leaving today; Silk's Back is a history step, and
   leaving works by letting a held entry go (`banner-back.ts`). (a) Back on a top-level page with
   focus in the content opens the panel (replacing `banner-back.ts`'s focus-the-banner); Back with
   it open and focus on the current destination leaves as today, no question; (b) as (a), but that
   last Back asks "Leave Orpheum?" (a held entry and a confirm); (c) Back never opens the panel,
   only Left does. "Top-level" = Home, Films, Series, Libraries? *Recommend (a)*; (b) is a new
   behaviour on every TV page and its own decision.
9. **Does focus ever rest on the closed TV rail?** The mockup shows it; the text says Left opens
   the panel. *Recommend:* never; the rail is a picture of the panel's places, Left from the
   content's left edge opens the panel, Right closes it.
10. **TV and admin pages.** Today an admin at home sees Manage on a TV; the handoff removes every
    Manage page there and shows the away-from-home note (with the address) always. And "Update"
    appears on TV though it is a Manage page. (a) TV has no admin pages, Update a note naming the
    address, not a link; (b) Update links to `/update` on TV. Should admin addresses typed on a TV
    still open? *Recommend (a)*; addresses still open (the server decides who may).
11. **Needs attention on the Manage page and rail (ui.md rule 13; README invariant).** Each Manage
    place is marked while its page needs attention. *Recommend:* keep the warning icon and
    ", needs attention" on the Manage list's rows; the rail's and panel's Manage carry the warning
    icon while any page needs attention, and the accent dot (update) only otherwise. Confirm, and
    where Needs attention itself is listed (a tenth row?).
12. **Colour alone (ui.md rule 10, §33).** The current item is raised plus accent plus the inside
    bar: fine. On the bottom bar the mockup shows the current button by accent only. *Recommend*
    a small bar over the current button too. The update dot is a shape: fine.
13. **"Most opened" libraries.** No record exists. (a) a new per-person count of opens, stored by
    the server (a migration, per-user data); (b) kept in the browser, per device; (c) derive from
    what the person has watched, by library, from data the server already has; (d) the server's
    order (by name) until decided. *Recommend (d) now, then (c)*, which stores nothing new.
14. **"Hide" means "Show on Home" off?** It is per person, and kept out of Home's rows. Confirm it
    is the flag meant, not "Show in Films/Series".
15. **The Libraries drop-down goes.** The owner asked for it on 2026-10-28; the panel's library
    rows replace it, and the rail's Libraries goes to the Libraries page. With one library it goes
    straight to it today: keep that? *Recommend:* follow the handoff; keep the one-library shortcut.
16. **Develop › UI gallery (the handoff's open question).** The developer audience is not only
    admins (it is a server setting), so the Manage page cannot be its only home. (a) last in the
    Manage list for admins, and in You for a non-admin developer; (b) in You for everyone who sees
    it. *Recommend (b)*: one place.
17. **The phone's "‹ Manage".** Admin pages already draw a trail (`up-trail.tsx`, D418 §3). *Recommend:*
    the trail is the "‹ Manage" link (one way up); system Back steps history, which reaches the list
    only when the person came from it. Confirm.
18. **The bar during playback, and the rail.** The handoff hides the phone's bar "during
    playback"; the player already fills the window everywhere (D418 §1). The upright Play page
    (D556) is a page with the film and the pad. *Recommend:* bar and rail hidden on every Play page
    (and on its kept page underneath, D637); confirm for the upright Play page.
19. **Tooltips on a touch screen (ui.md rule 3).** Rail icons on a phone on its side have no names
    in view. *Recommend:* accept, as today's banner icons do; the open panel names them.
20. **The decision itself.** Record the sidebar as D<next> with these answers, amending D280 §1
    (where the tray stands), the 2026-10-25 and 2026-10-28 choices, banner-back's README invariant,
    and ui.md rule 9 if 5(b). Agree?

## 4. Build order

Every slice ships alone, keeps every route working, passes `make check` and adds tests that fail
when reverted. Each touches `web/apps/web/README.md`'s shell invariants and `ui.md`'s catalogue
where it changes them. Lead's own devices: desktop Chromium, Firefox and WebKit through Playwright;
the Fire TV stick (Silk, 960 × 480) and the Pixel 3a through the NUC7's adb; the iPhone. The owner
judges the look, the words and his own TV and Mac.

**Slice 0. The decision and the part.** Write D<next> from the answers. Add a "Navigation panel"
row to ui.md's catalogue (rule 1): neither a pop-up nor a dialog (rule 6), a modal side panel.
Files: `docs/contributors/decisions/`, `docs/contributors/design/`, `ui.md`. Tests: none. Size: small.

**Slice 1. Shell structure behind the existing routes.** Split `app-shell.tsx` into the shell's
frame and its navigation; a `nav-destinations.ts` list (today's `destinations` plus Home) feeding
every form, so audience and grouping are tested once. Introduce the form choice (`desktop`,
`upright`, `television`) from `input-mode.ts` alone, unused in the drawing yet. Files:
`app-shell.tsx`, new `nav-destinations.ts`, `nav-form.ts`. Tests: unit tests of which destinations
each audience gets and which form each input mode and shape gets (`nav-form.test.ts`). Walk:
nothing visible. Size: small.

**Slice 2. Desktop rail and panel.** The rail, the panel, the backdrop; focus in, trapped, back to
the menu button; Esc and the backdrop close; a choice navigates and closes. One mechanism for the
modal area: `inert` on everything but the panel (and, slice 4, the bar), not `showModal`, so the
phone's bar can share it. Layers from tokens; rows drawn with `Stack`/`Cluster` (D716). The status
tray, realm and menu rows where questions 1–3 put them. The first-read wait (D476) moves to the
rail. Retire `banner-height.ts`, `data-focus-covers-top` on the shell and `--banner-height` in
`browse.css` and `play-castee.css`; move `openingMark` to the content's first place. Files:
`app-shell*.tsx|css`, `banner-*.ts`, `browse.css`, `play-castee.css`, `focus-engine.ts` (only if
covers-top goes), `locales/en*.ts`. Tests: `app-shell.browser.test.tsx` rewritten for the rail (each
target 44 px, `aria-current`, focus on open and close, Esc, backdrop, Tab stays inside); the ~20
browser tests that reach `.app-shell__` move to roles and names (tests follow the code). Walk: the
three desktop engines at 1280 and 1920, keyboard and mouse. Owner: the look, the panel's words.
Size: large (most of the batch's churn is here).

**Slice 3. Television.** The wider rail (shares of the width, under magnification), the panel with
the TV's rows, no animation. Left at the content's left edge opens it on the current destination;
Right and a choice close it; Back per question 8, replacing `banner-back.ts`, with `holdBack` for
Silk. Build on focus containers: an attribute on the rail container saying "entering opens"
(`data-focus-*`, in `focus-engine.ts`), no global key handler. Files: `focus-engine.ts`,
`focus-navigation.ts`, `banner-back.ts` (replaced), `app-shell*`, `navigation.ts` if Back changes.
Tests: `focus-engine.test.ts` (entering the rail opens it, lands on the current one),
`focus-navigation.browser.test.tsx`, a rewritten `banner-back.test.tsx`, `input-walk.browser` and
`input-pages*.browser` at 960 × 480. Walk: the stick, every top-level page, Back's sequence, timed
in a trace. Owner: his TV's edges (D692's trimming), the feel of Left and Back. Size: large.

**Slice 4. Phone upright.** The 72 px bar with labels, safe-area inset (check the page's
`viewport-fit`), the drawer stopping at the bar, bar plus drawer as the modal area, Menu toggling
at one spot, bar hidden on Play pages. Bottom room for the content and the alphabet rail; a focused
element is never under the bar (ui.md rule 4: a `covers-bottom` counterpart in
`scroll-into-view.ts`). Files: `app-shell*`, `scroll-into-view.ts`, `browse.css`, `play.css`.
Tests: browser tests at 390 × 844 with touch: bar targets, the four buttons working while open,
focus kept in drawer plus bar, content inert, bar absent on Play. Walk: Pixel 3a and iPhone,
turning between upright and on its side. Size: medium.

**Slice 5. Phone on its side.** The rail's tightened padding, the scrolling panel. Mostly CSS on
slice 2. Tests: a browser test at 844 × 390 that every rail item is in view and the panel scrolls
with the current row in view. Walk: Pixel 3a, iPhone. Size: small.

**Slice 6. Libraries in the panel.** Rows from the shell's shared libraries read (with the page's
essential data, D480), "Show on Home" off left out, at most five, as many as fit (measured once
per resize by a `ResizeObserver`, never per focus move), "All libraries (N)". Ordering per question
13. Files: `app-shell*`, `libraries-reached.ts`; server files only if 13(a) or (c). Tests: unit
tests of the choice (fit count, cap of five, hidden left out, the link's presence and N); a
browser test that the count follows the panel's height. Walk: staging's demo library on all
devices. Size: small for (d); medium with (c), plus server tests; (a) adds a migration and is
larger.

**Slice 7. The Manage page.** `/manage` (redirecting to the first page, or showing it), the
two-column frame on desktop, list then page on a phone, the list's rows with `aria-current`, the
Update pill and the needs-attention marks (question 11); TV: none. One `h1` per page: the Manage
heading and each page's own heading must not both be `h1`. Files: `router.ts`, a new
`manage-page.tsx`, the nine pages' frame only (`page.tsx` or a wrapper), `up-trail.tsx`. Tests:
router tests for `/manage`; browser tests of the list, the current row, the phone's list → page →
"‹ Manage" → list; Manage absent for non-admins and on TV; the pill and dot following "update
waiting" (`update-menu.test.tsx` moves here). Walk: desktop engines, Pixel 3a, iPhone. Size: medium.

**Slice 8. The old banner goes.** Remove what slices 2–7 left unused: `banner-back.ts` if replaced,
`banner-put-away.ts` if only the banner used it, the drop-down menu's shell code,
`app-shell-menu-place.tsx` if the Manage list replaced it, CSS. Update the README invariants that
name the banner. Tests: the suite still green; no deletion of a test whose behaviour still exists
(rule 5). Size: small.

Then the whole `make check-pr` once, a staging deploy, and a `VQ<n>` item per device behaviour only
a device confirms (the TV's Back and edges, the phone's inset and rotation), with `Verified-By`.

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
  most of slice 2's size, and they must keep asserting the same behaviour (rule 5).
- **The fit count.** Measuring the panel's free height needs layout; on TV, once per open at most.
- **Unknown:** whether a desktop window made narrow with a mouse (upright, fine pointer) should keep
  the rail at 360 px (it would, under question 5's recommendation); whether the iPhone's
  `screen.orientation` and the safe-area insets behave in an installed app (D715) as in Safari.

## 6. Rough size

| Slice | Size |
| --- | --- |
| 0. Decision and the part | small |
| 1. Shell structure | small |
| 2. Desktop rail and panel | large |
| 3. Television | large |
| 4. Phone upright | medium |
| 5. Phone on its side | small |
| 6. Libraries in the panel | small with (d), medium with (c), larger with (a) |
| 7. The Manage page | medium |
| 8. Remove the old banner | small |

Part two is not sized here; its Server and Network pages are the larger half.
