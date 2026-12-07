> **ABOUTME:** A proposal of a left rail for the app's places in place of the top bar (2026-12-04), with
> its candidates and a static mock.

# A left rail for Orpheum's places: a proposal (2026-12-04)

- **Status:** Nothing decided; the design cycle is the owner's to open ([the navigation plan](../plans/navigation-and-widgets-answers-2026-10-27.md), "Later: three ideas from a competitor's pages"). The mock is [rail-mock-2026-12-04.html](rail-mock-2026-12-04.html).

**Summary**

1. The phone's banner is already one row, about 57 px, not two. Taking it away buys a phone little, and a 64 px rail would drop its list from 3 poster columns to 2. **The phone keeps its bar.**
2. I recommend **candidate B**: a rail at the left wherever the window is 600 px or wider *and* wider than tall. That covers the TV, a computer, and a tablet or phone turned on its side. An upright tablet keeps today's top bar.
3. On the Fire TV the rail gives the list back the banner's 60 of 480 CSS px. That is about 20 % more poster rows on screen, and still six columns. A computer at 1440 × 900 keeps seven columns and gains a little height.
4. The lead's first view, "a rail from tablet width up", loses on an upright 820 px tablet. It goes from 5 columns to 4, and from about 19 posters on screen to about 14. That is why B tests for "wider than tall" rather than width alone.
5. Collapsed, the rail is 4 rem (64 px) of icons with small labels. It expands to 15 rem (240 px) over the page, with a scrim, and never by hover. It opens when a key or the remote moves focus into it, or by its button. On the TV it opens with no animation.
6. The rail asks you to move three things: the tray's signs (D280's "top-right"), the one menu ("on the right"), and the Home mark that focus starts on. Look 1 for the design cycle is the collapsed rail alone, on the TV and a computer.

The mock is [rail-mock-2026-12-04.html](rail-mock-2026-12-04.html). It is one static file with the app's real tokens and icons. A switch on it changes between Today, A, B and C. Resize the window to see each layout.

---

## 1. Today's layout and what the banner costs

The banner is `header.app-shell__banner`, sticky at the top: the Home mark, the places Films, Series and Libraries as icons, then the realm, the status tray's signs, and the menu. Its height below is worked out from `app-shell.css` and `tokens.css`, not measured on a device. The code's own fallback for `--banner-height` is 3.75 rem (60 px).

- **Phone, 390 × 844** (Safari shows about 390 × 660 between its bars): one row, about **57 px**. That is 12 px above the row, a 44 px row and a 1 px line. It is 7 % of the screen, or about 9 % of what Safari shows.
  - The CSS comment and the test "lays out a phone … in one row" (`app-shell.browser.test.tsx`) both say one row. The owner, 2026-10-28: "using just icons for the top bar links so that they can all go on one line".
  - `useBannerHeight`'s comment ("two on a phone") and the comment over `.app-shell__banner` ("the places for watching below") are stale. They should be corrected whatever is chosen.
- **Tablet, 820 × 1180**: one bar, about **60 px**, 5 % of the height.
- **Computer, 1440 × 900**: about **60 px**. That is 7 % of the window, or about 7.3 % of what the browser shows.
- **TV, 1920 × 1080 Fire TV**: Silk lays the page out at 960 CSS px wide at device pixel ratio 2 (the `tokens.css` comment: "Six posters across Silk's 960-pixel page").
  - The banner is **60 of about 480 CSS px**: 12.5 % of the picture, 120 of 1,080 device pixels.
  - The UI audit of 2026-11-04 put "the bar plus Silk's toolbar" at 240 of 1,080 device pixels. Silk's own toolbar is beyond our reach.

```
390 phone                  820 tablet                         1440 computer / 960 TV
+------------------------+ +-------------------------------+ +-------------------------------------------+
|@ [F][S][L]   !  T  C  =| |@rpheum [F][S][L]  realm ! T C =| |@rpheum [F][S][L]         realm  ! T  C  = |
+------------------------+ +-------------------------------+ +-------------------------------------------+
| Films                 #| | Films                        #| | Films                                    #|
| [ ] [ ] [ ]           A| | [ ] [ ] [ ] [ ] [ ]          A| | [ ] [ ] [ ] [ ] [ ] [ ] [ ]              A|
| [ ] [ ] [ ]           B| | [ ] [ ] [ ] [ ] [ ]          B| | [ ] [ ] [ ] [ ] [ ] [ ] [ ]              B|
+------------------------+ +-------------------------------+ +-------------------------------------------+
@ Home mark  F/S/L Films, Series, Libraries  ! needs attention (admin)  T Watch Together  C Cast  = menu
Right edge: the alphabet rail (#, A, B, ...)
```

## 2. The candidates

The column counts below are worked out with the list's own CSS: `browse.css`'s poster minimums (88 / 128 / 168 px), gaps, and alphabet-rail gutter. The mock confirmed them in Chromium at 820, 960 and 1440.

| Window | Today | A: rail from 600 px | B: rail when wider than tall | C: B + phone bottom bar |
| --- | --- | --- | --- | --- |
| 390 × 844 phone | 3 col, 102 px | 3 (today's bar) | 3 (today's bar) | 3, bar moves to the bottom |
| 844 × 390 phone on its side | 5, about 1.0 row | 5, about 1.25 rows | 5, about 1.25 rows | as B |
| 820 × 1180 tablet upright | **5, 137 px, about 19 on screen** | **4, 161 px, about 14 on screen** | 5 (today's bar) | as B |
| 1180 × 820 tablet on its side | 7, 146 px | 7, 138 px | 7, 138 px | as B |
| 1440 × 900 computer | 7, 182 px, about 15.6 on screen | 7, 175 px, about 17.4 | same as A | as B |
| 960 × 480 TV | **6, 138 px, about 9 on screen** | **6, 129 px, about 11** | same as A | as B |

"On screen" is columns × the poster rows that fit below the bar. A rail of 72 px or more would cost the TV its sixth column, so the collapsed rail is held to 4 rem. With the rail, the page's left margin is not added on top of it: the content starts 12 px after the rail.

### Candidate A: a rail from 600 px, the phone unchanged (the lead's first view)

```
820 upright tablet (A)            1440 computer                         960 TV, rail focused
+----+--------------------------+ +----+---------------------------------+ +---------------+--------------+
| >> | Films                   #| | >> | Films                          #| | << Collapse   |  [ ] [ ] [ ]#|
| @  | [ ] [ ] [ ] [ ]         A| | @  | [ ] [ ] [ ] [ ] [ ] [ ] [ ]    A| | @ Orpheum     |  [ ] [ ] [ ]A|
|[F] | [ ] [ ] [ ] [ ]         B| |[F] | [ ] [ ] [ ] [ ] [ ] [ ] [ ]    B| |[F Films]      | (scrim)      |
| S  | [ ] [ ] [ ] [ ]         C| | S  | [ ] [ ] [ ] [ ] [ ] [ ] [ ]    C| | S Series      |              |
| L  |                          | | L  |                                 | | L Libraries   |              |
|----|                          | |----|                                 | |---------------|              |
| !  |                          | | !  |                                 | | ! Attention   |              |
| T  |                          | | T  |                                 | | T Together    |              |
| C  |                          | | C  |                                 | | C Casting     |              |
| =  |                          | | =  |                                 | | = Menu        |              |
+----+--------------------------+ +----+---------------------------------+ +---------------+--------------+
390 phone: today's one-row bar, unchanged.
```

- **Widths.** Collapsed 4 rem (64 px): a 24 px icon over a 0.6875–0.75 rem label, each entry at least 44 px tall. Expanded 15 rem (240 px).
- **What is in it, top to bottom:**
  - the expand button (computer and touch only)
  - the Home mark: the laurel, with the wordmark when expanded
  - Films, Series, Libraries
  - a line, then the tray's signs: needs attention for an admin, Watch Together, Cast. They keep their white and status-blue colours and their pulse.
  - the one menu, at the foot
  - the realm, shown when expanded
- **The menu's entries** stay in the menu, unchanged: who is signed in, Manage (Update with its "!" inside it, D462 §8), Develop, This device, Account, About, Report a problem, Switch household, Sign out (which confirms). It opens as a pop-up beside the rail. Libraries stays a drop-down when there are two or more libraries.
- **How it expands.**
  - A key or the remote moving focus into the rail expands it. Moving out collapses it.
  - The button at the top expands it and holds it open until the button, the scrim, Escape or a choice closes it.
  - A pointer's hover does nothing (ui.md rule 3; principles §37). A tap or click on an entry just goes there.
  - Expanded, it lies over the page with the scrim (`--color-backdrop`), so the grid is never laid out again. On a computer it widens over `--duration-quick` (120 ms), which reduced motion makes 0. On the TV there is no animation at all (§5).
- **Play page.** Where the film plays in the page, the rail stands at the left as the banner stands at the top today, and carries Cast and Watch Together (D555 §9's "the top bar shows when the page is not full screen", with the rail in its place).
  - Full screen hides it, as it hides the banner today. Over full screen, Watch Together's sign stays in the overlay's buttons row (D538 §7).
  - On the TV a 16:9 picture gets about 14 % larger (480 px tall instead of 420). On a computer at 1440 it gets about 3 % smaller (64 px narrower).
  - `play-castee.css`'s `inset: var(--banner-height, 0) 0 0` becomes an inset from the start edge.
- **The alphabet rail.** No clash: one is at the left, the other at the right. In the rail layout `--banner-height` is 0, so the letters stand the full height and grow up to their 1.25 rem cap (on the TV, 12 px instead of 11 px).
- **Columns.** The phone is the same. The upright tablet loses one (5 to 4). The computer and the TV are the same in columns and gain height.

### Candidate B: a rail where the window is wider than tall (recommended)

Everything in A, except the rule for when the rail shows: `(min-width: 600px) and (orientation: landscape)`. The app already has the upright test (`uprightQuery`, `input-mode.ts`).

- An upright tablet (820 × 1180) keeps today's bar and its five columns.
- A phone on its side (844 × 390) gets the rail. There the banner costs most: 60 of 390 px. D556's phone-on-its-side Play page ("it's OK if it has to scroll") gains that height. The rail pads for the notch with `env(safe-area-inset-left)`.
- Turning a tablet changes the layout. That is the same change the poster sizes already make at 600 and 1200 px, and the page keeps its place.

```
820 upright tablet (B)                     1180 tablet on its side (B)
+-------------------------------+         +----+------------------------------------+
|@rpheum [F][S][L]  realm ! T C =|         | >> | Films                             #|
+-------------------------------+         | @  | [ ] [ ] [ ] [ ] [ ] [ ] [ ]       A|
| Films                        #|         |[F] | [ ] [ ] [ ] [ ] [ ] [ ] [ ]       B|
| [ ] [ ] [ ] [ ] [ ]          A|         | S  | ...                                |
+-------------------------------+         +----+------------------------------------+
```

### Candidate C: B, and a bottom bar on an upright phone

On an upright phone the places move to a bar at the bottom: Home, Films, Series, Libraries, Menu. It is 56 px tall plus the safe-area inset, with labelled cells at least 48 × 56. That is option A of [phone-bottom-bar-2026-11-04.md](phone-bottom-bar-2026-11-04.md), with Search taken out (D349).

The tray's signs sit at the top-right of the page and scroll away with it. Placed there they must keep clear of the alphabet rail, which the mock shows is a near thing.

```
390 phone (C)
+------------------------+
|              !  T  C  #|   <- scrolls away
| Films                 A|
| [ ] [ ] [ ]           B|
| [ ] [ ] [ ]           C|
+------------------------+
| @   [F]   S    L    =  |   <- fixed, 56 px + inset
+------------------------+
```

- It costs the same height as today's bar, 56 against 57 px. It moves where the costs fall, rather than saving any.
- The places come under the thumb, as in every phone app the earlier research checked (Netflix, YouTube, Plex, Paramount+, Disney+).
- iOS 26 Safari is reported to not draw `position: fixed` content under its floating controls (Apple Developer Forums 800798, cited in the 2026-11-04 research). That is a device risk C must be walked for.
- It overturns the phone's one-row bar and the owner's "a quarter closer" spacing (§7). It is offered as a later look, not as a first one.

## 3. Keyboard and remote

- **Where focus starts.** On the Home mark, now the rail's laurel. The owner, 2026-11-26 (D556 §4): "I'd like the home icon on the top bar to start out highlighted on TVs, and selected but not showing the ring on desktop. All keyboard movement happens from there and begins highlighting."
  - The opening mark (`openingMark`, `focus-navigation.ts`) does **not** expand the rail. Expanding at launch would cover the page the person came to see.
  - "The first arrow starts in the main content" stays (README; Mercury's study says the same: launch to content).
- **Left from the first column** goes into the rail **at the place marked current** (Films on Films). The geometric engine alone would pick the nearest entry by height. A remote's Left from the third row would land on Cast, so this is a new rule: entering the rail lands on `aria-current`. The mock does this.
- **Right from the rail** goes back to what last had focus in the page. That is the existing rule: "an arrow into a container or the main content goes back to what last had focus there" (`data-focus-memory`).
  - Up and Down move within the rail and stop at its ends.
  - Left in the rail goes nowhere.
- **Back on a list.** VQ375's rule moves to the rail. Back focuses the rail's current place and expands it, shown as an arrow's focus is. Back again, from the rail, goes back as it does from the banner today. `holdBack` in `banner-back.ts` stands; only "the banner" becomes "the rail".
- **No trap.** The expanded rail is not a modal layer. Right, Tab and Back all leave it, and leaving collapses it. Escape on a keyboard collapses it and returns focus to the page.
- **Up from the top of a page.** Today "Up from a list shorter than a row reaches its tools, and Up again the banner". In the rail layout, Up at the page's top stays put, and Left reaches the rail.
- **Named rules and tests that change:**
  - `data-focus-covers-top` / `clearOfTheBannerPx`: the rail must not carry the mark. Otherwise the "cover's" bottom is the window's bottom and nothing could scroll clear of it. This is the one real trap in the work.
  - The containers: the rail is a `data-focus-container` as the banner is.
  - Tests:
    - "goes Up from a list shorter than a row to its tools, and Up again to the banner" (`input-pages.browser.test.tsx`)
    - "Down from the way up" (`focus-navigation.browser.test.tsx`), re-run
    - `banner-back.test.tsx`, VQ375
    - `page-walk.browser.test.tsx` (it must walk the rail)
    - the opening-mark tests
  - New tests:
    - Left from the first column lands on the current place
    - Right returns to the remembered poster
    - focus expands the rail and hover does not
    - reduced motion

## 4. Accessibility

- **Landmarks.** The rail stays one `header` (the banner landmark) holding the `nav`. The README invariant "a banner with the product name and the menu, and one `main` landmark" then still holds. The tray stays a labelled group inside it.
- **Labels.** Each entry has its visible label, small when collapsed and full size when expanded. That gives it its accessible name: the owner, 2026-11-04, "labelled places instead of icons are fine". The icons stay `aria-hidden`. The button has `aria-expanded` and `aria-controls`.
- **The current place** is `aria-current="page"`, marked by a 3 px accent bar at the rail's edge rather than by colour alone. It is the vertical form of today's underline.
- **A sign with a problem** keeps ui.md rule 13: the warning icon and ", needs attention".
- **Targets.**
  - Collapsed entries are 64 × 52 px. They are never under 44 px tall (ui.md rule 2), which on the TV's 480 px height they need to be: nine entries at 52 px do not fit, nine at 44 px do.
  - Expanded entries are 228 × 52.
  - The bottom bar's cells (C) are 78 × 56.
- **Focus ring.** It keeps its 6 px of room inside the rail, which inset its entries 6 px from each edge. The mock does this.
- **Motion.** Only `--duration-quick` is used, which reduced motion makes 0. The TV gets no transition at all.
- **Contrast.** Muted labels are `#a3a3ad` on `#1c1c20`, about 7 : 1 (computed). The current place's label is `--color-text`.

## 5. Risks and costs

- **Files.**
  - `app-shell.tsx`: the places, the tray and the menu laid out on a column, with one drawing and two layouts, so D476's "draw once" stands.
  - `app-shell.css` (a rail block beside today's; the phone's rules untouched), `status-tray.css`, `browse.css`, `play-castee.css`.
  - `use-banner-height` (it writes 0 in the rail layout), `focus-navigation.ts` (covers-top, entering at the current place), `banner-back.ts` (the selector only, if the rail stays the same element).
  - The drop-down's placement, to open beside the rail.
  - `ui-gallery`.
- **Tests.**
  - `app-shell.test.tsx`, `app-shell.browser.test.tsx`
  - `status-tray.test.tsx`
  - `input-pages`, `focus-navigation`, `page-walk`, `banner-back`
  - `play-layout` (it asks for `.app-shell__banner` and that the stage stands below it)
  - `player-widgets`, `up-trail`, `input-walk`, `poster-grid`, `play-next-full-screen`
  - the layout tests at 360, 1280 and 1920
- **Rough size.** 800 to 1,200 changed lines including tests. One batch, plus walks on the Fire TV, a phone on its side, and a computer (new VQ items).
- **The Fire TV.** Silk has shown freezes on page work before (`page-freezes.ts` exists to report them). The rail is built so expanding costs it least:
  - It is `position: fixed`, so the grid is never laid out again.
  - The expanded state lies over the page rather than pushing it.
  - On the TV it switches with no transition, and the scrim is a flat colour with no blur.
  - A width transition would lay out only the rail's dozen entries. An animated `box-shadow` or `backdrop-filter` over the page is what to avoid.
  - Look 2 is where a slow open would show. If it does, the fallback is to show the labels with no scrim and no shadow.
- **Discoverability.** NN/g found hidden navigation used less and tasks slower: 27 % against 48–50 % on a computer. The collapsed rail is never hidden, since its icons and labels stay visible, so it avoids that finding. A hamburger-only rail would not.

## 6. Recommendation and questions

**Recommendation: B.**

- It gives the screens that have height to spare back their 60 px, where they are short of it: the TV, a phone or tablet on its side, a laptop.
- It costs no columns there.
- It leaves the two upright cases, phone and tablet, exactly as they are, where a rail would cost a column.
- It follows what the platforms now do. Android's guidance is a bottom bar or top bar when compact, and a rail at medium and expanded sizes. Plex brought its left navigation back on TVs in August 2026 after a backlash. Most paid streaming apps on TV use a collapsed icon rail (Mercury).
- Against it: Netflix moved its TV navigation to the top in 2025 and YouTube TV removed its side navigation in 2023. That is why look 1 is cheap and judged on the owner's own TV before anything else is built.

**Questions for the owner** (my recommended answer after each):

1. Where should the rail show: from 600 px whatever the window's shape (A), or only where the window is wider than tall (B)? *B.*
2. May the tray's signs move from the top-right (D280) into the rail, under the places? *Yes. Same colours and pulse, one press away as now.*
3. May the one menu move from the right to the rail's foot? *Yes. It stays one menu.*
4. When the rail expands, should it lie over the page with a scrim, or push the page aside? *Over the page. Pushing lays the grid out again on the Fire TV.*
5. Should the collapsed rail show small labels under the icons? *Yes. The owner, 2026-11-04: "labelled places instead of icons are fine", and Mercury found TV icons hard to identify.*
6. An upright phone: keep today's one-row bar (A/B), or try a bottom bar (C)? *Keep the bar. Try C only as the last look, if wanted.*
7. Back from the rail: go back as from the banner today, or first collapse the rail? *Go back as today. Collapsing first would make Back on a list take three presses.*
8. Should the TV show the rail's expand button? *No. Focus expands it, and a remote cannot hover.*

**Order of looks for the design cycle** (`touch .claude/.cache/check-deferred`; each look is edit, typecheck, `./staging quick`):

1. **The collapsed rail alone, by B's rule.** Places, tray and menu in it, no expanding yet, the engine's arrows as they are. Judge it on the Fire TV, a computer, and a phone on its side. This is the smallest thing that shows whether the room gained is worth it.
2. **Expanding.** By focus and by the button, over the page with the scrim; on the TV with no animation. Judge the TV's speed.
3. **Focus rules.** Left lands on the current place, Back on a list to the rail, the opening mark, the Play page beside the rail, and full screen.
4. *(If wanted)* A's rule on an upright tablet, to compare with B.
5. *(If wanted)* C's bottom bar on an upright phone, walked on an iPhone for the iOS 26 risk.

## 7. The owner's words about the banner, and what this does to each

| Owner, date | Quote | This proposal |
| --- | --- | --- |
| 2026-12-04 | "I'm also beginning to wonder if it might be better to have the various sections on the left-hand side with an expandable rail … I just worry about real estate on small screens like phones." | Answered: a rail where there is width to spare, none on an upright phone. |
| 2026-10-11 (AppShell) | "consolidate all the extra functionality into a single pull-down menu on the right" | **Moves**, and asks to overturn "on the right" in the rail layout. Still one menu. |
| 2026-10-11 (D280) | "Maybe an icon on the top-right? A silhouette of two heads facing each other" / "a status tray might be in order, with a standard status tray icon color (maybe some kind of light blue?)" | Colour and icon **kept**; "top-right" **asks to overturn** in the rail layout (Q2). |
| 2026-10-11 (BannerEnd) | the tray had fallen into the row of places on a narrow window | **Kept**: the tray is its own group below a line. |
| 2026-10-17 | development items behind a setting | **Kept**. |
| 2026-10-25 (HomeLogo) | no Home entry; the logo, underlined at home, is the way home | **Kept**; the underline becomes the rail's edge bar. |
| 2026-10-28 | "reduce the orpheum text to just the logo when the screen is small" | **Kept**: the laurel collapsed, the wordmark expanded. |
| 2026-10-28 (WatchingPlaces) | "the laurel logo should go on the lower row … since it belongs with the library links. That should be a single component, made up of an immovable home link and a scrollable set of other links that fills the row's free space" | **Kept** on the phone; in the rail the laurel stands with the places. |
| 2026-10-28 | "using just icons for the top bar links so that they can all go on one line" | **Kept** on the phone (A, B); C asks to overturn it. |
| 2026-10-28 | "the new icons are darker than the cast and watch together ones. Also the two icon sets aren't vertically aligned" | **Kept**: one white, one column. |
| 2026-10-28 | "The icons on the right highlight on mouse-over while the ones on the left do not." | **Kept**: every rail entry raises on hover (but never expands). |
| 2026-10-28 | "the top bar stuff is overlapping" | **Kept** on the phone. |
| 2026-10-28 | "the top icons on the phone feel too far apart, regardless of the available real estate. Try putting them about 1/4 closer" | **Kept** on the phone; C asks to overturn. |
| 2026-10-28 (LibrariesMenu) | "make the libraries icon a menu that lists the libraries under it" | **Kept**. |
| 2026-10-28 (MainMenu) | "the menu should share code with it, the only real difference being that there's no extra visual indicator that it's a dropdown" | **Kept**. |
| 2026-10-30 | "Selecting 'sign out' should open a confirmation" | **Kept**. |
| 2026-11-04 | an arrow searches the main content whole before the banner | **Kept**. |
| 2026-11-04 (UI audit) | "labelled places instead of icons are fine, but a phone's screen is small, and a place that opens a submenu costs presses" | **Kept**: labels in the rail, no new submenu. |
| 2026-11-11 | the iPhone's two images for the logo | **Kept**. |
| 2026-11-13 (D476) | "It shouldn't be necessary to render the admin things separately" | **Kept**: one drawing. |
| 2026-11-20 | the admin's account at the discovery, in the menu | **Kept**. |
| 2026-11-21 (VQ375) | "Pressing back while on a film list should bring the cursor to the top bar, over whichever item the view belongs to" | **Moves** to the rail's place (asks to read "top bar" as "the bar"). |
| 2026-11-26 (D556 §4) | "I'd like the home icon on the top bar to start out highlighted on TVs, and selected but not showing the ring on desktop. All keyboard movement happens from there and begins highlighting." | **Moves** to the rail's laurel, which it does not expand. |
| D555 §9 | "The top bar shows when the page is not full screen, and carries cast and Watch Together" | **Moves**: the rail in its place. |

## Sources

- Nielsen Norman Group, "Hamburger Menus and Hidden Navigation Hurt UX Metrics" (2016): https://www.nngroup.com/articles/hamburger-menus/
- Android Developers, "Build responsive navigation": https://developer.android.com/develop/ui/views/layout/build-responsive-navigation
- Android Developers, TV design, "Navigation drawer": https://developer.android.com/design/ui/tv/guides/components/navigation-drawer
- 9to5Google, Material 3 Expressive navigation (2025-05-14): https://9to5google.com/2025/05/14/material-3-expressive-navigation/
- Plex forum, "Navigation Updates Coming to Preview Users" (2026-08-17): https://forums.plex.tv/t/navigation-updates-coming-to-preview-users/941751 ; Neowin's report: https://www.neowin.net/news/plex-reverts-tv-app-layout-after-intense-user-backlash/
- Plex support, "Customizing Plex Web": https://support.plex.tv/articles/customizing-plex-web/
- Netflix Tudum, the new TV layout (2025): https://www.netflix.com/tudum/articles/netflix-new-tv-layout
- TechCrunch, YouTube TV removes side navigation (2023-01-18)
- Mercury, "Designing great streaming TV apps, part 2: top or left navigation": https://blog.mercury.io/designing-great-streaming-tv-apps-pt-2-top-or-left-navigation/
- Apple Human Interface Guidelines, Sidebars and Tab bars: https://developer.apple.com/design/human-interface-guidelines/sidebars , https://developer.apple.com/design/human-interface-guidelines/tab-bars
- In the repository:
  - [phone-bottom-bar-2026-11-04.md](phone-bottom-bar-2026-11-04.md) (phone apps' bottom bars; iOS 26 fixed-position report)
  - the UI audit of 2026-11-04
  - D138 (a Plex user: "30+ years of UI layout has categories on the left")
  - D280, D349, D364, D476, D538, D555, D556
  - `ui.md`; `app-shell.tsx` and `app-shell.css`; `browse.css`; `tokens.css`

Notes on the outside pages are cached in `/yoloai/cache/rail-research/notes-2026-12-04.md`.
