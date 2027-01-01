# @orpheum/web

The web client: the browser and phone interface, served embedded by the core. MPL-2.0.

## Invariants

- **The page a film is played from stays under its Play page, hidden** (`src/kept-page.tsx`, D637):
  Home, a library's list, a title's and a person's page are kept in an
  `<Activity mode="hidden">` while Play shows, so Back finds the very page, not one drawn again
  (1.7–2.8 s on a Fire TV stick), focus on the card played and the window where it was, put back in
  the first frame it shows in, not in the commit that shows it, which it laid out whole. Hidden, it
  runs no effect, so no poll, timer, observer or listener; shown again, its reads read again, the
  tab's answer showing meanwhile, and an unchanged answer draws nothing again (`useResource`). A
  series' page is not kept (D367 §9), nor any account, Watch Together, cast or administrator's
  page. `kept-page.test.tsx`, `kept-page.browser.test.tsx`.
- **Who is here is decided in one place** (`src/who-is-here.ts`, D246 §3): someone signed in, a
  guest by link, or no one, one value from the session's token, the route and the membership this
  browser keeps (`whoIsHereOf`, `useWhoIsHere`). The app routes by it and every component asking
  reads it; a check written by hand, whether there is a token or a guest by link to play for, fails,
  but in the files listed beside it, each with why it needs the token itself or runs outside React.
  `who-is-here.test.ts`.
- **No picture-in-picture in any browser, until it is redesigned** (D773 §1): every video a film
  plays in carries `disablePictureInPicture` (`src/film-stage-video.ts`, `src/film-player.tsx`,
  `src/bare-player.tsx`); the player's ← leaves the player, the film stopped and its place kept;
  the bar's ▶ opens the film's Play page, playing. Firefox ignores the attribute
  (idiosyncrasies.md). `film-player.test.tsx`, `player-back.test.tsx`, `now-playing.test.tsx`.
- **Every dangerous action asks first, in the one confirm** (`src/confirm-button.tsx`, ui.md rule 8,
  D538 §4, D278 §4): `ConfirmButton`, outlined in the irreversible red, sends nothing and opens
  `ConfirmDialog`, which says what will happen, its foot "Cancel", first and focused (the owner,
  2026-11-22: "the confirmation defaults to not doing it"), then the action, filled red and marked a
  dangerous action; only that acts. One disruptive but harmless (a restart, a new link, signing out,
  a rescan) is plain, and starts on Cancel too. Deleting, removing, revoking, withdrawing, ending,
  resetting, signing out, stopping a job and removing what a scan did not find all go through it,
  as do moving a folder's records once its dry run reports, the report its body, and leaving another
  session to join one (D822 §6, §7), and the irreversible red is drawn nowhere else. It is the one component for every confirm (the
  owner, 2026-12-24: "confirm destructive action. It has one normal button that aborts the
  operation, and one red button that confirms the operation"; "Make all destructive confirm dialogs
  the same component, and have a test for that"): `confirm-button.test.tsx`, "draws Cancel, plain
  and first, then its action, red and marked a dangerous action, and nothing else", holds its two
  buttons, and `dangerous-actions.test.ts`, "asks with the Dialog's confirm only in the confirm",
  "marks a dangerous action in a dialog only in the confirm" and "draws an alert dialog outside the
  confirm only as a notice, with no dangerous action", that no part makes one by hand.
  `dangerous-actions.test.ts` lists every one,
  `confirmed-actions.test.tsx` presses them, `dialog-parts.browser.test.tsx` and
  `confirm-button.browser.test.tsx` drive the confirm by every input; `your-devices.test.tsx`,
  `library-root-states.test.tsx`, `watch-together.test.tsx`.
- **A queued job's line in Activity says what it waits on once, beside its last error** (`src/jobs.tsx`):
  the server's `waitingOn` (a snooze, a bump, a give-back) as "Waiting: ...", shown only when no
  `waitingFor` (a destination that is down) already says the wait, and the last error stays.
  `jobs.test.tsx`: "says what a queued job waits on when no destination is down, beside its last
  error, and never twice".
- **Every setting saves at once, the admin's too** (the owner, 2026-11-04, Q5): no page has a Save
  for a setting; a choice saves as it is made, typing on Enter or on leaving its field, and nothing as the page closes or the person moves away (D538 §9), and
  its `StatusNote` (`src/status-note.tsx`, `useSaveState`) says "Saved" beside it, or the refusal in its place. A creation
  (a library, an invitation) keeps its one Create. Settings shows each setting in one column, its
  name in the person's words above its key (`locales/en-setting-labels.ts`, every setting's held by
  `src/locales/setting-words.test.ts` and `TestRegistry_ItsSettingsAndSectionsAreTheSharedFiles`). A setting changed from its default has Use
  the default beside it, and only then; a plain confirm asks first, naming the value and the
  default, as setting it again undoes it (ui.md rule 8), and focus stays in its row as the button
  goes. What it is for only tells, its default named, Done alone (the owner, 2026-11-23, revamp
  question 16). A section's page arrives on the setting its address names, else on its first
  setting (revamp question 20). Settings is one short page, the rest behind Advanced settings'
  warning, and an address naming a setting the short page does not show leads there (D836).
  `src/settings.test.tsx`, `src/settings-short.test.tsx`, `src/settings-unread.test.tsx`,
  `src/settings-pages.browser.test.tsx`, `src/page-walk-manage.browser.test.tsx`.
- **Anyone signed in reports a problem to the household's admin, who alone reads it** (D524 §2,
  §4): _Report a problem_ is among the person's own rows for a person signed in and in the player's ⚙, which
  adds where the film stood as it was chosen; it sends their words, the page, the device's facts
  and the page's own recent failures (`recentFailures`, D590 §2) (`src/problem-report.tsx`). Diagnostics › Problem reports lists them, and each downloads shareable or
  full at a press of one or the other, neither the default, the other library's names only in the
  full form and only when asked. A report that suggests a file's sound offset (the Sound menu's
  Tell the admin, D537 §5) says it, and its Apply to everyone, at a confirmed press, sets the file's
  offset for every person through the one call the Sound menu's Make it everyone's makes
  (`setEveryonesSoundOffset` in `src/file-sound-offset.tsx`, D537 §2).
  `src/problem-report.test.tsx`, `src/player-menus.test.tsx`,
  `src/system-problem-reports.test.tsx`.
- **What the navigation holds is one answer, worked out apart from any drawing of it**
  (`src/navigation-places.ts`, D722 §1, §4, §8–§11): the form is a television's whatever its width,
  tabs at a phone's width, else the rail; a rail and a television's show the first favorites that
  fit, five at most, then Libraries, and a rail alone has an admin's Attention, while something
  needs it, and Admin; a phone's tabs are every library while there are three at most, else the
  first two favorites and Libraries; in a library with no place of its own, Libraries is where the
  person is. It reads neither the window nor the user agent. `src/navigation-places.test.ts`.
- **Imports packages by name, never another app.** `app-not-to-other-app` and
  `not-into-another-package-by-path` (`web/.dependency-cruiser.cjs`).
- **Server calls go through `@orpheum/sdk`.** `no-restricted-globals` (`fetch`,
  `WebSocket`, `EventSource`, `XMLHttpRequest`).
- **A value kept for a listener or timer set up once is `useLatest`'s** (`src/latest.ts`), kept in
  a layout effect so an event as soon as the page is drawn meets the drawn page's value: a passive
  effect may run a while after the page shows, and a Fire TV's Back just after Up showed the player's
  controls was heard by the handler of the controls still hidden (the overlay's browser test,
  2026-11-05). `src/latest.test.tsx`.
- **A drawing reads only props, state and context** (D650 §3): the React Compiler keeps a read
  made as a component draws until its inputs change, so what changes behind the page (the
  pointer's media queries, storage, the window, an image, the address) is state read by an updater
  or an effect, or a `useSyncExternalStore` store (`useDevice` in
  `src/device-description.ts`, `useLayout` in `src/layout-decision.ts`). `src/player-overlay-pointer.test.tsx`,
  `src/card-menu-hint.test.tsx`, `src/cast-to-live.test.tsx`; the audit,
  `docs/contributors/design/research/compiler-stale-reads-2026-12-09.md`.
- **Every focusable element has an accessible name** (D188). `jsx-a11y-x` strict plus
  `control-has-associated-label`.
- **No user-visible text written inline in JSX** (D51). `no-restricted-syntax` on `JSXText`,
  on a literal with letters in a JSX child expression, and on literal
  `aria-label`/`title`/`alt`/`placeholder`. **Every key named as `t("key")` has English text**:
  `src/locales/catalogue.test.ts`.
- **A failure is told in the viewer's words, chosen by the server's code** (cut-a §5.2): a
  screen shows `problemText`'s sentence, never the server's message; an outside provider's
  refusal is told by its reason (`providerProblemText`), with who can fix it.
  `no-restricted-syntax` on `error.error.message`; `src/screen-refusals.test.tsx`.
- **A page's failures and notes reach the core's log by upload alone** (D901): `sendFailuresToCore`
  keeps each in the browser's storage and uploads what waits every 30 s by the page's session, or a
  Watch Together guest's membership; a page with neither, the sign-in page and setup among them,
  holds them until one comes and sends no stranger's report of its own (D901 §4). Connect's
  loader keeps its stranger's report (`sendFailuresToConnect`, D591). `src/failure-reports.ts`,
  `src/failure-reports.test.ts`.
- **The shell renders its navigation, the one `nav`, and one `main` landmark;** an admin's
  destinations show to an admin only (the server refuses them to anyone else). Sign out asks
  first, in the shared modal dialog, Sign out or Cancel, and only its Sign out signs out (the
  owner, 2026-10-30). **The navigation's places and signs draw together once the shell's first
  read answers** (D476), the admin's among them, from that answer alone; the navigation keeps its
  room meanwhile and the screen reads and draws as it would (the owner, 2026-11-13: "It shouldn't
  be necessary to render the admin things separately"). No form of it is a banner: the page
  starts at the window's top. `src/app-shell.test.tsx`,
  `src/app-shell.browser.test.tsx`, `src/app-shell-read.test.tsx`,
  `src/navigation-television.browser.test.tsx`.
- **A window at least 600 px wide that is no television's has the navigation's rail at the
  left** (D722 §1, D724). The rail is the one `nav`, at the left: a double chevron with no name
  that opens the panel (D724 §1), Home, the person's favorites there is room for, Libraries, Admin
  for an admin and Manage, the person's own pages, each an icon over its name, the place the
  person is at marked; what is in it is `navigation-places.ts`'s answer and nothing in the drawing
  decides it. The chevron opens the panel over the content: focus goes to its first control, the
  wordmark, a link to the About page named for it, which starts where the rows' icons do; the page
  and the rail behind it are `inert` (never `showModal`), and it has no button of its own to close
  it (the owner, 2026-12-15): it closes at Escape, at a press on its backdrop and at any choice in
  it, the wordmark among them, focus back on the rail's.
  The panel has each place where the rail has it, its name beside its icon (D724 §2), the places
  between its head and its foot scrolling where they are many, and no library the rail does not
  show (D725 §4): its Libraries row closes the panel and opens the list of libraries beside the
  rail, focus in the list and back on the rail's Libraries when the list closes, or is a link
  for a person who reaches fewer than two; at its foot, under Admin and
  Manage, it says who is signed in and to which household, one row of the others' height, the
  initial's circle where their icons stand and the two lines beside it cut short, never wrapped: a
  link to You (D755 §1), whose last row is Sign out, asking first, and whose Account page offers Switch household, where the discovery has another to go to; it closes the panel. The closed rail has the circle alone at its foot, a link to the same place (D726). The rail keeps its room, hidden and inert, until the shell's first read answers, and
  is not drawn on the Play page. `src/navigation-rail.test.tsx`,
  `src/navigation-rail.browser.test.tsx`.
- **The person's own pages open in the frame an admin's have, on the rail** (D724 §4, D725 §1;
  `src/own-frame.tsx`, drawn by `app-shell.tsx` around every screen `navigation-places.ts`'s
  `isOwnScreen` names): the rail's and the panel's Manage are a link to `/manage` and open no
  menu, marked on any of the person's own pages; `/manage` is replaced in the history by the first
  of them, Account (`firstOwnPage`), in a window with room for the list beside a page, and is the
  list alone on a phone, by the one rule of Admin's `/admin` (`src/listed-pages-start.ts`'s
  `firstPageOf`). The frame is named Manage, and its list is the person's own rows
  (`accountRows`), the pages first, the one shown `aria-current="page"`, then what is no page; Sign
  out is not among them, being the last row of You (D838 K70). A phone's drawer lists the same
  rows at its foot, Sign out last and asking first, and a television's panel its own.
  `src/navigation-rail.test.tsx`, `src/listed-pages-frame.test.tsx`, `src/app-shell.test.tsx`,
  `src/input-pages.browser.test.tsx`.
- **Admin is a page, its list beside the page chosen** (D722 §9, named Admin by D724 §3, at `/admin`
  by D725 §1; `src/listed-pages-frame.tsx`, drawn by `app-shell.tsx` around every screen
  `navigation-places.ts`'s `isAdminScreen` names). In a
  window with room: Admin's name, no heading, since the page keeps its own; then the list of an
  admin's pages in order, the admin's account at the discovery and the developer audience's UI
  gallery at its end, the one shown `aria-current="page"`; and the page beside it, unchanged.
  `/admin` there is replaced in the history by the list's first page (`src/listed-pages-start.ts`), as
  it is on a television, which has no Admin, and for whoever has none. On a phone, upright or on
  its side (`layout-decision.ts`'s `isListAlone`: a phone's width, or a window under 500 px high),
  `/admin` is the list alone under Admin as the heading, and a page the list names
  (`isListedByAdmin`) stands whole under "‹ Admin"; a page beneath one keeps its own trail,
  one way up. The rail and the panel lead to it by Server, one link, marked on any of its pages,
  and list none of them; on a phone Server is the first row of You's list, and You is the tab
  marked there (D755 §1, R81). Update's row carries the "Update" pill
  while an update waits, its name then saying so. An admin away from home is told where they
  administer in the list's place. `src/listed-pages-frame.test.tsx`, `src/update-menu.test.tsx`,
  `src/navigation-places.test.ts`, `src/app-shell.test.tsx`.
- **The rail's Libraries opens the list of the person's libraries, which changes nothing; its Edit
  leads to Your libraries, where they move them** (D722 §4, §5, D723 §5; the owner, 2026-12-15:
  "Libraries shouldn't be editable from the popup"): the list holds the favorites, the line "Only
  in this list", the rest, each by its name and no count of its titles, which the admin's
  Libraries page shows; a row is a link to its library, and a choice, Edit's too, closes the list.
  The list is not a dialog: the page is `inert` under it, and it closes at Libraries again, Escape
  and a press outside. Your libraries (`/your-libraries`, `src/your-libraries.tsx`) draws the same
  rows, each with its kind in words and its Show on Home (`src/library-shown-choice.ts`), the line
  "Only in Libraries" between. A move is one model's (`src/library-move.ts`: take, step, cross the
  line, place, drop, cancel), whatever drives it: a mouse's drag, a finger's held press, the keys
  after the row's Move, or a named action of the row's menu (`src/library-order-input.ts`). The
  shell holds the one move (`LibraryOrderMovingContext`), so it is drawn at once, in the rail too,
  and written whole by `PUT /me/preferences` when dropped; a write the server refuses puts the row
  back and says why (`src/library-order-moving.ts`). `src/library-move.test.ts`,
  `src/libraries-list.test.tsx`, `src/your-libraries.test.tsx`.
- **A window narrower than 600 px that is no television's has a bar of tabs at the bottom, and no
  drawer** (D722 §1, D755 §1): Home, Libraries and You, always three, however many libraries the
  person reaches. You is the person's circle, leads to You's list (Server first for an admin, the
  person's own pages, About, Sign out last) and carries the badge while something
  needs an admin. Libraries opens the list as a sheet over the bar; a place's tab, Escape and Back
  on the bar close it. While it is open the content alone is `inert`: the bar stays in
  reach, so the two together are what a key and a press reach. The bar
  covers the page's bottom, so the page ends above it (`--navigation-bottom-room`, which the
  alphabet rail's height loses too) and the focus engine leaves nothing focused under it
  (`data-focus-covers-bottom`, `src/scroll-into-view.ts`). Not drawn on the Play page.
  `src/navigation-tabs.test.tsx`, `src/navigation-tabs.browser.test.tsx`.
- **The rail shows no more favorites than its height holds, every item of it whole** (D722 §1):
  the area Home, the favorites and Libraries stand in is measured, Home's item and Libraries' taken
  off it, and the rest counted in items (`useFavoritesRoom`, `favoritesRoom`); a window on its
  side shows fewer than a tall one, and Libraries leads to the rest. A rail too short even for its
  fixed items keeps Home and Libraries whole and scrolls. Its panel scrolls under its head, opens
  with the place the person is at in view (`useCurrentRowShown`) and keeps a focused row in view.
  `src/navigation-rail.browser.test.tsx`.
- **A cast and a Watch Together session start on a title's page, and what is on stands in the bar
  along the bottom** (D722 §6, §7, replacing the status tray's two signs of D364 §12–§14). A title's
  page, and a series' Next up, has one Play, a link and no picker (D755 §3, `src/play-button.tsx`):
  "Play", "Open remote" while this device casts its film, "Open player"
  while the session this tab hosts or joins plays it, "Play on ‹device›" while another film is cast
  (R31); its triangle alone, but "▶ Resume from ‹position›" in words where its person stopped
  partway (D774 §6), and no From the start
  (`src/title-starts.tsx`, `src/play-goes.ts`; `src/title-starts.test.tsx`). Where it plays and
  with whom are chosen in the session sheet the bar's pill opens. A cast this device sends ending
  reads the page again, so Play says where it stood (`src/read-again-as-cast-ends.ts`;
  `src/read-again-as-cast-ends.test.tsx`). **The bar of what plays elsewhere** (`src/now-playing.tsx`, which places it; `src/now-playing-bar.tsx`) is
  drawn on every page, a guest by link's too, drawn in the shell's frame with none of its navigation and of its banners only the local network's (none while the join is asked; D816, `src/app-shell.tsx` linkGuestsFrame, `src/shell-banners.tsx`), but a
  screen standing alone and a television's Play page, whose overlay holds the pill (D752 §14, D777
  §2; `src/app-shell.tsx`); on the Play page of the film it plays, Talk and the pill alone: the
  player's controls are the bar expanded, R40. A television's is the computer's, inside
  the safe margins beside the rail and sized in shares of the width: ×, what plays, the transport and
  the pill, idle the film last played with ▶, each control in the page's arrows as any, Down from the
  page reaching it and Up leaving it, and Talk only where the television has a microphone (D777,
  amending D774 §1; `src/now-playing.test.tsx`, `src/now-playing-talk.test.tsx`,
  `src/navigation-television.test.tsx`, `src/navigation-television.browser.test.tsx`). It shows while this device
  sends a cast a receiver has taken, or its tab hosts a session or its person is a guest in one, in
  four parts, in one order (D766 §1): ×, which closes what plays (`src/now-playing-close.tsx`); what
  plays, its poster, its title and under it where it stands, its length and when it ends, one press
  that leads to its Play page, or the cast's remote; the transport, ⏮, play or pause and ⏭ for an
  episode, play or pause alone for a film (D766 §2), the same `PlayerControls` over the same source
  as the Play page's remote (`src/now-playing-read.ts`, `src/castee-film.ts`, `remote-source.ts`),
  so a press there is a press here; then Talk while in a session, and the pill, "On ‹screen› ·
  Alone" or "· Together" (D766 §3, `src/now-playing-chips.tsx`), which opens the session sheet over
  the page, which never moves (`src/session-panel-open.ts`, one for the tab, closed as the page
  moves to another address): Invite and Leave or End are there. On a computer it is one row, the
  transport centred on the window; a phone's is two, ×, the poster and the title over the transport,
  Talk and the pill, with a thin accent line of how far the film is. A cast the live connection does not vouch for now (down, or not yet
  told again on the socket open now, `useLive().isSendingToldNow`) is drawn faint after a second's
  wait and named as last heard (VQ477; `src/now-playing-last-heard.test.tsx`). The bar's
  code and words are a chunk of their own, asked for only once a cast or a session is on
  (`src/now-playing-code.tsx`, `src/now-playing-words.ts`); the session sheet's code is loaded
  ahead once the first page has shown and the browser is idle (`src/start-dialog-code.tsx`, through
  `screen-load.tsx`'s `preloadableScreen`), so a first press opens it at once, never "Loading…"
  (the owner, 2026-11-03; VQ254). A cast started on a guest's Play page of the group's film leaves
  the film to the group: it carries no film and says the guest's membership, the receiver following
  the group in the guest's part (D371 §4; `src/play-group-cast.test.tsx`; VQ193). There is no
  Watch Together page nor casting page: an old `/watch-together` address goes to the Play page of
  the group's film, else home (a guest's `/together` waits for the group's film), and `/casting` to
  the Play page of the cast's film, else home (`src/old-addresses.tsx`).
  `src/now-playing.test.tsx`, `src/now-playing-returned.test.tsx`, `src/cast-start-sign.test.tsx`,
  `src/app.test.tsx`, `src/player-widgets.browser.test.tsx`. Watch Together has no sign over the film nor dialog of its own: the session sheet's
  Watching with is its one place (D752 §4).
- **Every page's freezes of a second or more are told to the core's log** (`src/page-freezes.ts`,
  started once in `client-main.tsx`), found the one way the player finds a playback's (the SDK's
  `watchFreezes`, which loads no player: the browser's long tasks, else a timer's lateness on a shown page), with the
  screen's route name, whether a film plays and whether the page was hidden, at most one report each
  `pageFreezeReportEveryMs` (5 s), those within it told together at its end. A Fire TV's focus stuck
  on a series' season row for many presses and nothing said whether the page had frozen (the owner,
  staging, 2026-10-30; VQ198). `src/page-freezes.test.ts`.
- **The client runs under a loader of an older release** (`src/loader-interface.ts`, D308): what a
  loader hands it is a protocol, the session it keeps included, named member by member
  (`LoaderSession`), so that a member the client's own `Session` gains is no part of it until it is
  added there, optional, with its minor, and `sessionUnderLoader` answers for a loader without it;
  until then the client does not compile. v0.8.18's client called a member v0.8.17's loader lacked
  and drew a black page (the owner's production, 2026-11-29). `src/loader-interface.test.ts`.
- **The core is asked whether it works with the page before the page runs anything** (D586 §6,
  §9; `src/compat-asked.ts`): the loader asks before it runs the core's client, saying the loader
  interface it hands it and the API, and the client on the core's own origin before its first API
  call. Only an answer naming a side too old stops either, on the could-not-start page in the
  answer's words, its `recover` a link when it is a web page's; a core too old to answer, an answer
  not come in `compatWaitMs` or a page started offline goes on as before. The core states the
  loader interface its client speaks from the meta its build writes (`orpheum-loader-major`). A
  loader the client does not recognise is refused in words, as one of another major is, never
  taken for none. `src/compat-asked.test.ts`, `src/loader-run-client.test.ts`,
  `src/loader-interface.test.ts`, `src/client-failed.test.tsx`.
- **A hidden page needs its WebRTC connection as when shown only while a film plays in it or a
  cast's remote is shown** (`src/hidden-need.ts`, D482 §3): one `createHiddenNeed` in
  `client-main.tsx`, which the remotes mark through `Services.hiddenNeed` and which the transport
  reads at each try, on the core's own origin (`transport-choice.ts`) and under a loader
  (`OrpheumLoader.setNeededHidden`, since its minor 7; an older client leaves the loader reading
  whether a film plays alone). Otherwise the SDK paces its tries while hidden. `src/hidden-need.test.tsx`,
  `src/play-castee-controls.test.tsx`, `src/transport-choice.test.tsx`, `src/kept-path.test.ts`,
  `src/discovery-gate-hidden.test.tsx`.
- **A security fix the server's version lacks is a banner above every page, an admin's alone**
  (security-updates.md Part B; `src/security-update-note.tsx`): what it fixes, the command that
  installs it and the way to Updates and backups (`/update`). It is never dismissed while pending;
  Snooze for a day hides that fix's banner in this browser for a day (`update.tsx`, its storage
  wrapped so a browser that refuses it keeps the snooze for the page's life), and a new fix shows at
  once. Nobody else is shown it, nor is the server asked for them. A newer release with no security
  fix is no banner, only Manage's Updates and backups entry and its pill.
  `src/security-update-note.test.tsx`.
- **A version the publisher withdrew is a banner above every page, an admin's alone, built as the
  security fix's is** (D852 §2; `src/withdrawn-note.tsx`): the version and why, and What to do, the
  way to Updates and backups, never dismissed while withdrawn and snoozed for a day per version.
  Updates and backups says the publisher's advice (`src/withdrawn-advice.tsx`): the canned fix it
  chose, its own words, or both, never a default (§3); going back, the command or the pin, and the
  restore it needs said as a fact with the copy's name and what is lost, linked to the install
  guide's steps, never done for the admin (§5). `src/withdrawn-note.test.tsx`.
- **Backups are Updates and backups' second part** (D835 §3, K47; `src/update-backups.tsx`): the
  newest backup the server made (`lastBackupAtMs`), said as needing fixing where Overview
  has `backupOld`; Back up now, which asks for one at once without the keys; the settings of how
  often and how many; that backups stay on the server; and Move to another machine, the backup with
  the server's keys behind its warning. `/update?part=backups`, where the attention lines lead, has
  focus arrive on Back up now (K11). `src/update-backups.test.tsx`.
- **Failures of unknown cause piling up raise an admin's Attention and have no banner** (D517,
  D722 §8; `useAttentionCount`, `src/attention-count.ts`): while any kind's alert is raised,
  GET /needs-attention says `unknownFailureAlertCount` above 0 and the navigation's Attention
  counts it, leading to Overview, whose line leads to Diagnostics › Unexplained failures. `src/cast-start-sign.test.tsx`.
- **What needs an admin is said by the navigation, to an admin alone** (D722 §8;
  `src/attention-count.ts`, `src/navigation-place-items.tsx`, `src/navigation-panel.tsx`,
  `src/navigation-parts.tsx`): while anything does, a waiting update among it, the rail carries
  an amber Attention named "N issues" ("1 issue"), straight to the page of them; the open
  panel holds a row saying the same, and a phone's You tab carries the warning's mark and says
  the count after what it does (R81). A television shows none of it. Nobody
  else's page asks the server for it. The shell's first read carries an admin's count
  (`attentionCount`), not the lists, which Overview and Admin's list read themselves (D723
  §5). `src/navigation-rail.test.tsx`,
  `src/navigation-tabs.test.tsx`, `src/navigation-television.browser.test.tsx`,
  `src/app.test.tsx`.
- **Overview lists what needs the admin in one flat list, then the server at a glance** (D538 §12,
  D831 K10–K15; `src/overview.tsx`, `src/attention-lines.ts`, `src/attention-list.tsx`): Server's
  first page, at `/overview` (`/needs-attention` moves there). GET /needs-attention's items, the
  problems first, with the warning icon, then the notices, each a link to the exact place it is
  fixed: a doctor's finding to its check on Diagnostics › Checks (`/diagnostics/checks?check=`),
  work failing to Activity's failed jobs, a service not answering to Activity, a machine's fault, a
  full disk, stuck work and a machine too slow to convert to This machine (`/system?node=`),
  unexplained failures and new problem reports to their Diagnostics pages. No line names a path nor
  the server's raw text: a folder is said by its last part (K15). Titles to check names up to five
  titles of a kind and no count line (K12). A kind this app does not know is skipped; with nothing,
  it says "Nothing needs you." in one line (K10). At a glance (K13): one line to each real disk, the
  media's first, then the prepared videos', then Orpheum's own (`realDisks`); how each machine
  converts video, named only where two or more do (K7); the last backup; the version; and the jobs
  running now (GET /jobs's `activity`). The navigation's Attention counts from the pages where the
  server sends them, and each place in Admin's list is marked while its page has anything, the icon
  at its end and ", needs attention" in its name, no number (`src/listed-page.tsx`).
  `src/cast-start-sign.test.tsx`, `src/overview.test.tsx`, `src/listed-page.test.tsx`.
- **Diagnostics is an index of its pages, Copy details first** (D837 K60–K66;
  `src/diagnostics.tsx`): at `/diagnostics`, Server's last entry, with Activity (`/jobs`) and This
  machine (`/system`) beneath it. Copy details, its main button, copies GET /diagnostics/details's
  text, the shareable report of now (K61); a browser that refuses is shown it to select. Then one
  row to each page with its one-line summary: Checks (`/diagnostics/checks`, doctor's findings,
  `src/system-findings.tsx`), Activity, Problem reports, Unexplained failures, Resource use (the
  day's CPU drawn as a line above the same hours in a table, K66), This machine, Debug tools
  (`/diagnostics/debug-tools`; `/developer` moves there), and the UI gallery while the developer's
  pages are shown. Each page has Diagnostics in its trail. Resource use and problem reports come in
  Diagnostics' one read (GET /diagnostics). `src/diagnostics.test.tsx`, `src/system.test.tsx`.
- **Unexplained failures lists the failures of unknown cause in full** (D509 §4, D511 §6, K14;
  `src/unknown-failures.tsx`): one entry per kind, its count in the last hour and since the start,
  when one last failed and whether its alert is raised, opening on each failure's subject, times,
  version, and error and output whole in a monospace block that wraps, never cut. Copy report copies
  GET /unknown-failures's whole answer as pretty-printed JSON through `CopyButton`, saying so; a
  browser that refuses is shown it to select. Read for an admin alone (`IsAdminContext`).
  `src/unknown-failures.test.tsx`.
- **Files with problems is the admin's list of them, beneath Libraries** (D583, D832 §3;
  `src/failed-files.tsx`): each file by its name, with where it is, what failed and the kind of
  work, when, how often, the version and the error's first line, cut short by an ellipsis where it runs past the row, so a row is a few
  lines however long the error: FFmpeg's account of a file runs to thousands of characters, and ten
  rows folded out took a remote some fifty presses of Down (the walk of VQ440; the owner,
  2026-11-30: "a short summary per line and a button to pop up the details"). "Show the whole
  error" opens it whole in the app's dialog (`ModalDialog`), its text scrolling inside the dialog
  and taking focus as it opens, so a remote's Up and Down read it through before moving on
  (`readThroughMark`, `src/focus-navigation.ts`); Done, Back and Escape close it, focus back on the
  button. A row has no fold (`FoldedText` is the synopsis's alone). Opening the list while a row is unseen tells the server the admin looked and reads what
  needs them again, so the line "N files failed since you last looked." (`src/attention-lines.ts`)
  goes; the rows stay marked "(new)" for the visit. Copy for the report, in the row and in the
  dialog above the error, copies the server's text, which holds no path and the error whole, through
  `CopyButton`; a browser that
  refuses is shown it to select. `src/failed-files.test.tsx`, `src/failed-files.browser.test.tsx`.
- **A debug tool shows only to an admin who turned them on for this device, and only in the Debug
  drawer** (R72; D755 §4): Show debug tools is on Server › Diagnostics › Debug tools (`src/diagnostics.tsx`), an admin's
  alone, kept in this browser (`isToolsShownKey`, `src/debug-tools.tsx`), never on the account; a
  viewer, or a guest by link, never sees one, whatever the device keeps. A control or readout for
  testing is drawn through `InDebugDrawer`, which portals it into the drawer's panel, opened from the
  Debug button in the corner (`DebugDrawer`); nothing of it is drawn inline on a page. Report a
  problem and For testers stay every person's. In the drawer: the player's How it plays, Play the
  original file (for one playback, D538 §10) and the bare player, the receiver's original while
  casting, Show cast log, the server's own videos (on Debug tools), Watch Together's leader view
  (`src/together-debug.tsx`) and the debug link (D380, `src/link-debug-tools.tsx`): a cap on the
  tab's download rate, applied in the player's chunk fetch so every carrier is capped alike, and a
  drop of its connection for 10, 30 or 60 s, which closes the tab's sockets and refuses its requests,
  sockets and chunk loads, then says the browser is back online (`src/link-debug.ts`); for the tab
  alone, its cap said above every screen the whole time it is on ("Throttled to 1 Mb/s"), shown or
  not; and Keys heard, the latest eight keys the page heard, each acted on by the app, left to the
  browser or stopped on its way, with focus before and after, and whether the page has the keys
  (`src/keys-heard.tsx`, `src/key-listening.ts`, the owner, 2026-12-25).
  `src/link-debug.test.ts`, `src/link-debug-tools.test.tsx`, `src/debug-tools.test.tsx`, `src/keys-heard.test.tsx`,
  `src/play-original.test.tsx`, `src/together-debug.test.tsx`, `src/watch-together.test.tsx`,
  `src/play-group-cast.test.tsx`, `src/google-cast.test.tsx`.
- **Nothing of the page is drawn under a player's stage that fills the window** (a cast's receiver, a
  refused full screen), but the receiver's lines over the film and a dialog: the rest is hidden, not
  removed, and shows as it was when the stage closes (the efficiency audit's finding 3).
  `src/player-widgets.browser.test.tsx`.
- **A screen whose code loads as it is first shown never leaves a black page** (`later-screens.tsx`,
  through `screen-load.tsx`'s `lazyScreen` and `LaterScreen`, the one way): its code is asked for
  once more after a second, and then the page says it could not load, with Reload and what happened
  to copy, under a loader whose page no worker controls that developer tools may bypass the worker,
  and the core's log is told the screen and why (the owner's Chrome, staging, 2026-10-29). Where
  the cause is a newer client served (its answers name another, or under a loader the worker's
  client files no longer name the file), the page reloads into it at the same address instead, once
  per build in a tab, a reload that did not help showing that page, and the page after tells the
  core's log why (`src/newer-client.ts`; the owner's Mac, staging, 2026-10-29). Timed from the
  first ask, once a screen's code takes `screenLoadSlowAfterMs` (3 s) or more to load, loaded or
  not, the core's log is told the route, the total, each attempt's time and outcome, and, under a
  loader, what the browser's own record of the load says of how the worker answered the chunk
  (`workerAnswerOf`, a best effort): a tab open across a deploy clicked a Continue-watching tile and
  showed "Loading…" for near a minute with nothing told the core's log at all (VQ137, 2026-10-29).
  `src/screen-load.test.tsx`, `src/newer-client.test.tsx`; on a device, VQ123 and VQ137.
- **A page reloads for a version under the tab's one mark** (`src/reload-mark.ts`, D675 §9): a
  newer client served, a screen's code gone, a hello refused for its version on either socket, or
  D586's answer that the page is too old. Once per build and cause in a tab; never on a page with
  no build of the core's own (a discovery's or a development page), nor where the tab keeps
  nothing; never under a film, where the page says so and reloads as its person leaves it. A
  welcome forgets a refused hello's mark, and a start D586 agreed to forgets its own. A page that
  does not reload says D586's words, or "<what failed> This is a bug, and has been logged."
  (`src/version-words.ts`, D675 §10–11); a key the core refuses is always a bug, asking nothing of
  the server (D675 §12). `src/together-version-reload.test.tsx`,
  `src/reload-when-outdated.test.tsx`, `src/newer-client-unknown-key.test.tsx`,
  `src/together-unknown-key-hello.test.tsx`, `src/app-update.test.ts`. A Cast receiver refused for
  its version once ready says so, and the page says "Casting stopped. Cast again." though the
  session ends straight after, noting the receiver's word for the log (D675 §9, VQ483).
  `src/google-cast.test.tsx`, `src/cast-version-stop.test.tsx`. That end is the core's, the
  receiver's `receiverRefusedForVersion` after its last report, and the film comes back once, from
  where the core keeps it, not where the lost receiver likely got to (`castee-cast-end.ts`
  castedFrom). `src/play-castee-ends.test.tsx`.
- **A client that fails as it starts never leaves a black page** (`src/client-failed.tsx`, the
  owner's decision of 2026-11-29: whatever goes wrong, the person sees what is wrong and how to
  recover). Whatever throws as the client draws, above a screen's own boundary (the shell, the
  signed-in read, the providers `client-main.tsx`'s `mountApp` mounts), is caught by the one
  `ClientBoundary` around the whole client, which shows that the page could not start, with
  Reload, Sign out where someone is signed in (signed out, the client draws again), and what
  happened to copy: the error, the page's build, the client's script and, under a loader, its
  interface's `major.minor` beside this client's; under a loader it says too that the server and
  the site that opened it are of different releases. A failure as the page starts outside React,
  or past every boundary (the root's `onUncaughtError`), writes the same into the root element
  (`startOrSay`, `sayClientNotStarted`). Either way the core's log is told, by `reportFailure`, where
  an API exists to tell it. Reload is the person's press alone; the one automatic reload is
  `newer-client.ts`'s. v0.8.18's client threw a TypeError drawing the signed-in shell under
  v0.8.17's loader and the page went black (the owner's production, 2026-11-29).
  `src/client-failed.test.tsx`.
- **Every screen is a pure view of its data, tested by rendering it**; the loading around it is
  thin. `src/*.test.tsx`. What a screen does when clicked is tested in happy-dom against a
  stand-in server passed to the SDK as its fetch (`src/test-dom.tsx`), never the network.
- **A list's poll reads at most two pages, those in view** (D306 §7): pages scrolled past keep what
  they showed until they are in view again, each page is read again by its own cursor, an entry read
  twice shows once, and an unchanged entry stays the object shown, so a memoised row is not drawn
  again. A series sends its seasons and a season its episodes a page at a time (D306 §9).
  `src/use-pages.test.ts`, `src/items-in-view.test.ts`, `src/series.test.tsx`.
- **No one is asked how their device makes sound** (D336 §4): a film plays at once, and the
  dialogue boost starts as the person left it and switches the mix at once, under a prepared copy
  and under a film on its ladder alike (D222); over the original, where its track has a centre, it
  starts off, and turned on it is kept and the film asked for again from where the video stands,
  with the cause boostChosen (D336 §3). `src/sound.test.tsx`.
- **A film the page plays at once is played by its video's start gate, never the autoplay
  attribute**, at each of its loads, once what it loaded outlasts its next chunk's load (the
  player's README; the owner, 2026-10-28), by the server's `readyAheadOfNextChunkPercent`, which the
  page sets from its client settings; its start's and its seeks' reports say what it waited for
  (`src/seek-timing.ts`). A load after its person paused it, as its player rebuilds its media in
  place, leaves it paused (the owner, 2026-12-24). `src/start-gate-play.test.ts`, `src/app.test.tsx`.
- **A film meant to play that cannot yet shows Pause, and a spinner over it after
  `spinnerAfterMs`**, one second (the owner, 2026-11-15 and 2026-12-12): from the Play page's opening until its first frame
  plays, while a seek's hold waits, and in a stall. Its start gate tells its waiting by an event
  (`startGateWaitChangedEvent`, the SDK's), never guessed by the page; a press of Pause or OK then
  gives the gate's play up, the film staying paused once enough is loaded. A pause asked for and a
  start the browser refused show ▶ and no spinner (`src/film-waits.tsx`'s isPausedAsAsked).
  `src/film-waits.test.tsx`.
- **A page that failed reports no stalls** (D533 §3): once it shows that the film could not play
  (the `failure` its Play page's view hands its playback session, whatever the words), its player's standing
  still, a load that never got going, is no stall of the link, so none is recorded, sent or
  counted toward a move to a lower quality; its other reports go on as before
  (`watchForReport` in the player's `play-reports.ts`, handed `hasFailed` by `src/play.tsx`'s attach to the session). `src/play-failure.test.tsx`.
- **A load that failed for good while its film can be read is asked again, within a bound**
  (playback-assembled-once.md phase 3c): a load failure (`network`, as a chunk's 503 `nodeSilent`
  from a node gone silent ends hls.js's loading) asks the server whether the film can be read
  (`usePlaybackFailure`); where it can, the Play page asks its playback again where the video
  stood, as it does once a film that could not be read is back (`mediaBack`), at most
  `loadFailedAsksAtMost` (3) times in its opening, at once after one that played on for
  `reopenAtMostEveryMs`, else after `mediaBackAfterFailureMs`. Once spent, the failure shows.
  Any other failure is not asked again. The bound and the waits are the player's backstop
  (`LoadFailedAsks`), which the Play page's playback session asks by.
  `src/play-failure.test.tsx`, the player's `load-failed-asks.test.ts`.
- **The Play page plays in a playback session** (`usePlaySession` in `src/play-opened.ts`,
  @orpheum/player's `PlaybackSession`; playback-assembled-once.md phase 3c), by its rules
  (`playPageRules`): it asks for the file's playback by the page's own asking (`askPlayback`, for
  `Watching`'s timing, warm-ups and preload), asks again as a sound, the original or a subtitle is
  chosen, opens a lost playback again where its video has got to as the core answers, a copy given
  up and a film whose media is back, says its interest (the press kept for the start said of
  nobody), and lets go at the end and as the page goes. Each video the page shows attaches to it
  (`src/play.tsx`'s `useAttachedToItsSession`), its reports running on that video until the view lets
  it go (a move to a lower quality and every unmount send `left`, as before the port); the bare
  player is unreported. `src/play-state.test.ts`, `src/play-reports-today.test.tsx`,
  `src/play-failure.test.tsx`, `src/sound.test.tsx`.
- **Under the spinner, a bar shows a wait the link holds up, never one the server does** (the
  owner, 2026-11-17): once every chunk waited on has had its answer's head, the last of them for
  `linkWaitBarAfterMs`, with bytes still to come (a chunk the server makes again starts it anew), its filler as full as the bytes come against the lengths the heads said,
  kept between a tenth and nine tenths (`src/film-waits.tsx`'s linkWaitShare); none while any of
  them has no head, which the core holds while its node makes the chunk, and none on a player that
  loads no chunks of its own (the player's README). It adds no words. `src/film-waits-bar.test.tsx`,
  `src/film-waits.browser.test.tsx`.
- **A film on its ladder that waits 10 s on at its lowest quality is told it probably will not
  play on this link, once in its playback, and goes on trying** (D506 §3): its spinner shown for
  `tooSlowAtLowestAfterMs` while its playback loads its lowest quality (the player's
  `isAtLowestRung`) and its wait is the link's (the player's `watchLinkWait`), never the server's,
  a chunk waited on answered 425 while its node makes it (the owner, 2026-11-17), the tab's notice
  with its OK (`src/notice.ts`); the server making a chunk of it pauses the count, which goes on
  once the wait is the link's again (the owner, 2026-11-17); a wait that ends, or a quality above
  the lowest, counts again from nothing. Nothing stops the player. A film playing its own file,
  or one whose browser chooses its qualities, is never told. `src/too-slow-at-lowest.test.tsx`.
- **A playback the page asks for again goes on from where its video stands** (D230 §5, D336 §3):
  another audio track, a fetched subtitle, the original chosen or the boost turned on asks with its
  cause and where the video is, which the page starts from in place of the resume position
  answered, and which the request carries for the server's log (`startPositionMs`). A film whose track
  was changed 2:46 in started again at 0:00, the log saying only resumePositionMs=0 (staging,
  2026-10-26). `src/sound.test.tsx`.
- **The original chosen on a link remembered short of it starts on the ladder, and moves to it by
  itself** (the owner, 2026-11-15): the core starts it on the highest rung the link carries, by
  the share a start on the ladder chooses by, and says so (`isOriginalWaitingForTheLink`); in
  the Debug drawer the original's button gives way to word that the film plays its rung until the
  link carries the original, and once moved up, the Debug drawer says it plays the original (D501
  §3), where the button is (R72). Once the playback's link has carried at least `linkOverTheFileAtLeast` times
  the file's rate at every look for `originalAfterLinkCarriesMs`, with the film's buffer full
  (`ChunkedPlayback.isAheadFull`, the forward buffer's own target) and the device's data cap
  letting the file play (D489), the page asks for the original from where the film stands
  (`linkCarriesOriginal`, D501 §1). One try a playback (`OriginalTries`, kept by `PlayHere`): a
  move down from the original within `triedFailsWithinMs` ends the moves up (D501 §2). A link not
  measured plays the original at once, as before. `src/original-waits.test.tsx`,
  `src/play-original.test.tsx`, `src/watching.test.ts`.
- **Another audio track chosen on a film's ladder switches in place, the dialogue boost's way**
  (the player's `playTrackChosen`, its `src/ladder-sound.ts`): the picture plays on and the old sound until the new one is
  heard, the boost kept as the person left it where the track has a boosted mix; the gain changes as
  the new sound is heard, to its own track's levelling as the decision's tracks say it, never the
  starting track's (`ladderSoundLevelOf`, the player's `chooseSoundInPlace`). Which sound plays is the
  player's rule, the cast receiver's too, both held to `packages/player/testdata/sound-choice.json`
  (`src/sound-choice.test.ts`; playback-assembled-once.md phase 4). It asks for
  the film again only where the player cannot switch in place: the element's own HLS, or a ladder a
  stalled player moved to. Off the ladder, a track switches in place where the element lists its
  file's tracks (Safari), levelled by its own and said to the server as the sound playing, which a
  stall's offer then starts; elsewhere the film moves onto its ladder once. A Watch Together leader's
  choice reloads no one's player, and a cast's receiver follows its remote's by the same path
  (audio-switch-and-retiming-2026-11-01.md §1.2; the owner's answers of 2026-10-31).
  `src/audio-switch.test.tsx`, `packages/player/src/ladder-sound.test.ts`.
- **A film measured while it plays is levelled at once** (`useMeasuredLevel`, `src/level-gain.ts`):
  while the sound playing is not measured and carries no gain, the player asks its file's waits, as
  it does for the measuring's wait, and takes up the track's levelling as soon as the waits say it,
  then stops asking. It said "not measured yet" until the film was played again (VQ50, 2026-11-02).
  `src/levelling.test.tsx`.
- **A Play page's playback the core answered nothing for is asked for again** (`askWhileUnanswered`),
  each silence told to the core's log: the page draws its player, and with it a host's Watch
  Together player and its session connection, only once its playback is answered, and one answer lost
  over WebRTC left the host's page on "Loading…" for good, its player never attached (the owner's
  Chrome back from another site, staging, 2026-10-29). The silence is known by its name too, as one
  under a discovery's loader fails in the loader's own copy of the SDK, of another build across a
  deploy (`isUnanswered`); a body that never came fails with it too, which the browser had read as
  "TypeError: Failed to fetch", and the page said "The server could not be reached" (the owner's Mac
  Chrome back from the Watch Together page, staging, 2026-10-30). `src/play-unanswered.test.tsx`,
  `src/reopen.test.ts`; VQ138, VQ188. Every
  attempt of the decision (`watching.ts`'s `decide`, `reopen.ts`'s `askUntilAnswered` and
  `askWhileUnanswered`) is timed from the first ask (`play-start-timing.ts`'s `askPlayback`), and
  once the total reaches `playbackStartSlowAfterMs` (3 s), opened or not, the core's log is told
  each attempt's time and outcome and what carries the request now (`mediaCarrierOf`): a
  Continue-watching tile's click showed "Loading…" for near a minute with nothing told the core's
  log at all, until the playback started (VQ137, 2026-10-29). `src/play-start-timing.test.ts`,
  `src/play-unanswered.test.tsx`; VQ137.
- **A Watch Together viewer needs no sign-in and, by link alone, sees none of the app** (D246 §3, §5,
  §6): their page is only the host's playback, black while nothing plays, saying it waits for the
  host to start a film, with nothing asked of their
  speakers (D336 §4), voice, their own volume and Leave; the link's secret leaves
  the address once used. **A signed-in guest's film is the group's on its Play page, the one page
  every film plays on** (D372 §9, D384 §2; `src/together-guest-play.tsx`): a Play page whose film
  their session plays shows it followed, as a screen in the shell, with who is here, voice, their own
  volume and Leave (`GroupFilmPage`, `ViewerPage`), moving to the Play page of each next film the group
  plays in the same connection and voice, held above the keyed Play route as the host's are
  (`GuestSessionHolder` in `SessionVoiceProvider`, `src/together-voice.tsx`), so the others never see
  them leave and join; from the join on, the pages asking what the group plays ask that held
  session (`AsksWhatPlays`), so the join opens one connection, not a panel per page (found
  2026-12-04); leaving, the session's end or going elsewhere closes them (the owner,
  2026-12-04; VQ462); another film plays as their own, still a member; they come back by the bar's film,
  or its card's way back to the player, connecting again by the membership their browser keeps and
  catching up. Their way in, `/together`, where their join lands, goes to that Play page once
  joined, or, while the group plays nothing, waits on that page, saying so, for the host to start a
  film, then moves to its Play page; no dialog opens there (`ToTheGroupsFilm`;
  the owner, 2026-10-30; VQ193). As the group's film stops, a signed-in guest waits on its Play page,
  saying so, never sent back to `/together`, which stays a guest by link's landing (D774 §2). A member is said by their status in words (D867 §1,
  `src/person-status.ts`): Watching, Paused, Loading, Catching up, or, the last device of their own
  gone, Connection lost with its minutes, a castee never counting (D867 §12), in who is here and on
  the session's list of people; Connection poor follows where their own link is. A guest by link alone comes back by the same link in
  the same browser (D267 §1). `src/play-group-shell.test.tsx`; on devices, VQ172. Their session ended, a guest by link alone is told so on that page
  and in a dialog over it, whose OK goes where every dead end goes (`src/dead-end.tsx`): the
  site the core's start named, as Decline's, else nowhere, the page saying it can be closed (D807
  §3, §4, amending D778 §4; `src/play-group-over.test.tsx`), and a spent membership's refused way back to the server shows
  nothing over it (D774 §4; `src/loader-path-refused.test.tsx`); a
  signed-in guest is taken home and told why there, in the shell's one notice (`src/notice.ts`, a
  pop-up, the shared modal dialog, closed by its OK, a press outside it or Back, or gone at the next
  screen; the owner, 2026-10-29), but for one sent away for the host's connection, who
  keeps Join again (the owner, 2026-10-29). A session the server no longer has, as after its
  restart, ends so too: a signed-in guest with none once the server was asked goes home told it is no
  longer there, and a guest by link alone whose page loads again after theirs ended is told it is
  over, never that the address has no invitation (staging, 2026-10-29; VQ136). A Play page that
  asks a guest's session what it plays and finds it over, loaded again after it ended or on a device
  that hosted it too, the guest's own person, ends it so as well, the film never played as their own
  (`WhoseFilm`; the owner's S23, staging, 2026-10-30; VQ192). A viewer's player, a guest's by link
  alone too, plays the group's film in a playback session (`useGroupFilmPlayback` in
  `src/together-film-session.ts`, @orpheum/player's `PlaybackSession`; playback-assembled-once.md
  phase 3b), which reports its play as an own play's is reported: its start, where it is each report
  interval, its pauses, seeks, stalls and end, and where it was left, by the membership; the server
  keeps it as the person's whose membership it is, a device of theirs having joined signed in, and
  nothing of a guest's by link alone (D191 §2, D243 §2; the owner, 2026-12-04). Its session asks
  again for a playback the core lost (§4 B5), says its interest (B6), plays on through the admin's
  stop (§1.2 item 3), and is told by the page's player its link and its failure, a failed player's
  page reporting no stall (D533 §3, B8). A sound the guest keeps is the session's to carry out
  (`chooseSound`): a dynamic range other than the one playing, or the boost turned on over a film
  off its ladder, asks for the film again. A guest's player is the one player (D774 §7): the controls
  their link does not give are not drawn, a line with the player's controls says the host controls
  it where it gives no play and pause (in the overlay under its way up, coming and going with it, in
  full screen and on its side; under the bar upright; never on a cast's receiver), its notes for testing (its tracks among them) are in ⚙'s For testers as
  the Play page's are, and their news says nothing of where the leading screen plays.
  `src/play-group-no-controls.test.tsx`, `src/together-news.test.tsx`, `src/play-group.test.tsx`, `src/together-guest-play.test.tsx`, `src/play-group-shell.test.tsx`,
  `src/play-group-over.test.tsx`, `src/play-group-reports.test.tsx`,
  `src/notice-note.test.tsx`.
- **The session a person hosts stays on the device that started it** (D442, amending D267 §2;
  `src/together-mine.ts`): a reload there keeps hosting by the tab's membership; the person's
  other devices keep none, and their Watch Together sign and dialog say the session is on, on the
  device the server names (or on another of their devices), offering Move it here, never Start a
  session over it. Moving it makes this tab the host and sends the old device home, told it moved.
  A device receiving the session's cast offers neither: a receiver is passive and takes no cast
  over (D446 §4); its home offers Move it here once the cast ends. A page left open reads the
  person's sessions again each time its live connection says their part changed (`src/live.tsx`),
  so what it offers follows a start, a move or an end on another device with no reload.
  `src/together-mine.test.ts`, `src/together-elsewhere.test.tsx`, `src/together-voice.test.tsx`.
- **A page holds one Watch Together connection per membership** (D759; `src/session-connection.ts`): the
  server counts each socket as a device, so a page that opened one for its bar, one for what plays
  and one for its voice showed as three of its person's devices. Every reader (`useTogether`) and the
  voice (`useVoice`) holds the one connection, which opens as the first holds it and closes as the
  last lets it go; its role is what the page does now, "video" while a player plays, "both" while its
  voice talks too, else "panel", said anew over the same socket as it changes (the SDK's `setRole`),
  and it says where it is as often as its most demanding reader asks. Only that module makes one (the lint's `no-restricted-imports`); a
  cast's receiver keeps its two credentials' two. `src/session-connection.test.ts`,
  `src/play-group-shell.test.tsx`.
- **What the tab knows of a Watch Together session is one store** (D740 §1;
  `src/session-store.ts`): its people in join order, who talks, who did what last, each one's
  rights, the host, where the film stands, and the session hosted on another device. The tab's
  connections (`useTogether`, `useVoice`) feed it, another's talk as this tab hears
  their voice, measured where it plays (D742 §1; `src/voice-talking.ts`); a reader reads it
  (`useSessionState`), as the now-playing bar does, and the places still reading a connection's
  roster move to it slice by slice (plans/playback-2026-12-17.md §4); what a person may do is
  `mayDo`'s, and the name they are shown by `shownName`'s. `src/session-store.test.ts`, `src/now-playing.test.tsx`, `src/voice-talking.test.ts`.
  Whom this tab's voice cannot hear is voice's own judgement (the SDK's `readUnheard`), read at each
  look at the link, every `linkLookEveryMs`, and kept beside it by the membership's credential
  (`src/voice-unheard.ts`), the store's file having no room. `src/status-pop-ups.test.tsx`.
- **Another person's noteworthy change pops up in their talking circle over the picture** (D867 §3,
  §12; `src/status-pop-ups.ts`, `src/talking-face-shown.tsx`): Connection poor, for everyone, at each
  change from fine to poor; Connection lost; Can't hear them; Back, only after Connection lost; and
  Left, their row gone from the roster. Each shows for about five seconds (`statusPopUpShownMs`), one
  after another, in place of whoever talks; who was there and how as the page came is no news; none
  shows while Show who's talking is off (D798). Who is present is the roster's: a connection lost
  (`lostAtMs`) is no leaving, nor its return a joining, and only a joining stays a corner note (D423).
  `src/status-pop-ups.test.tsx`, `src/play-group.test.tsx`.
- **Where the tab's film plays, its output, is the session store's alone** (D752;
  `src/session-output.ts`, `src/session-store.ts`): here, being handed over to a screen, or on
  another screen. The page's live connection feeds it the cast this device sends, the connected
  devices and the cast it receives (`attachLive`, `noteReceived`); the readers of those
  (`PlayOrSendOn`, the Play button's destination, the cast remote, the ready page, the guest's
  remote) read the store, never `useLive`'s copies. Each change is a pure reducer
  (`outputAfter`): a hand-over keeps the film playing here until the screen accepts, and ends with
  it still here, as it played, on a no, a cancel, a loss, or no answer at `castTakenWithinMs`
  (30 s), whose clock is the store's, started at the hand-over, so it runs on whatever page shows
  then; a cast left (played here, or a hand-over over) is never taken back by the server saying it
  again; a cast's end waits on another screen while a page shows its remote (`holdRemote`), which
  says where the film goes. A session's start or end moves nothing in the output.
  `src/session-output.test.ts`, `src/cast-to.test.tsx`, `src/play-goes.test.ts`.
- **Who the person watches with, the company, is the store's too** (D752;
  `src/session-company.ts`'s `companyOf`): alone, a guest with their host, or hosting with everyone
  in the session and the people invited, each by their link's note and join order, shown from the
  moment the link is made (`noteLinkMade`) and moved to joined as the roster names someone in their
  place, before the details are read again. `src/session-output.test.ts`.
- **A host's command is never held for a reconnect, and never dropped unsaid:**
  `TogetherConnection.command` says whether it went, and the session's news says the connection
  reconnects while it is not up (`src/together-news.tsx`); a press held until the welcome could play
  long after it was made.
  `src/watch-together.test.tsx`.
- **Casting is a session with a device: whatever the person plays goes there while it lasts, and
  the receiver keeps a television's controls** (D364, revising D337, D338 and D358;
  plans/cast-to-device.md): every signed-in page holds a live connection (`src/live.tsx`) that says
  whether its tab is in front and is told the cast its device sends. The session sheet's Playing on,
  the one place a screen is chosen (D752 §4), lists the person's other devices open now, by name and last use, saying of one with no Orpheum tab
  in front that one must be brought to the front, and showing one receiving a cast unavailable, its
  button disabled, a cast to it refused as "‹Device› is showing another cast" (D386 §1: no device
  takes a receiving one over, the same sender's included), and listing none in the Watch Together
  session the person is in (D384 §3, the server's `isInYourWatchTogether`); while the live connection
  is down (`useLive().isConnected`) the list is as last told, so it says "Reconnecting to the
  server…" and offers no device, keeping the devices it listed though a read of them fails, until
  it has been down `reconnectingSaidForMs` (30 s; D564 §4), when it says the server could not be
  reached in their place, whether or not a read failed (`CastTargets`, `src/cast-to.test.tsx`,
  `src/cast-to-live.test.tsx`); one chosen starts a session, moving the film of
  the Play page under it at its position (`src/playing-here.ts`). There is no casting page (D384 §2):
  an old `/casting` address goes to the Play page of the film the cast plays, else home
  (`src/old-addresses.tsx`).
  The receiver asks nothing (D468): it tells the server it takes the session as it is handed, so
  the sender hands its playback off at once (`useTaking`, `src/live.tsx`); a page pressed since it
  loaded (`hasPageBeenPressed`, `src/start-refused.ts`) plays with sound at once, and one never
  pressed holds the film under one focused button, "Press OK to start" (`src/cast-start.tsx`),
  whose press asks for the page full screen and lets every video of the session play with sound.
  A sender whose receiver takes nothing within `castTakenWithinMs` ends the session as unanswered,
  saying so. Every film the sender then plays (`PlayOrSendOn`) is handed to the receiver
  in the same cast, which opens its Play page, noting the page the session took the tab over from;
  between videos the receiver waits full screen on "Ready, controlled from ‹Device›"
  (`/cast-ready`, `src/cast-ready.tsx`), at a film's end with nothing after it too, its cast told
  to play nothing by the SDK's `castPlaysNothing`, as a Chromecast tells it; the same cast
  handed again is received at once; should the sound still be refused, the first key, click or tap
  turns it on, and does nothing else. The page leads the cast's session from where the sender stood,
  or, while its person hosts Watch Together, that session as their player, playing as the device
  plays a film alone, nothing steering it, each of the remote's commands carried out as its own press
  (D371 §1, §5); while its person is a signed-in guest in a session, the ready page follows that
  session's film in their part, just another follower, and the guest's own page leaves the film to it,
  holding the group's controls its rights give (D371 §4); a guest's cast's controls offer, besides,
  the subtitles the device playing in their part says, Off and each track, the choice sent through
  the session to that device and kept nowhere, as a guest keeps no choice (playback-assembled-once.md
  §4 B4, D469 §4; `src/play-group-cast.test.tsx`). The remote shows how the receiver plays
  the film: the file as it is or converted, its quality and its link (D371 §4); and its sound, the
  dialogue boost where the film has a boosted mix, levelling, the audio track, and the dynamic range
  where the receiver's page offers it, kept as the receiver's own device's and its film asked for
  again (D598 §3; `src/cast-remote-range.test.tsx`, `src/cast-receiver-range.test.tsx`), each choice sent to
  the receiver, whose own choice carries it out as its press would, drawn or not (`src/player-tracks.tsx`), kept for the person, the
  remote showing what the receiver says after (`src/sound-panel.ts`; a Fire TV's controls are hidden
  while controlled, so its sound could be changed only after taking control back, the owner, VQ116's
  run); and the film's level and mute on the receiver, on the Play page's bar's Mute and volume
  over the castee (D555 §10), apart from the TV's own volume, for the session and not
  saved (D440 §2, §5, D548 §6; `useFilmChannelWorkedByTheRemote`,
  `src/play-castee-controls.test.tsx`, `src/cast-receiver-sound.test.tsx`, VQ278); and what it shows, its subtitles, Off and each track named in the remote's viewer's
  language as the Play page names it, the lists being the ones the core sends once for the playback
  the receiver says it plays, and the receiver saying only which plays (D905 §1, §2;
  `src/target-tracks.test.ts`); the receiver says its playback in its cast's session alone, never in
  the Watch Together session it leads nor in its own (D905 §3; `src/together-own.test.tsx`), and
  the original, a debug tool as on the player, each choice carried out by the receiver's own control
  as its press (`src/picture-panel.ts`, `src/cast-receiver-picture.test.tsx`,
  `src/play-castee-choices.test.tsx`; D440 §5). The castee's bar leads with ⏮ where an episode plays
  before the film, handed to the receiver as Up next is (D440 §5; VQ279–281). It fills the window and
  shows a television's player controls, which a mouse's move, a click or a tap opens as well as a
  remote's keys, a mouse's click on its video pausing or playing it as on an ordinary page, and
  _From ‹sender›_ beside its Stop casting here for the whole cast; its controls, media keys and seeks stay its own. **Nothing on the
  receiver ends its cast**, a film playing or not: not Back or Escape, which leave full screen where
  it is in it and otherwise keep it on its page (a Fire TV's Back, a history step, takes an entry it
  holds over the page again each time, `src/cast-receiver-steps.test.tsx`), not OK or a tap twice,
  not full screen left; ending it stays with the device that cast (the owner, 2026-11-07, the 11-20
  batch's answer 4, amending D385 §1 and D338 §6; `src/cast-receiver.test.tsx`,
  `src/cast-ready.test.tsx`). Its ready page, nothing playing, has a ⤢ that leaves full screen and
  goes back into it. **A cast that ends sends its receiver home** (D384 §1): Stop casting on the
  sender, the session's end, its controller gone (its receiver gone
  too long), in the page's place, out of full screen; a Play page of the cast's that Back reaches after shows its
  title's page, never playing (D383 §1). A page loaded again while its tab received a cast (a reload,
  a deploy) holds its film until the server says whether it hands the cast again (the live
  connection's `isReceiveKnown`, the tab's mark in `src/cast-receiving-mark.ts`), and, handed none
  or one not taken, goes home too. `src/cast-uncontrolled.test.tsx`, `src/cast-receiver.test.tsx`,
  `src/cast-ready.test.tsx`, `src/cast-to.test.tsx`; on a device, VQ189 and VQ190.
  **The page cast from stays where it is** (D384 §2): a Play page whose film goes to the receiver,
  sent on or taken by a cast started over it, is the same Play page with the castee as its target
  (`CasteePlay`, `src/play-castee.tsx`, D555 §8): the castee's key frame where the video would be,
  Up next or a skip where the player's offers go (`src/cast-remote-offer.tsx`, P21). Off a phone
  held upright it is the player's own overlay over the key frame, shown throughout (`TargetOverlay`,
  D787, P20); held upright it is laid out as the remote (the
  owner, 2026-11-26; `src/remote-pad.tsx`, `src/play-castee.css`): the way up with directly under it
  when the film ends and _On: ‹Device›_, the key frame, upright the timeline's track a step under it,
  the time close under the track at its end (the owner, 2026-11-26), the 3×3 pad (⏮ · ⏭, ⏪ ▶ ⏩,
  Volume down, Mute, Volume up where the castee says a level), a button there only where it can do
  something, its cell kept so Play does not move, and the menus' row end-aligned with no ⤢: casting
  is never full screen, the page leaving it as it opens (`src/play-castee-overlay.test.tsx`,
  `src/play-castee-layout.browser.test.tsx`), `TargetMenus` over the castee
  (`src/cast-remote-choices.tsx`'s `RemoteMenus`), which keeps for the person each of their choices
  it sends a guest receiver, refused the person's routes (D465 §2), as the Play page keeps it, an
  audio track or subtitles only once the receiver's report shows them, so one it ignores keeps
  nothing (D903 §5), and none it sends a castee signed in as the person, which keeps its own: one
  keeper for each choice (`src/cast-remote-keep.ts`; `src/cast-remote-keep.test.tsx`, `src/play-castee-controls.test.tsx`).
  While the receiver is not heard it says _Reaching
  ‹Device›…_, the controls, the menus and the keys taking no press (D548 §9;
  `src/cast-remote-heard.ts`'s `useReceiverHeard`), and ends nothing itself: the server ends a
  cast whose castee is silent (D555 §3); one heard with no place yet, held for its press (D468 §2),
  is not given up; and the Cast sender SDK's session loss counts only while the cast's session
  shows no leader (D554 §4). With a film playing, the sign _‹film› · Playing on ‹Device›_, Up next only at
  the episode's end, with a ✕ that puts it away on this device (D548 §3), the signs over the film (Watch Together's, and Cast's, whose dialog holds Stop
  casting, the one way to bring the film back, D388: the page has no Stop of its own); the timeline
  and the bar (`useRemoteSource`, `src/now-playing-read.ts`), working the session the tab hosts while
  Watch Together is on too; Talk, 🔊, 💬 Audio & subtitles and ⚙ over the receiver's, ⚙ with no
  Start over, and in the Debug drawer How it plays read-only (`src/how-it-plays.tsx`, which shows
  this device's own playback there too, R72). The Play page's keys work the castee as its
  buttons do, by the one handler the video's are (`useStageCommands`, its `PlayerStage` the castee's
  with its stage as the picture, the overlay's too): Space plays or pauses, Left and Right step
  10 s, + and − step the castee's level 5 % as the pad's Volume down and up do (`stepSound`, D562,
  D820 §3) and M mutes it where it says one, F does
  nothing (`src/play-castee-keys.test.tsx`). The session sheet's Watching with is the session's
  panel tuned to the role (the guest's Leave; the host's people, grants and End; D752 §4), the voice the page's and so unbroken as the page turns to the remote;
  full screen stays with a film on the castee, its key frame filling the screen (D555 §9); with
  none, the sign _Ready on ‹Device›_, which leaves full screen (`useLeavesFullScreen`, D440 §5). Every end of the cast swaps the target back
  to the video here, once and with no note (D555 §5): at where this tab's own Stop's answer says the
  receiver stood, else where the castee last stood, else the session's place as it ended; paused for
  a person alone, playing for a Watch Together host or signed-in guest; a cast moved on to another
  film opens that film's page; nothing on the castee, the page goes home. _Play here from_ is gone; a film's warm-up is let go of while the page
  is a remote. `src/cast-to.test.tsx`,
  `src/cast-start.test.tsx`, `src/cast-receiving.test.tsx`, `src/cast-receiver.test.tsx`, `src/cast-receiver-sound.test.tsx`,
  `src/cast-ready.test.tsx`,
  `src/cast-receiving-mark.test.ts`, `src/play-castee-controls.test.tsx`,
  `src/play-castee-ends.test.tsx`, `src/play-castee-stop.test.tsx`, `src/player-overlay.test.tsx`,
  `src/watching.test.ts`, `src/play-group-cast.test.tsx`, `src/together-on-the-remote.test.tsx`;
  on devices, VQ282, VQ64–VQ66, VQ68, VQ71, VQ76,
  VQ77, VQ90, VQ99, VQ101 and VQ103.
- **A Chrome Cast session of the page's receiver application lasts no longer than the cast the
  server says this device sends** (D634): while the server's word on the live connection up now
  (`useLive().isSendingToldNow`: connected, and told what it sends on the socket open now, which
  the server says as each connection opens, a moment after the devices perhaps) is that this device sends none, each Cast session of the loader's receiver
  application the page holds is finished with (D661, `useEndsTheCastSessionWithItsCast`, `src/google-cast.ts`),
  one Chrome kept after its cast ended while the page was hidden or its connection down. Never on
  the page's own not-yet-told state, nor on a word kept from a connection lost, so a page loading
  or reconnecting during a live cast leaves it be; never while a cast is being opened or a session
  is linked to one, whose session exists before the server knows the cast; never one of another
  application. `src/google-cast-rejoin.test.tsx`.
- **The page stops the receiver application only on the core's word; otherwise it tells the
  receiver it is done and leaves** (D661, D686): the live connection's `sending` message that ends a
  cast a person stopped while its guest receiver was still connected says so,
  `stoppedWithItsReceiver: {castId}` (`useLive().castStoppedWithItsReceiver`); the linked cast's end
  carrying it for that cast ends its session with `endSession(true)` (`CastChannel.stopWithItsCast`),
  as only a stop the page asks for removes the entry Chrome on a computer keeps for its session
  (idiosyncrasies.md). The word and the end come in the one message, so the page reads them in the
  one render and the word cannot come late. Wherever else it is finished with a Cast session (its
  cast's other ends, given up, an orphan, a guest's part let go of), it sends
  `{type: "done", deviceId}` on the cast namespace, naming the device the receiver answered `ready`
  as (none where it knows none), and leaves at once with `endSession(false)`, waiting on no answer
  (`CastChannel.finish`, `src/cast-sdk.ts`); the receiver stops only where it serves that device or
  takes no cast, so a second person's cast taken on the same Chromecast outlives the first person's
  end. The next request waits on either end (`leaveHeldSession`). The only other `endSession(true)`
  is an older receiver not listening on the namespace, stopped so it launches again
  (`stopOlderReceiver`). `src/cast-sdk.test.ts`, `src/google-cast.test.tsx`,
  `src/google-cast-rejoin.test.tsx`.
- **A Google Cast device is ready on the first word of two** (D684 §2): the receiver's `ready` over
  the Cast session, or the core's `guestReady` on the page's live connection (`useLive().hearGuestReady`,
  handed to the cast in `GuestCastWays`), which Chrome on a Mac joined to a receiver already running
  withheld (VQ482). The core's word is heard only from the grant's sending until the wait ends, and
  only for a receiver of the name the grant was asked under, so a word for an earlier attempt or
  another tab's receiver starts nothing; the receiver's `failed`, the version stop, the session's end
  and the minute stay the Cast session's. `src/google-cast-core-ready.test.tsx`.
- **AirPlay is Cast's menu's last entry, where Safari offers it** (D473). It is offered only while
  the person's own player plays a film on its ladder (`useOffersAirPlay`, `src/airplay.ts`), and
  only where the page reaches the core at a name a receiver can reach too (`grantOriginOf`), never
  over WebRTC alone. Its grant is asked for as the menu opens, so the press keeps its gesture for
  Safari's picker. Pressed, the grant's master is added to the element as an HLS alternative and
  the picker shown; WebKit itself moves the film to the receiver the person picks (D523 §1,
  `@orpheum/player`'s `airplay.ts`). Whether AirPlay plays is the element's wireless flag alone: on
  as it rises, off once it stayed false 1 s (§2). While on, the menu, and a guest's Cast pop-up, say
  _Playing on AirPlay_ with one button, _AirPlay controls_, which shows the picker and closes the
  menu, and no Stop (§6); Cast's sign over the film shows a cast on; no device and no Chromecast is
  offered (§7). A sound chosen while on is reloaded on the receiver from a grant for it (§3). Once
  off, hls.js plays the film again where it stands, paused if it was, the alternative offered again
  (§4, `src/ladder-playback.ts`). The grant is revoked as the player goes, where AirPlay was
  started. The grant's asks are a parameter of the one flow
  (`AirPlayGrants`, `AirPlayGrantsContext`): the person's session's, or, on a Watch Together guest
  by link's page, their membership's (`POST`/`DELETE /together/airplay-grants`, D519 §1), offered
  after Chromecast in their Cast pop-up whatever their link's controls (`src/together-guest-cast.tsx`).
  A grant asked for waits for the last AirPlay's revocation to be answered, so that it cannot be
  revoked with it. `src/airplay-entry.test.tsx`, `src/local-devices-sheet.test.tsx`,
  `src/ladder-playback.test.tsx`, `src/together-guest-airplay.test.tsx`; on a device, VQ315,
  VQ361, VQ367 and VQ368.
- **Voice starts only from Talk**, the press the microphone needs, on the viewer's page and with
  the host's player; then mute, Leave voice, each person's own volume in their ⋮ and the Voices ↔
  Film balance, which scales every voice and never the film (D768); a microphone that cannot open
  says why. `src/together-voice.test.tsx`, `src/together-guest-voice.test.tsx`.
- **The host's player leads their session while this tab hosts one, and is as before without
  one**: the film goes on for everyone, the host's player playing as it would alone and the guests
  catching up to it (D371 §1, §6), and goes on as the host leaves the player (D364 §15, D246
  §5's stop on leaving withdrawn); the session sheet holds End for everyone in its Watching with, and Stop
  casting in its Playing on while the host casts (D752 §4).
  `src/watch-together.test.tsx`.
- **A film played alone plays through its device's own session** (D771 §1, D829): while the tab
  neither receives a cast nor hosts Watch Together (D829 §11), the Play page's video leads the
  session the live connection was handed (`OwnPlays` in `src/together-own.tsx`; `useLive().ownSession`,
  kept by its first credential in `src/page-live.ts`), playing as it would alone. With none handed,
  signed out or with no registered device, it does nothing. A tab whose film another tab of the
  device replaces pauses and lets the session go (D829 §3). Its video leads as the session's own
  (`isOwnSession`), so while alone there a pause or play its device made is its person's (D840).
  `src/together-own.test.tsx`; on devices, VQ555 and VQ556.
- **On a discovery's origin the page reaches its core through the discovery** (webrtc-transport.md
  W4c): the discovery names its client API in the page (`<meta name="orpheum-discovery-client-api">`;
  the client reads no environment, D204); a link is spent by its click, never the page's loading; the
  connection's offers are proven and its answers taken only when the core signed them by the key the
  link's fingerprint names; each core's credentials are kept under its id. A core that turns the
  device away for its network's share (rtcapi's `Verdict`) is said so, with a way to try again,
  never as a network that cannot reach it, and a remembered one stays remembered. A core that
  refuses the key the device remembered for it (its offer's proof does not hold, as once the device
  was removed) is no dead end either: what the device held is forgotten and its person signs in
  again, at the discovery's realm sign-in, which says why, and what happened names the refusal.
  A dead end names the cause the page knows (D398 §3): a WebRTC connection whose ICE got through
  and whose secure connection never completed (the SDK's `isSecureUnfinished`) is said as that, with
  another browser to try, never as a network that cannot reach the server (the owner's Firefox 158,
  2026-11-07, where Chromium worked; D441), and its cause reaches the discovery as
  `secureUnfinished`. The network is blamed only where it is to blame (the owner, 2026-12-21;
  the SDK's `isPathLost`, D805): a reach that failed, its path not lost, for anything but the
  network's failure (no path through, a fetch that never got through, a channel that closed, a
  timeout; an AggregateError only when every alternative failed so) says that
  something went wrong connecting to the server and this network isn't to blame, with a way to try
  again, never that this network cannot reach it; at a realm's sign-in, so too. Every page whose
  words say to copy what happened shows Copy what happened on
  the page itself, below its form (`CredentialsForm`'s `after`): after the page, it fell below a page
  a screen tall, out of sight. `discovery-gate.test.tsx`, `discovery-gate-realms.test.tsx`,
  `dead-end-reason.test.ts`, `system-discovery.test.tsx`.
  Every WebRTC
  transport a page used is closed with its path, when its hand-off fails, and when the page leaves
  for good. `discovery-gate.test.tsx`, `kept-path.test.ts`, `loader-pages.test.tsx`,
  `session.test.ts`, and the SDK's `discovery.test.ts`. Once signed in, the page tells the core's log
  how it chose its first path and why, over WebRTC with its pairs as the browser sees them (D354 §5).
  `path-choice.test.ts`, and the SDK's `rtc-pairs.test.ts`. The page hears that the way to its core
  may work again from the path in use alone, the WebRTC transport's `onBack` or, on a core's name, the
  browser's `online` event (`onPathBack`, the loader's since minor 4, the browser's `online` under an
  older loader), and its Watch Together connection connects again at once on it (VQ130).
  `kept-path.test.ts`, `client-reaches.test.ts`. A connection's later offers are proven by what the
  device holds once anything it holds changed since the target was found, its membership too
  (`holdingOf`), so a person signed in before joining by a link leaves the spent link's key behind;
  one refused all the same is sent once more under what it holds now, and a transport refused for
  good shows its person, over the client, a reload and a way to sign in again (VQ131).
  `discovery-later-offers.test.ts`, `loader-path-refused.test.tsx`.
- **A link finds its core by the link alone, and the core proves its key by it before anything
  runs** (D776 §9–§12, D778 §3): a link read in either case at a core's own client origin is that
  core's; at one origin it is located by its hash alone, naming no core, and an address of another
  form, another origin's or a core's own origin asks nothing (`linkAt`, `locatedByLinkAt`); the
  start carries the core so found and the key this origin kept for it. A core reached directly
  with no key kept proves its key at `/link-proof` against a fresh nonce, under the link's core's
  id, before its manifest is asked, and a core reached over WebRTC proves it in its answer; that
  key is pinned, a key kept is never asked again nor replaced by another proven, and a proof not
  the link's runs nothing. A `/link-proof` the core answers 404 says the one message, "This link
  doesn't work". `loader-config.test.ts`, `loader-pages.test.tsx`, `loader-run-client.test.ts`,
  `loader-link-proof.test.tsx`, `discovery-gate-link-proof.test.tsx`.
- **At a discovery the page is its loader, which runs the core's own client** (D308): `app.` keeps
  no core's session, hands a link on to its core's client origin, and hands a realm sign-in on by a
  single-use code; a client origin is bound to the core its name names and opens nothing for
  another; one origin, which names no core, is a household's own discovery's alone, never one with
  realms, and is bound to the core its link names, else the one kept there, forgetting what it held
  for another once a link binds it anew (D603; `loader-one-origin.ts`; `loader-config.test.ts`,
  `loader-main-one-origin.test.tsx`), and the loader there goes nowhere it already is; the core's client runs only once its manifest holds under the key the link, the hand-off
  or this origin named, its version is not one the discovery refuses and its page is the one it
  signed; and the loader clears every cookie it can see. The loader asks the core once to start
  (D723 §1; `core-start.ts`), and checks that one answer's compatibility answer, manifest and page by
  the same code as each asked apart, as it asks a core that answers no start (§4); it hands the
  first read on as the core's text, unread (§2), and tells the start the page's address only for a
  screen whose data a start carries, rebuilt from its route, so an invitation's secret in another
  address's query never leaves in it (`loader-run-client.test.ts`). A loader's page opened over plain http at
  a host it is served at over https moves to that address before it starts anything, since a page
  on plain http has no service worker and no key store and showed nothing (`secure-address.ts`;
  `secure-address.test.ts`, `loader-main-plain-http.test.tsx`). A person signed out at a client origin
  lands on the discovery's sign-in wherever it has realms, however the core was reached, through a
  realm or by a link, and the client draws none of the core's own meanwhile (the owner, 2026-10-30;
  `willLeaveWhenSignedOut`, the loader interface's minor 5). A client's file comes only over the page's
  path, never as the discovery's 404, and a client's script that does not load shows what happened to
  copy, never a black page; a worker reads the list of the client's files again before it takes
  a file for the loader's own. Under a loader a media load never goes to the network: it goes
  through a page carrying its path, waited for patiently, or is answered 502 saying none does; a
  worker keeps a page's answer on its path, never its silence, and tells the page, which tells the
  core's log, where it sent its media and why; a page no worker controls once it found its core
  reloads once in its tab. The page's part, or the loader's role, whose code does not come is asked
  for again under an address of its own, the page reloads once in its tab, and the page reloaded
  for it asks on, each pause longer up to `partAskCapMs`, until it comes, never reloading again
  (`part-load.ts`; it threw there, and a deploy left the page black, the 11-26 batch's item 1).
  While the loader's page waits for its role's code past `partNoteAfterMs`, it shows a screen's
  Loading… (`common.loading`), drawn by the loader's own bundle, never by the code it waits for, and
  takes it away as the code comes, before the role's page draws; a role that comes sooner never
  shows it (the owner's "show loading", 2026-11-15). The shell waiting for the page's own part, the
  loader or the client, shows the same note the same way, its English written again
  (`shellLoadingText`, held to `common.loading` by `part-load.test.ts`), as the shell loads no
  translation (the owner, 2026-11-15: "Untranslated is fine"). The loader's page and the discovery's floor are waited on for at most
  `discoveryWaitMs` (D486): past it the worker opens the page it kept, and the floor, asked
  alongside the manifest, is taken as not reached. A page a worker controls under a loader asks it, once, for an address
  only the worker answers (`workerProbePath`); answered by the network, or not at all, developer
  tools bypass the worker, and the page says so above every screen, "Developer tools are bypassing
  the service worker; media won't load", and tells the core's log once (`worker-bypassed-note.ts`;
  posters 404'd for an afternoon with nothing said, agent-failures A51).
  `loader-config.test.ts`, `loader-households.test.ts`,
  `loader-pages.test.tsx`, `loader-run-client.test.ts`, `loader-client-failed.test.tsx`,
  `loader-sweep.test.ts`, `part-load.test.ts`, `part-load.browser.test.ts`, `sw.test.ts`,
  `worker-bypassed-note.test.tsx`, and the SDK's
  `discovery.test.ts`, `rtc-media.test.ts` and `worker-control.test.ts`.
- **The service worker keeps the core's images whose address names their content, and answers them
  from there** (D485): an image is kept by its path alone (`isContentAddressedImage`, artUrl's
  64-hex SHA-256 and size), only as the page's 200 of an image to the very address asked for that the
  core marks `immutable`, never the nearest size in its place (`no-store`, D828), a 307 to it, an
  answer a followed redirect brought, a failure or the network's own;
  at most `keptImagesMost`, the oldest kept going first; and all forgotten as the session changes.
  `sw.test.ts` ("the service worker's kept images (D485)"), `app.test.tsx`, and the SDK's
  `rtc-media.test.ts`.
- **The page names the setup help for a person's own AI agent to one that runs no script** (the
  plan's "Help for a person's own AI agent at orpheum.cc"): a `<link rel="help">` and an `alternate`
  `text/markdown` link in its head, and in its root plain paragraphs: what Orpheum is (the head's
  `description` too) with an **Install a server** link to the install guide on GitHub, the help's
  `/agent-setup.md` and `/llms.txt`, and, as facts and not as an instruction, that this is the page
  without its script and that a browser draws a sign-in linking the install guide (agents' installs,
  2026-11-19 and 2026-11-20). The client's first
  drawing replaces them, so neither a person nor a screen reader
  meets it once the page is drawn. Until then the page's own style hides it (`.for-agents`), as a
  phone shows each page on the way to its core while the script starts (the owner, 2026-11-14); an
  agent reading the text takes no style. A `<noscript>` after the root says what Orpheum is and
  links the install guide, unhidden, for a reader keeping only the text a browser without script
  would show. The build writes the help from its one source,
  `docs/users/agent-setup.md`, its relative links made the public repository's, and `/llms.txt`
  naming it (`src/agent-help.ts`, the `orpheum-agent-help` plugin in `vite.config.ts`). Both open
  with the same short facts, each address written out, and `/llms.txt` gives each guide's
  raw.githubusercontent.com copy beside its page, so a fetch that summarizes or drops links keeps
  them. A built client names its build, in the page's `orpheum-build` meta and `/llms.txt`'s last
  line: `ORPHEUM_BUILD` where the build is given it (orpheum-connect's package, built without git's
  history), else `git describe --tags --always`; an agent handed an old copy can tell, and the
  deploy's check sees the new build served. The page says that build as its release, and
  `orpheum-web` as its name, in each hello and in the compatibility question (D675 §6), as the cast
  receiver does its own (`@orpheum/sdk-web`'s `page-build.ts` holds the one way for both).
  `agent-help.test.ts`, `agent-help-page.test.tsx`, `page-build.test.ts`, `compat-asked.test.ts`.
- **A loader whose path is lost waits it out; a refusal stays a refusal** (principles §28; the owner's
  train, 2026-11-13, where one channel lost mid-manifest ended the page for good): a try that fails
  for no known cause and that the one verdict reads as the path's loss (the SDK's `isPathLost`,
  D805: a channel or connection lost, an offer that reached no server, a discovery unanswered; never
  a refusal such as `ClientRefused` or `HandOffRefused`, a page no worker controls, or a failure of
  no known kind) shows "Waiting for the network" and tries again by itself on a new
  connection, asking again every read whose channel was lost, after 5 s, doubling to a ceiling of a
  minute (`pathLostRetryAfterMs`), at once on its Try again, the browser's `online` event or the
  page shown again; a try that gets through runs the client with no reload. A hand-off's code is
  redeemed once a page, under one idempotency key, so a redeem asked again after a lost answer is
  not refused as spent (`redeemOnce`). What happened says no address was tried as WebRTC alone where
  a way in was found that named none, and as none only where none was found.
  `loader-path-lost.test.tsx`, `what-happened.test.tsx`.
- **A TV's code is activated by its QR code with one tap, or typed with a committed check code**
  (D321): the TV shows a QR code of the loader's `/activate` carrying its key's hash; `/activate`
  goes to the one realm's Activate a device, asks which of several, or offers the link to copy or a
  sign-in that carries on there; a scanned code is entered at once and answered by one tap, with no
  check code; a typed one's check code is made of the key, the nonce the TV committed to and the
  core's. `loader-device-code.test.tsx`, `loader-pages.test.tsx`, `device-activation.test.tsx`, and
  the SDK's `device-code.test.ts`.
- **A guest receiver's page asks for no route the core refuses a guest** (D469 §4, D465 §2): the
  signed-in page reads who is signed in first, and a page signed in for one cast draws no shell and
  reads none of a person's own (the client settings, their Watch Together sessions); on its play
  screen (`IsGuestContext`, `src/play-guest.ts`) there is no Up next, no levelling's
  waits and no sound choice offered to its remote, and the audio track and subtitles its remote
  chooses are played and shown but kept for no one. `guest-receiving.test.tsx` plays a cast through
  against a server refusing every route whose `x-orpheum-capability` a guest's session does not hold,
  and `app.test.tsx`'s "a page signed in for one cast".
- **An admin rescans from the Libraries pages and from every video's page** (D357, D535 §3–§5): a
  rescan is of one kind, every file read again first (D392). "Rescan everything" on the list,
  "Scan now" and "Rescan" on the own page of a library of any kind; the list and the library's page
  show how far its rescan is, scanning first, then the films and series matched again; and "Rescan"
  in the "…" of a film's, a series', an episode's or an other video's page (`rescan-action.tsx`),
  never an extra's, nor in "Identified incorrectly", for an admin alone. Each says whether it
  started, or one already runs. `libraries.test.tsx`, `rescan.test.tsx`, `library-pages.test.tsx`.
- **The admin's libraries are a list, each with a page of its own, and creating one is a page too**
  (D361): `/libraries` lists each library at a glance with "Manage this library"; `/libraries/<id>`
  holds everything that changes it, deleting it (confirmed first) going back to the list;
  `/libraries/new` creates one, replaced by the new library's page once made. Its folders are rows,
  each written as its place with a button removing it, and Add a folder… opens the file picker
  (below) over every media machine; a folder already chosen, or inside one chosen, is not added, and
  the picker says so (file-picker.md §7). Adding a folder and saying one moved choose in the file
  picker too. `src/library-pages.test.tsx`, `src/libraries.test.tsx`, `src/retire.test.tsx`,
  `src/file-browser.test.tsx`, `src/router.test.ts`.
- **A change to which library lists what asks its preview first, and is never refused on a warning**
  (D671 §6): making a library, adding, retiring or giving a folder and deleting a library each post
  their preview before the change (`library-actions.ts`, `library-create.ts`), the offer of a library
  for each folder one preview per library it would make; where nothing moves
  the change is made with no other question, else the confirm (`change-confirm.tsx`) lists what
  moves, a line on people gaining reach, videos changing kind or a folder inside one title's folder
  in the irreversible red, and only Go ahead sends it. Retiring a folder, which cannot be undone, is
  asked once, by its preview always: its own confirm says what it loses and lists what moves, and
  its Remove the folder retires it (the owner, 2026-12-11). A folder another library has is refused
  at its field, naming
  that library (D671 §2); and each folder says whose folder it is inside, or which libraries' folders
  inside it list what is under them (D671 §11, `folder-nesting.ts`), and on the Libraries list, by
  the same reckoning, each folder inside another library's names that library. `src/retire.test.tsx`,
  `src/library-pages.test.tsx`, `src/screen-refusals.test.tsx`, `src/welcome.test.tsx`.
- **Add a folder and This folder moved… choose in the file picker** (`file-picker.tsx`, opened by
  `file-picker-opener.tsx`, D881, file-picker.md §3), a large modal dialog whose code loads as its
  button is first pointed at or focused (`file-picker-code.tsx`). Its every move is one pure
  reducer's (`file-picker-state.ts`), a typed path is read one way (`file-picker-path.ts`), and its
  focus follows the moves of §3.2: it starts on the row it came from, else the first, never the path
  field; Enter opens a folder, focus on its first row; ‹ comes back to the folder it came out of;
  Right reaches the main button, Up from the first row the path field, as do `/` and Ctrl+L; an
  empty or refused folder puts focus on its own button, else ‹, else Cancel; a double click opens
  one level. The path field left by a press acts by what was pressed, not by where focus went, as
  Safari moves no focus to a pressed button (`useLeavingJudged`, idiosyncrasies.md): Cancel and ‹
  open nothing typed, a row or a suggestion opens itself, a press on nothing that acts opens what
  is typed. Escape, a remote's Back and the browser's Back first put an unfinished path away, then
  close it, and do nothing while the page asks about the place chosen; focus goes back to the main
  button once that asking ends. It names the machine it is on only where there are several (ui.md
  rule 16), and never says how many entries it hides (D882). Where it is wide, Cancel and Use stand
  to the right of its path field and the list has the whole width under them; on a phone they are
  its foot, Use reading "Use this path" (D883). Use names no place, drawn disabled where there is
  none to use, as the path field writes it, the marked file's where a file is wanted; the field holds
  only a valid path or nothing: what a typed path answers that opens nothing a requestor over it
  says (`file-picker-requestor.tsx`), its ways on opening their places, its OK, Escape or Back
  putting the last valid path back with focus there, and a name that isn't there puts the picker
  back where the path was typed. A folder or file the node's user may not use is drawn subdued and
  inert, saying why, Use disabled there (D884 §5); a folder showing nothing says what kind of
  nothing inside the list's box, not as a row, with what the node knows of a volume there, and a
  mounted volume with nothing in it is a warning (D884 §6). Its rows and its choice are read from
  its state by `file-picker-rows.ts`. `src/file-picker.test.tsx`,
  `src/file-picker.browser.test.tsx` (at 360px, 390px, 1000px, 1280px and a television's 960×480),
  `src/file-picker-state.test.ts`, `src/file-picker-path.test.ts`, `src/file-picker-hosts.test.ts`,
  `src/file-picker-code.test.ts`.
- **A modal dialog gives focus back to what had it once it closes** (D361 §3): the browser does not
  for a dialog the page removes (idiosyncrasies.md). `src/modal-dialog.browser.test.tsx`,
  `src/file-picker.browser.test.tsx`.
- **The session token travels in the Authorization header**; images load through the media
  cookie sign-in sets (D154), by addresses from `artUrl` in `@orpheum/sdk`.
- **A poster or still whose image does not load shows its blank and asks for it again** on the
  background changes' schedule (D237), each time by a new address, until it loads or leaves the page,
  so art the server makes after the page was drawn shows with no reload (the owner, 2026-10-25); and
  only while the page holds a sign-in or a membership (`src/who-is-here.ts`'s
  `useIsSignedInOrMember`), the server showing it to no one else, by an image alone, which reads no
  answer's status (D818 §2, §3). Every image a page waits for is asked for by one loop (`ArtLoop`),
  an image shown twice once, and no more than `artAskedAtOnce` at an ask, those asked longest ago
  first (D891 §3). `src/poster.test.tsx`.
- **A film or series with no poster shows its still in the top half of the poster's blank**, the
  blank's own mark below it, and its poster alone once it has one (D362 §2): its card in a list,
  and its own page's poster too. `src/poster.test.tsx`, `src/browse.test.tsx`, `src/title.test.tsx`,
  `src/series.test.tsx`.
- **An other video with no poster shows its 16:9 picture alone, never the upright "No poster"
  card**, wherever it is drawn: its card in a list and its own page alike, the place deciding only
  its centring and size (`isPictureAlone`, D496). With no picture to show, or one that does not
  load, it shows the "No poster" card in the picture's 16:9 shape, as an episode's page with no
  still does (`WideNoPoster`, D497). `src/browse.test.tsx`, `src/title-picture-alone.test.tsx`,
  `src/poster-card.browser.test.tsx`.
- **A row of Continue Watching, whatever its kind, shows its poster (an episode's, else its
  series'), else the full-size "No poster" card with its 16:9 picture in the top half, else that
  card bare** (D498 §1): a row mixing kinds keeps one shape, an other video's card too.
  `src/continue-watching-art.test.tsx`.
- **Next Up is Home's second row, Continue Watching's card with its own heading** (plans/b1.md
  §A): each card plays its episode from the start at once when chosen. `src/home.test.tsx`.
- **A card of Continue Watching or Next Up has no "…"** (D808, the owner, 2026-12-23): no badge
  where a mouse or a finger presses, and nothing at OK held or the Menu key where a remote does, so
  Home offers no hide; the server's hide and the SDK stay for when it comes back.
  `src/continue-watching-menu.test.tsx`.
- **A card's "…" opens by OK held on the card (`cardHoldOpensAfterMs`), the Menu key or
  Shift+F10, and a held OK never also opens the card; a short OK opens it at its release** (D597
  §1, `src/card-hold.ts`). The "…" is a badge over the poster's top trailing corner where a mouse
  or a finger presses, and undrawn, no stop, where a remote does, the link then saying it has a
  menu; there a focused card shows "Hold OK for more" in its first three tabs, never once a hold
  was used (D597 §2–4, `src/card-menu-hint.ts`). Drawn, the badge is Tab's and a pointer's, and no
  arrow stops on it (`data-focus-tab-only`, `src/focus-engine.ts`). `src/poster-card-menu.test.tsx`,
  `src/page-walk.browser.test.tsx`, `src/poster-card.browser.test.tsx`.
- **A grid's tiles in view say so** (`PUT /tiles/interest`) once they settle, again while the tab
  shows, and that none is shown when the grid goes, so the work their pictures need comes first
  (D362 §4, `src/tile-interest.ts`). `src/tile-interest.test.tsx`.
- **A page hidden keeps its interest for 30 s** (D341 §1): a film's or series' page
  (`usePageInterest`, `src/page-interest.ts`) and a grid's tiles say themselves while the tab shows
  and for `hiddenPageKeepsInterestMs` after it hides, so a phone locked for a moment keeps its
  title's place in the node's queue; past that they are dropped, and said again as the tab shows.
  Both read the tab through one reader, `useShownWithin` (`shownWithin`, the SDK's
  `src/shown-page.ts`). A page left, or kept under Play (D637, its effects stopped), drops its
  interest at once. `src/page-interest.test.tsx`, `src/tile-interest.test.tsx`.
- **A screen showing what the server changes in the background asks again** — the lists, a title,
  _Needs a match_, the libraries, This machine, Activity and the home rows — after 2 s, backing
  off while nothing changes to 30 s, and keeps what it shows meanwhile (D237); the waits are the
  server's, from `/client-settings`, through `useBackgroundChanges`. An ask with no answer within
  `askAnswersWithinMs` (60 s) is given up as failed, aborted by its signal and reported, and the poll
  asks again after the failed wait, so one request that never answers cannot stop it for good (the
  owner, 2026-10-24). A read its WebRTC connection left unanswered (`isUnanswered`: silent, or its
  channel closed under it) is asked again at once on the next connection (`askWhileUnanswered`),
  one that can carry it, waiting for a new one while every one up is disconnected (the owner's phone,
  its network changed, production, 2026-11-26; `src/ask-after-network-change.test.ts`), unless its
  answer is single-use, and a poll's that still fails leaves the answer drawn in place (the
  owner's phone back from another app, 2026-11-14). A read that failed, its answer not single-use,
  is read again at once each time the way to the core may work again (`Services.onPathBack`: a
  WebRTC connection up after a time with none, or the browser back online; on the core's own origin
  the transport's word once the requests move onto it, `ownOriginPathBack`), so Home left empty by
  a dropping link fills by itself (the owner's phone, 2026-11-15; VQ351). One way to poll:
  `pollUntilStopped` in `src/polling.ts`, through `useResource` and `usePages`. An ask falling due
  while the page is hidden waits, and is asked once as the page shows again, as
  `shownAndEveryPoller` does, by the one `whenShown` (D891 §3).
  `src/polling.test.ts`, `src/use-resource.test.ts`, `src/use-pages.test.ts`,
  `src/home.test.tsx`, `src/client-reaches.test.ts`, `src/transport-choice.test.tsx`.
- **One key names one read, and the tab keeps its latest answer** (D478): a reader of a key the tab
  read before shows that answer at once and reads again behind it; readers starting together share
  one request; every mounted reader of a key shows what any of them reads; the tab forgets every
  answer as the session changes. Two readers of a key load the same thing; an answer good once (a
  playback opened, a pairing, a grant) is its reader's alone (`isSingleUse`). A page asks for
  nothing the client holds: the shell's person (`MeContext`) and libraries, the page's roles, the
  navigation's count of what needs an admin, and what a write answered (`handAnswer`). The
  admin's Libraries pages alone read the libraries again, with their title counts, which the
  shell's read does not carry (`useLibrariesManagedRead`, D723 §5). An answer whose read began
  less than `answerFreshForMs` ago, with no write sent since, is shown and not asked again
  (`answer-freshness.ts`, `readUnlessFresh`; D891 §3); a reload or `readAgain` reads anew.
  `src/use-resource.test.ts`, `src/together-mine.test.ts`, `src/remembered.test.ts`, `src/account.test.tsx`,
  `src/library-pages.test.tsx`, `src/roles-section.test.tsx`, `src/cast-start-sign.test.tsx`,
  `src/play-castee-controls.test.tsx`, `src/watch-together.test.tsx`.
- **A cast's page keeps the credential it was handed, and sends it back** (the owner, 2026-12-03):
  the tab keeps each cast's session id and credential in its own storage (`src/together-storage.ts`)
  from the cast's start and every list of its casts, and sends them back on the list, a play, a
  move along the sequence and a receiver's take, in the `Orpheum-Cast-Memberships` header, never the
  URL, so the server hands the same credential while the cast stays in its session. It forgets a
  cast's as the cast ends here or is listed no more, and every one as the session changes.
  `src/cast-memberships.test.ts`, `src/app.test.tsx`.
- **Back is the history; Up goes to the page's parent and never adds to it** (D367): no page shows a
  Back of its own on a computer or a phone, the browser's, the gesture's and the remote's being the
  history's; a television's player overlay keeps one, beside its Up (TV Bro keeps its remote's Back
  from the page). Up (`navigation.up`) goes back to the nearest entry behind showing the parent,
  however far, so Back after it never returns down, else puts the parent in the page's place; each
  entry keeps the addresses of this app's entries behind it (`below`) to find it. Where a page sits is
  `src/upward.ts`: an episode, and its playing, under its series at its season under its library; a
  film's playing under the film, an extra and its playing under its film (the server's
  `filmOfExtra`); a film or a series under the library the person came through, else the first of
  those listing it by name (the server's `libraries`); an other video under its library's list at its
  folder, a folder under the one above; Home, a library's list and the account's and
  admin's tops have no parent, and a page with no library to name has Libraries above it (D722). It
  shows as a trail on a computer or a phone, `TV › Show ›
S1E1 Pilot`, each part an Up, a Play page's last part, what plays, a link to its own page, and as
  one "‹ Show" on a television (`src/up-trail.tsx`), nothing drawn over it, a title's backdrop
  below it. A
  remote's Back with nothing of the app behind goes to the parent, as does a television's Back at the
  base laid under a page it opened on. `src/navigation.test.ts`, `src/upward.test.ts` (the research's
  scenarios over the history), `src/up-trail.test.tsx`, `src/play.test.tsx`,
  `src/input-player.browser.test.tsx`, `src/up-trail.browser.test.tsx`.
- **A television's navigation is a rail of icons at the left whose panel opens as focus reaches
  it** (D722 §11): Home, the favorites there is room for, Libraries and Account, each an icon named
  for a reader and none worded; the panel names them, with This device, under the wordmark and the
  household, and offers no Manage, Sign out, About or report. The rail and the panel are shares of
  the screen's width (128 and 512 of 1920, items of 64, a margin of 48 at the left and a twentieth
  of the height above and below: `navigation-television.css`), so a Fire TV's 960-pixel page and a
  set's own draw them alike. The rail is marked as the screen's left side (`data-focus-side`,
  `focus-engine.ts`): Left with nothing left of focus anywhere on the page goes to it, though no
  icon is level with the row left. Focus on the rail opens the panel, focus on the row of the place
  the person is at and the page `inert` under it; Right closes it, focus on the page's control level with the row it was pressed at
  (D775 §4); a
  choice closes it; a press on the dimmed page closes it and presses nothing. The app opens with
  focus on the page's own arrival and the panel closed. **Back** in a top-level page (Home, a
  library, Libraries) opens the panel; with the panel open it asks "Leave Orpheum?", Cancel
  focused; with the list of libraries open it goes back to the panel; on any other page it is the
  page's own. Silk's Back is a step of the history and no key, so an entry is held for it wherever
  Back does one of these (`holdBack`), laid again after each. For an admin while an update waits,
  the panel says so and where they administer, with no page of it to go to.
  `src/navigation-television.test.tsx`, `src/navigation-television.browser.test.tsx`,
  `src/arrival.browser.test.tsx`, `src/focus-navigation.browser.test.tsx`; on a device, VQ497.
- **Back or Forward never starts a film** (D383 §1): a Play page the browser's history returns to,
  by a popstate or by loading the page again (`isLoadedByHistory`), shows in its entry's place its
  title's page, which the Play page noted on its entry once its playback named it
  (`navigation.noteInPlace`), else home; one place reads it, `navigation.ts`, never each screen. A
  film starts only by a deliberate act: Play, a cast, Up next, rejoining Watch Together, Up's own
  step back to the page a stopped cast took over, or a reload of the Play page the person is on.
  Seen on the owner's Fire TV: Back from a page reloaded mid-cast started a film watched earlier
  (2026-10-30). `src/navigation.test.ts`, `src/play-back.test.tsx`; on a device, VQ189.
- **A series is one page; its season, a sort, a view and a search are views of a page, not steps**
  (D367 §9): choosing one replaces the history's entry (`Link`'s `isReplacing`, `RouteChooser`'s
  `isAView`); a series' page shows the season chosen, else that of the person's next episode, else
  the first, chosen from a row of its seasons' posters above the episodes (D379, `SeasonRow`, one
  focus row a remote moves along by Left and Right and leaves by Down into the episodes; each card
  its season's own poster, else its series' poster, else the "No poster" card with the still of one
  of its episodes in the top half, else that card bare, D498 §2; an episode's still in the list, and Up Next's, else the
  "No poster" card in its 16:9 shape, D497 §2); returned
  to after one of its episodes' page or playing
  (`src/episode-reached.ts`), it shows that episode's season with the episode focused; opened by a
  step forward, as from a list, it shows from its top, every episode reached let go at each step
  forward, and any page a step forward opens starts at its top (`src/input-layer.tsx`; the owner's
  Fire TV, 2026-10-29). A list Back returns to (a library's, D722) is drawn at once from the tab's
  memory (`listsKept`, D475 §3), read again behind it, and drawn through the entry it was left
  from, which then takes focus in view (`useListDrawsToFocusNoted`).
  `src/series-page.test.tsx`, `src/input-layer.test.tsx`, `src/input-walk.browser.test.tsx`, `src/series.test.tsx`, `src/library-browse.test.tsx`,
  `src/input-rows.browser.test.tsx`,
  `src/input-player.browser.test.tsx`.
- **A row of posters that scrolls sideways is a `PosterRow`** (`src/poster-row.tsx`; the owner,
  2026-11-04): Home's rows and a series' seasons. For a mouse with no sideways wheel, an arrow at
  each end where there is more that way, shown only on a device whose pointer hovers and is fine,
  while the pointer is over the row or focus is in it; a press moves the row about its width less
  one poster, onto a poster's edge, at once under reduced motion. The arrows are out of Tab's order
  and a remote's (`IconButton`'s `isPointerOnly`), so a phone and a television are as they were.
  Home's newest rows' headings lead nowhere: each row gathers from every library kept on Home, and
  no one library's page is all of it (the owner, 2026-12-14, D722). A row far
  from the view is neither laid out nor painted until it nears it (`content-visibility: auto`),
  keeping the height it last had, so Home kept under Play (D637) lays out only the rows near the
  screen as it shows again; an arrow still reaches a skipped row's cards.
  `src/poster-row.browser.test.tsx`, `src/home.test.tsx`, `src/kept-page-rows.browser.test.tsx`;
  on devices, VQ258.
- **A series' own page offers its person's next episode at once** (the owner, 2026-10-25): the
  server's `nextUp`, played by _Continue S1E3_ where they are partway through it, which resumes, else
  _Play S1E4_; where it cannot be played now, why, and no Play, as a title's page does; at every
  season, none when there is no next one. `src/series.test.tsx`.
- **What a person watched shows a white check, the last of a poster's tray of status cues** (D370
  §2, §3), drawn by `Icon` in `--color-watched` on the tray's dark patch and read "Watched": on films,
  series, other videos, Continue Watching's rewatches and a season's and an episode's rows, never on
  an extra, and nothing fades or greys what it marks; a series or season once its person watched every
  episode. A title's page has the check on its picture, in its corner, and no note of its own
  (plans/info-page-revamp.md). `src/status-cues.test.tsx`,
  `src/watched-mark.test.tsx`, `src/ui-gallery.test.tsx`; on devices, VQ89.
- **A person marks a video, a season or a whole series watched or unwatched on its page** (D370 §4):
  _Mark as watched_, or _Mark as unwatched_ once it is, a button like any other that a remote reaches
  (on a film's or an episode's page the first entry of its "…", its Undo among the notes),
  never a control on a poster; it changes at once and offers Undo, which puts every mark back as it
  was, never a question. `src/watched-mark.test.tsx`; on devices, VQ89.
- **A linked person's mark unwatched asks first and offers no Undo** (D622): it removes the plays at
  their Trakt too, so a title's, a season's or a series' _Mark as unwatched_ opens a confirmation
  saying so, and no Undo follows it; an unlinked person's keeps Undo and no question. Whether the
  person is linked comes with the page's own read (`isTraktLinked`), no request of its own. While a
  change waits to reach Trakt, the title's page says so in a quiet line by its watched state.
  `src/watched-mark.test.tsx`; on devices, VQ474.
- **The Trakt card asks once after linking whether to send what was watched before** (D622 §9):
  _Send it_ and _Don't send_; once declined, one _Send it now_ stays; being sent, it says so; done,
  nothing. `src/trakt-card.test.tsx`; on devices, VQ474.
- **A series is shown in the ordering its person chose** (D159 §1, episode-orderings.md §4): a series
  with more than one offers them, aired first, each by its label with its kind and how many episodes
  it holds; a choice is kept on the server and shows the series at its default season in place of
  the entry, where `?season=N` is a group of the ordering in use (§7 Q10). Its seasons are that ordering's groups,
  headed by their names ("Disc 1", else "Part 2"); Next Up, an episode's page and Continue Watching
  label an episode there ("Disc 1 · 2", "Episode 812"), its page with its aired place on a second
  line; what the ordering leaves out is listed under _Not in this order_ (§7 Q4, Q8). Labels are
  the SDK's `placeCode` and `groupName`, in the catalogue's words (`src/episode-place.ts`), whose
  English a Chromecast says as the SDK's (`src/english-words.test.tsx`). An ordering its provider no longer lists is named with _(no longer
  listed)_ (§6 step 5). Beside the choice, under the same "…", an admin alone chooses _Files are
  numbered in_, the ordering the series' files' numbers are in (D210 §1), aired by default; a choice is
  sent to `PUT /items/{id}/files-ordering` and the page read again (`src/series-orderings.tsx`).
  `src/episode-orderings.test.tsx`.
- **A playing episode offers what plays next, and the person's autoplay plays it** (plans/up-next.md):
  the server's `GET /files/{id}/up-next`, asked once the film has played so it does not compete with
  its first chunks (the efficiency audit's finding 4), the next episode in the person's ordering, shows as _Up
  next: S1E3 · ‹name›_ with its still over the film from the start of its credits where the file has
  a credits segment (D139), else from `upNextLeadMs` (30 s) before its end (D339), and on the end
  screen, a button a mouse, a remote's OK or a controller presses; with autoplay on (the person's own
  switch, on until turned off, on their account) it counts `upNextCountdownMs` (10 s) down from the
  credits, else from the end, and plays it (a cast's receiver from its film's credits too, as its
  remote and a Chromecast show it, D546; plans/up-next.md §9); any press stops the count. The count
  stands while the tab is hidden, a film played on in picture-in-picture too, and runs on from where
  it stood as the tab shows: nothing autoplays for a person not there (D341 §3,
  `src/up-next-hidden.test.tsx`). It has no ✕ (the owner, 2026-11-23): Back
  or Escape puts it away, the film playing on (where all of the overlay shows, its first Back hides
  that, D407 §5), and so does the player's own Back's first press, for a device with no Back key;
  the next Back leaves the film. Its play is the card's one button, so Up reaches it first. It
  takes focus as the film ends, and a television's overlay leaves OK on it to it. Over the film
  without the rest of the overlay (alone, or through a seek's scrub bar) it sits
  in the film's top-right corner, clear of the action, at row 0's end only while all of the overlay
  shows (the owner, 2026-11-09). A film, the last
  episode and one that cannot be read now offer nothing, and at their end the player leaves at once,
  whatever the autoplay, for the page its Up leads to (a film's page, an episode's own), back to that
  entry where it is behind, else in the player's place, never a new entry, so no press at the end plays
  it again (the owner, 2026-11-17; `LeavesAtTheEnd`, `src/play-end.test.tsx`). `src/up-next.test.tsx`,
  `src/autoplay-setting.test.tsx`, `src/player-overlay.test.tsx`, `src/up-next-place.browser.test.tsx`;
  on devices, VQ67.
- **A playing file's intro, recap, preview and credits offer a skip, and its commercials skip
  themselves** (plans/media-segments.md; b1.md Phase C): from the segments of `POST /playback`,
  _Skip intro_ (_recap_, _preview_, _credits_) shows while the position is inside one, from its start
  to just before its end, and its press seeks to the segment's end. It shows alone over the film, as an
  offer in the convenience area, for `skipShownAloneMs` (10 s) from the segment's start, then while the
  controls show and in the bar under the film; a press, or a seek out of the segment, hides it. On a
  television it takes focus as it shows where nothing else has it (never from a control), so OK
  presses it. A finger's tap anywhere on the card takes it: a card pressed itself takes a press on
  its whole ground, and an offer shown before the rest of the overlay lies over the shield that holds
  the controls a tap has just shown (`offer-card.css`, `player-overlay.css`). On an episode with a
  next one Up next takes the place of _Skip credits_, and any skip
  goes while Up next shows: one offer at a time (`PlayersOffers`). A commercial seeks to its end as the
  film comes to it, once in the playback, so a seek back into it plays it. A cast's receiver offers no
  skip, and a Watch Together guest neither skips nor sees one: the host's player leads (D246 §8).
  `src/segments.test.tsx`, `src/segments.browser.test.tsx`, `src/up-next.test.tsx`,
  `src/play-group.test.tsx`.
- **Every way into a film says where it starts** (architecture audit 2026-12-05, item 6): the Play
  route's `start`, the Play page's and a cast's film's, is a `PlayStart` (`src/router.ts`), required,
  so no way in starts at the person's place by leaving a position out: `resumes` (where the person
  left it, which the server's answer gives), `fromTheStart` (0:00), or `startAt(ms)` (a place given:
  a cast's film taken over, a place the page knows, an address's `at`); `startAtOrResume` takes a
  place that may be unknown. One resolver, `startPositionMsOf`, turns it into the position asked
  for, and the address's `at` is written and read through it. `src/router.test.ts`.
- **An episode reached from the one beside it starts at 0:00** (the owner, 2026-12-04): Up next,
  pressed or run out, and the player's next and previous open it `fromTheStart`, wherever its person
  left it, nearly finished too, and a Watch Together host puts its group on it there; a cast's remote's
  ⏮ hands its receiver the episode before at `positionMs: 0` (its ⏭, Up next and the receiver's own
  moves are the server's, which starts them at 0:00 too); a title's Play and Continue watching resume. The next episode's warm-up is asked from 0:00 and kept for that start.
  `src/up-next.test.tsx`, `src/watch-together-player.test.tsx`, `src/play-castee-choices.test.tsx`.
- **A run of autoplays asks before it goes on, and a host's moves their group** (D339): after
  `stillWatchingAfterAutoplays` (3) episodes autoplayed in a row with no press on the page, the next
  film's end shows _Still watching?_, Continue (focused) or Stop (leaves the film), and counts
  nothing; any press starts the run again. A host's player moving on to another film's player, by Up
  next or its autoplay, does not stop their Watch Together session: the next player puts its film on
  for everyone. A group's film ending on its leader's player, the host's or a guest's, with nothing
  next, the server stops as Stop does, the player's state saying it ended (`isAtTheEnd`), and a
  guest by link's Play page then goes to their own page, `/together`, as before the host played
  anything, a signed-in guest's waiting where it is (the owner, 2026-11-17; D516; D774 §2; `src/together-end.test.tsx`). `src/up-next.test.tsx`,
  `src/watch-together.test.tsx`; on devices, VQ69 and VQ70.
- **A Watch Together invitation is short-term** (D346): the host's list says until when each
  waiting link admits; a guest whose link no longer works is told invitations are short-lived and
  to ask for another, and one whose session the server closed as idle is told so. The join's form
  asks first whether its link admits (`POST /together/join/check`, which tells the link's holder
  nothing a join's refusal would not), and one refused, as a link used already in another browser,
  is said in the form's place (the owner, 2026-10-30, VQ172(3)).
  `src/watch-together.test.tsx`, `src/together-join.test.tsx`, `src/play-group.test.tsx`.
- **Lists have no pagination to click through** (web-client.md): the next page loads as the
  end comes into view, with a button that always asks too. `src/end-of-list.tsx`.
- **A button a key moves onto over a long list is a button by role** (the 11-25 batch's item 12):
  Silk on a Fire TV lays the whole page out each time a key focuses a `<button>`, 300 ms a move
  over a list of posters (idiosyncrasies.md, "Silk lays the page out each time a key focuses a
  button"). The one way to draw one is `ButtonByRole` (`src/button-by-role.tsx`): a `div` of role
  button in Tab's order, pressed by a click, by Space, and by OK or Enter through the input layer's
  click, looking as a `<button>` does (`base.css`). The rail's letters, `PopoverButton`'s opener,
  a list box's choices, the chips' Unwatched, Clear and a list's blank posters are drawn by it.
  `src/button-by-role.test.tsx`, `src/library-browse.test.tsx`, `src/player-commands.test.tsx`,
  `src/poster-grid-to-come.browser.test.tsx`, `src/app-shell.browser.test.tsx`.
- **A list by name's alphabet rail moves it to a letter** (the owner, 2026-10-25), asking nothing
  (D475 §2): a library's page reads its list whole in one request, and a letter
  finds its first title among the held entries by each one's `letter` (`placeOfLetter`), # the
  first of all, where none comes after it the last; the list is drawn through it and its poster
  takes focus at the view's top. The rail (`src/alphabet-rail.tsx`, `useHeldLetters` in `src/rail-letters.ts`) shows only
  the letters the held entries are under (`lettersOf`), so its letters follow the list's own
  background poll (D237); a list shows it only sorted by name. A list Z to A lists its
  letters Z to A, and a letter starts it at the letter's first title in that order (D366 §4).
  `src/alphabet-rail.test.tsx`.
- **A list is read whole, in one request** (D475 §2, the owner, 2026-11-11): a library's
  page and its Folders view send no `limit`; the first screen is drawn at once and the
  rest in pieces (`src/use-pages.ts`), and posters stay lazy. `src/alphabet-rail.test.tsx`,
  `src/use-pages.test.ts`.
- **Every sort runs either way** (D366 §2): the Libraries page offers each sort
  its own way and the other (`src/sort-choices.ts`), names A–Z or Z–A, dates newest or oldest
  first; films and series sort by release date too (§1); the Libraries page keeps the way in its
  address (`order`, named only when not the sort's own). `src/library-browse.test.tsx`,
  `src/alphabet-rail.test.tsx`, `src/router.test.ts`.
- **A list's sort and filters are kept for the way back to it, in its address alone** (D470): never
  on the person's account. Back returns to the list as it was left; Up from anything opened from it,
  however far down, goes back to the list behind by its whole address (`upward.ts`'s `libraryCrumb`,
  `navigation.ts`'s `below`); the navigation's libraries are bare addresses, the lists at their defaults
  (Films and Series are gone, D722). `src/upward.test.ts`, `src/up-trail.test.tsx`, `src/app-shell.test.tsx`.
- **A page of posters has no gear** (the owner, 2026-12-25): what one held is set elsewhere, the
  poster size on This device, Show on Home (D366 §5) on Your libraries, and an admin manages a
  library from Server → Libraries. Show on Home is each person's own, kept on their account: every
  library is on Home until left out (`leftOutOfHomeLibraryIds`), the server drawing every row of
  `GET /home` that way (D476 §6). Show in Films or Series (D349 §8) went with those pages (D722):
  the server ignores a choice stored before. `src/home.test.tsx`, `src/library-browse.test.tsx`,
  `src/your-libraries.test.tsx`.
- **A list's sort and filters are one Sort and filter pop-up** (D417): the
  Libraries page has one button, a summary of what is set beside it, opening a name field,
  Genre, Decade and Unwatched (films and series), the sort, and Clear, which drops the filters and
  keeps the sort. Each narrows the posters of that list alone and they add up; each applies at once,
  typed text once typing rests (`typingRestMs`), and the address takes them as the pop-up closes, so
  Back returns to them. Its field keeps Left and Right for its caret and Escape for its pop-up (a
  `type="search"` field spends Escape clearing itself, idiosyncrasies.md); a chooser opened in it
  closes alone on a choice (`popover.tsx`). It fits a phone within the owner's half-screen pop-up
  width. A search across titles, people and genres waits for its own plan (D417 §2).
  `src/listing-tools.tsx`, `src/list-filters.ts`, `src/list-chips.tsx`; `src/list-filters.test.ts`,
  `src/list-chips.test.tsx`, `src/library-browse.test.tsx`, `src/list-criteria.browser.test.tsx`,
  `src/input-pages.browser.test.tsx`.
- **A film's and a series' genres open their list filtered by each** (b2.md Phase A): among the
  facts under the name, in the order the server sends, each a link to the page of the library the
  title came through, else the first listing it by name, else the Libraries page (D722), at the list
  pop-up's own `genre` address (`routeHref`), which a remote reaches by Up from Play; an episode's
  page shows none, its genres being its series', and a title with none shows no line
  (`GenreLinks`, `src/title-head.tsx`). `src/title-genres.test.tsx`,
  `src/title-head.browser.test.tsx`.
- **Libraries replaces Search in the top bar** (D349): one page for every library the person
  reaches, the first chosen by name on a fresh visit and the chosen library, the view, the folder,
  the sort and a search query all held in its address (`/browse`), so Back and a reload return to
  it; a film library lists its films, a series library its series, a mixed one both (every library together is
  gone, D722: a library is reached only at `/browse?library=<id>`), each by name or newest first, a film or series library by release date too, each
  either way; an other library lists its videos by name (the
  default, as every kind's, D499), recorded date, file name or newest added, with a view of _All_ or _Folders_, a 16:9 tile and its
  recorded date in place of a poster and a year; its folders are only a view, each leading into its
  own, with a trail back out (D367); the view and the sort are each a focusable
  drop-down (`src/route-chooser.tsx`, over `drop-down.tsx`), since a native `<select>` is
  unreliable on a television's browser, its button marked by a down chevron as opening a list. The
  page has no library chooser, its heading the library shown: **the navigation's Libraries opens a
  list of the person's libraries** (the owner, 2026-10-28; D722 §5, `src/libraries-list.tsx`),
  each by name and its kind's icon (`src/library-kind.tsx`, a kind not known here
  the Libraries icon, D722), the one shown marked; with one library it
  goes straight to that library's page.
  `src/library-browse.test.tsx`, `src/route-chooser.test.tsx`, `src/libraries-list.test.tsx`,
  `src/library-kind.test.tsx`,
  `src/library-browse.browser.test.tsx`, `src/input-pages.browser.test.tsx`; on devices, VQ72,
  VQ181.
- **A chooser and a page's "…" are one drop-down** (`src/drop-down.tsx`, the owner, 2026-10-28):
  a button, the chooser's with its chevron and the menu's its icon alone, that opens a pop-up
  (`popover.tsx`, modal by `modal-layer.ts` as a dialog is) holding a list of places
  (`list-box.tsx`), with no Close (the owner, 2026-11-02; D408 §2); a press outside it closes it and
  presses nothing under it; it closes on a place pressed, Escape, Back of either kind, Left or
  Right, wherever focus is in it, focus back on its button. It opens at its button
  (`drop-down-place.ts`): on a big screen its current choice over the button, as a select's list;
  on a phone's width a pop-up over the button; inside the screen either way, less a little room at
  each edge and the device's safe area that no pop-up covers (`tokens.css`'s `--screen-edge-room-*`;
  the owner, 2026-11-03), a big screen's list cut at that room's edge and scrolling within itself,
  its choice still over the button, while it keeps half its height, else moved (the owner,
  2026-10-29). A pop-up is as wide as its widest choice or control unwrapped, wherever its button
  is, but no wider than half the screen nor capped under 16rem (`--popover-widest`), a longer one
  wrapping (the owner, 2026-11-03); a line that only informs (`ListNote`) wraps to that width and
  never widens it (D408 §7); 🔊's grows out of its button as every menu over the film does
  (D774 §8); focused on its current place, a place either side of it in view where it has them, and a place of context kept beyond
  the one focused as it moves (D408 §3); and its opening and closing never move the page. A library's
  page's sort and its files' Show are choosers too (`ActionChooser`), and so, where a
  native `<select>` was, which a television's browser cannot work (the 2026-10-27 widget audit;
  plans/toolkit.md step 6), are the audio and subtitle menus under the film, Find subtitles' Language and a series' Order (`src/audio-tracks.ts`,
  `src/subtitles.tsx`, `src/subtitle-search.tsx`, `src/series.tsx`; `src/subtitles.test.tsx`, `src/play.test.tsx`, `src/sound.test.tsx`, `src/subtitle-search.test.tsx`, `src/episode-orderings.test.tsx`; VQ253). **Every modal dialog closes on the browser's own Back** (D367
  §10), a Fire TV's remote Back in Silk being a step of the history: an entry held over the page's
  while it is open (`navigation.ts`'s `holdBack`), which a close another way takes away and a choice
  that moves the page takes away first, so the history is as it would be with nothing open.
  `src/navigation.test.ts`, `src/route-chooser.test.tsx`, `src/app-shell.test.tsx`,
  `src/series-page.test.tsx`, `src/input-pages.browser.test.tsx`,
  `src/app-shell.browser.test.tsx`, `src/drop-down.browser.test.tsx`, `src/drop-down.test.tsx`,
  `src/modal-dialog.browser.test.tsx`, `src/player-menus.browser.test.tsx`,
  `src/popover.browser.test.tsx`; on devices, VQ97, VQ250, VQ251, VQ252.
- **A chosen subtitle track offers its style, Automatic, Simple or Full, and keeps it for the
  film or series** (`useSubtitleStyleChoices` in `src/subtitles.tsx`, D616 §1, D658): under the
  film beside its track and in 💬 as a submenu after Subtitles, none while subtitles are off. It
  starts as the style in effect, the film's or series', else the device's default, else Simple on a
  television and Automatic elsewhere (`subtitleStyleInEffect` in `src/subtitle-style-default.ts`),
  so the Full renderer runs on a television only where the person chose Full or Automatic. A change
  redraws the track in it and is kept apart from the track (`subtitleStyle`), except by a Watch
  Together guest, who keeps no choice and sees it drawn all the same. The device's default is chosen
  on the This device page (`src/this-device.tsx`). `src/subtitle-style.test.tsx`,
  `src/this-device.test.tsx`.
- **A device draws its posters at its own poster size** (D697, `src/magnification.ts`): a count of
  posters a row across the device's whole screen, by its kind (`postersARowOf`: a phone 2 to 5, a
  tablet 3 to 8, a television 4 to 11, a desktop 5 to 14), from which a poster's width is reckoned
  once in pixels (`--poster-width` on the root), so a resized window or a turned phone keeps its
  posters' size and a grid's spare room goes between them. On a desktop and a tablet the
  navigation's rail stands beside every page, so its width comes off the screen's before the count
  divides it (`rowRoomOf`'s `rail`; D722 §13, built for the owner to look at before D697 is
  amended). The text under a poster follows the
  width between a floor and a ceiling (`--font-size-poster-caption`, `src/tokens.css`), a
  television's larger. Nothing else is sized by it. The count is kept in this browser
  (`orpheum.magnification.postersARow`), not on the server, and applied at the start of the client and of the
  loader, before either draws. Set on This device (`src/magnification-setting.tsx`), it takes
  effect at once. A poster's
  img tells the browser the width drawn (`posterTileSizes`, `src/art-shown.ts`). A television's
  posters give up the rail's share of the width, the room between the rail and the page, 2.5% of
  its screen's width (`televisionPageGap`), and the set's margins at the left and the right (D814).
  `src/magnification.test.ts`, `src/client-start-magnification.test.tsx`,
  `src/loader-main.test.tsx`, `src/this-device.test.tsx`, `src/poster.test.tsx`.
- **A television's four margins are its person's to set** (D814, `src/display-calibration.ts`):
  how far in from each edge the set still shows the picture, 0 to 8% in steps of 0.5 across and 1
  up and down, 2, 2, 4 and 4 until set. Kept in this browser (`orpheum.display.margins`), with the
  page's height while last full screen (`orpheum.display.fullScreenHeight`), so a browser's bar
  above a page not full screen comes off the top margin. Set on a television alone as
  `--display-margin-<edge>` on the root, in px, which the rail, the page, the bar, the alphabet, the
  player's overlay and a page's caption over a film stand inside; elsewhere none is set. Set on
  Calibrate display (`src/calibrate-display.tsx`), the whole screen, no rail nor bar, offered on This
  device on a television alone; Accept keeps the trial, and Cancel, Back and full screen left
  unasked keep nothing. `src/display-calibration.test.ts`, `src/calibrate-display.test.tsx`,
  `src/this-device.test.tsx`, `src/app-shell.test.tsx`, `src/loader-main.test.tsx`.
- **A television keeps its arrow keys** (D697 §7, `isTelevisionsDeadEnd` in
  `src/input-commands.ts`): the input layer prevents the default of every arrow on a television, a
  move found or not, since Silk's own spatial navigation lays out the whole page for one left to
  it. `src/input-commands.test.tsx`.
- **A list nests another only as a submenu** (`ListSubmenu` in `src/list-box.tsx`, D490): its
  entry names it and its current value, "Quality: 0.6 GB per hour ›"; OK, Right, a tap or a click
  puts its list in the list's place, a back row first, focused on its current choice; the back
  row, Left, Back or the browser's Back returns, the pop-up open, focus on the entry; the list's
  other lines are hidden, not unmounted, and the pop-up is laid at its button again
  (`tellPopoverContentChanged`), inside the screen. ⚙'s Quality is one, and 💬's audio track, subtitles and subtitle style.
  `src/player-menus.test.tsx`, `src/player-menus-input.browser.test.tsx`,
  `src/drop-down.test.tsx`, `src/drop-down.browser.test.tsx`; on devices, VQ338, VQ339.
- **The player's ⚙ keeps no sound setting** (D538 §8, §10, the revamp's menu spec, D754 §7, D774
  §8, §12): Quality, For testers and Report a problem, its last row; no Start over, which the
  timeline does; How it plays, the bare player and Play the original file are in the Debug drawer
  (R72); the subtitles' timing is 💬 Audio & subtitles'. Every sound setting is in 🔊
  (`src/sound-menu.tsx`). Quality is the device's own
  quality for limited networks (D850 §1), Automatic or a rung by its height and GB per hour, "1080p · 0.9 GB
  per hour", two rungs that say the same one row, the higher (D774 §5;
  `src/player-menus-more.test.tsx`), with This network is limited
  and, where the core remembers it, Forget (`QualityChoices`, `src/data-cap-choices.tsx`; D488,
  D490, D769). A cast's remote's ⚙ has the same Data saver, its row first, over the device cast to:
  its rungs and data saver read from the core as ⚙ opens and after each change, each choice PUT on
  the receiver's device, none where it is offered no rungs (`DataSaverChoices`,
  `src/cast-remote-data-saver.tsx`, D850 §3; `src/play-castee-data-saver.test.tsx`; on a device,
  VQ573). Both menus are worked alike by a mouse, a finger, the
  keyboard and a remote at a phone's width upright and on its side, a computer's and a
  television's, focus always on a row and its ring shown. `src/player-menus.test.tsx`,
  `src/sound-menu.test.tsx`, `src/player-menus-input.browser.test.tsx`; on devices, VQ379.
- **A page's rarely used actions are under its vertical "…", and a dialog a drop-down's place opens
  takes the list's place** (`src/more-actions.tsx`, the owner, 2026-10-29): the one drop-down with
  no chevron, after a page's Play and Mark as watched, none where the person has nothing there: a
  title's and a series' Rescan and "Identified incorrectly" (an admin's, one dialog offering Enter
  manually and Report this, `src/match-correction.tsx`) and a series' Order. The list closes as its
  place's dialog opens, never stacked under it, so one press outside the dialog is back on the page,
  and focus goes back to the "…" (`modal-dialog.tsx`'s chain of what each dialog gives focus back
  to). `src/more-actions.browser.test.tsx`, `src/title.test.tsx`, `src/episode-orderings.test.tsx`,
  `src/rescan.test.tsx`, `src/input-pages.browser.test.tsx`; on devices, VQ161.
- **About credits TMDB with its logo and exact notice, and names what we are built on**
  (D213 §7). `src/about.test.tsx`.
- **Privacy is readable by anyone at `/privacy`, and links from About** (trakt.md, D610: Trakt asks
  an app for a privacy page before it grants production access): signed in a screen in the shell,
  signed out a page of its own with no sign-in in its way, at the core's address and at the
  loader's alike, where it is shown before the loader goes to any household (`src/privacy.tsx`).
  Its words are the catalogue's, and the build writes them as plain text at `/privacy.md` from the
  English catalogue (`src/privacy-text.ts`, the `orpheum-privacy-text` plugin in `vite.config.ts`),
  which the page's `<noscript>` names. `src/privacy.test.tsx`, `src/about.test.tsx`,
  `src/app.test.tsx`, `src/loader-pages.test.tsx`.
- **The sound timing test is a page of This device's, at `/this-device/sound-timing`**, the one
  part of the device lab kept when the lab went (D555 §12; the owner, 2026-11-25), linked from This
  device for everyone: it asks the server for its sound timing clip, a flash and a beep each second,
  and plays it on the Play page as any film, so its sound is levelled and moved by the device's
  sound offset as a film's is (`src/sound-timing.tsx`). `src/sound-timing.test.tsx`,
  `src/this-device.test.tsx`, `src/router.test.ts`; on devices, VQ269.
- **Every page is driven by a remote, a keyboard or a game controller**
  (controller-input-2026-10-25.md §6.1; the owner, 2026-10-25): one input layer
  (`src/input-commands.ts`, run around every screen by `src/input-layer.tsx`) turns a key (by its
  `key`, then the platforms' keyCodes), a controller's buttons, D-pad and left stick
  (`src/input-pad-poll.ts`, its OK by its make or as chosen on This device, polled 15 times a second
  by a timer, never each frame, only while a pad is connected and someone listens: "Poll 15x per
  second and we'll see if people complain", the owner, 2026-11-07; a hold's repeats keep their times
  between polls, `src/input-pad-poll.test.ts`) and the browser's media
  seeking into commands; pages hear commands, never keys, and single-letter shortcuts have none
  but the player's own F and M, which it hears as it hears Space (`src/player-commands.ts`).
  Each device's driver tells a command's hold alike (`CommandHold`, the owner, 2026-11-04): started
  at its press, continued at each repeat, marked or not (Silk's are not, VQ122), a stick's and a
  D-pad's too, and released as its key or button goes up, its stick centres or turns, its pad goes or
  the page loses the keys (`onCommandRelease`), a key down again over a second after its last starts
  a new hold, its keyup lost (`keyRepeatsWithinMs`); a controller's seek buttons repeat as its stick does, its other buttons never (VQ264); pages read the
  hold, never a key's `repeat` (`src/input-holds.test.tsx`). A
  command is offered first at what has focus, so an open menu or dialog answers Back before
  anything else; one no one answers moves real DOM focus by the geometric engine
  (`src/focus-navigation.ts`, `src/focus-engine.ts`), searching the marked container around focus
  before the page (`data-focus-container`: the navigation, a row or grid, the player, within an open dialog alone), presses
  what has focus (a list's choices opened by a key, stepped through by a controller's OK, which
  cannot work a browser's own list), or goes back as the page's own Back does
  (`useBackTarget`, `src/play-up.tsx`). OK on a form's checkbox or radio ticks it and never submits the form,
  whatever the browser sends after (`src/form-ok.ts`, on the loader's pages too, which run no input
  layer; a browser takes Enter on a checkbox for the form's submission, idiosyncrasies.md), each OK in
  a form noted for the core's log at its debug level (`noteForTheLog`; the owner's Fire TV,
  2026-10-30; `src/form-ok.test.ts`, `src/realm-sign-in.browser.test.tsx`; VQ199). An arrow inside a
  text field's value or a range's is the field's; one with nowhere to go is the browser's. The
  first arrow starts in the main content, not the navigation; Down from a page's top line, its heading
  and its tools (`topLineAttribute`: Home's, a library's), lands in the row under
  it whatever that row's length, on its nearest control across, never a longer row further down nor
  the alphabet rail beside a list (D714 §2; `nearestInNextRow`, `src/focus-engine.test.ts`,
  `src/top-line.browser.test.tsx`), and Down or Up from a row of posters (`posterRowAttribute`, every
  `PosterRow`) lands likewise in the row of posters under or over it, none passed over; from the first
  row Up goes on to the top line (D719; `inNextRow`, `src/focus-engine.test.ts`,
  `src/poster-rows.browser.test.tsx`); a control standing between two rows, in a row's section and
  in no row itself (a See all), is passed, and takes the arrow only from a poster it stands over or
  under (D720; `rowOfPostersPast`, `src/poster-rows.browser.test.tsx`); every arrow goes to the nearest
  control in its line, no container remembering what last had focus in it, and a straight run of
  arrows keeps its place across, so Up from a row's fifth poster to a wide bar and Down again comes
  back to the fifth poster, a turn or any focus no arrow moved starting a new run (D775 §1, §2;
  `src/focus-run.ts`, `src/focus-navigation.browser.test.tsx`); the focused element is scrolled into view no
  further than it must be, clear of the sticky banner, and Up or Down over more than half a screen
  of text scrolls through it a step at a time before the control past it takes focus, as Up or
  Down on a text that takes focus to be read (`readThroughMark`: a file's whole error in its
  dialog) scrolls the box it scrolls in, or the page, a step at a time until its end shows; a
  controller's move is shown as a key's is (`:focus-visible`), a pointer's never, and an arrow's
  always, the ring shown on the focus an arrow that cannot move stays on; Back returns focus to what had it on the page left, noted
  on its history entry as the page was left and found once the page draws it (`src/focus-memory.ts`),
  Silk's Back too. The player answers with its own controls on every device, never the browser's
  (D369 §2; `src/player-commands.ts`): play/pause wherever focus is, OK on the video, Space on the
  video, on nothing or on the player's own timeline, while on one of the player's buttons Space
  presses it, as OK does (D407 §5), the cast receiver's Space still playing with nothing focused, a 10 s seek by the seeking buttons, the
  browser's media controls and Left and Right while the video, nothing or the player's timeline has
  focus, + and − moving the volume 5 % wherever focus is but a text field, + turning a muted film's
  sound on (D407 §10), M muting and unmuting and F putting the stage full screen or leaving it
  where focus is the player's, its buttons too, neither with Ctrl, Alt or Cmd nor held, and Back leaving
  full screen before the page; the same answers whatever the target, the video or a castee
  (`PlayerStage`, D555 §8), and on a Watch Together guest's page, each key doing what its button
  does for the guest: play and pause and the seeks only where the link gives them, as only then
  are those buttons drawn, ⏮ and ⏭ where it puts on another episode, the volume, M and F always
  (`CommandRights`, D557 §6; `src/play-group-keys.test.tsx`); every control over and under the video is
  reached by arrows. A seek is shown before it is made (`src/seek-ahead.ts`): each press of an
  arrow or seeking button moves the timeline's marker and time alone 10 s, a held one, a remote's
  key and a controller's stick alike, by the time held, faster each 2 s, and the film seeks once,
  there, as the presses rest (three quarters of a second, a held one's after its release); a press on the timeline shows its place at once; and the place shown stays
  until the seek lands; a seek still waiting as the player lets its video go is never made
  (`src/film-player.test.tsx`). A remote's drags and steps are one command once they rest the same way
  (the owner, Fire TV, 2026-10-29). In full screen, the browser's or a stage filling the window, on a
  computer, and on a phone on its side, the controls are the overlay (`src/player-overlay.tsx`, D407
  §1, §5, D555 §8), its play and pause larger than the rest: its rows, Up and the
  convenience area (Up next, Still watching, when the film ends), the timeline, whose arrows are
  commands (`data-focus-arrows-are-commands`), and the buttons, ⏮ ⏪ ▶ ⏩ ⏭ and Talk 🔊 💬 ⚙ ⤢, with
  the 🔊, 💬 Audio & subtitles and ⚙ menus (`src/player-menus.tsx`, D407 §8, R61), which hold the film's
  choices in every layout, nothing of them under the film (the owner, 2026-11-26). Held upright out
  of full screen, the controls under the film are the remote's pad (`src/page-controls.tsx`'s
  `ControlsBar`, `src/remote-pad.tsx`): the timeline, its track a step under the picture, the pad
  with no volume's row, and the menus' row end-aligned with ⤢ last (`src/page-controls.test.tsx`),
  with no time the film ends and no sign of Cast or Watch Together (R42, R44;
  `src/play-layout.browser.test.tsx`); a press of play that plays or
  Down from the buttons puts focus on the video so the overlay hides (D407 §6), and + and − show the
  volume they leave a moment (D407 §10). 🔊 is a menu opened by a press alone, never a hover
  (D774 §8), drawn wherever something in it can be used and never empty (D774 §12): its volume
  shows where there is mixing to do (`controlsShown`'s `hasVoicesToMix`, `volume`): always on a
  computer with no touch screen, and on a television, a touch screen or where the page cannot set
  the volume only while a session's voices play with the film; below it, or alone, are the Sound
  rows (`sound`, `src/sound-menu.tsx`'s `soundRowsOf`): the dialogue boost, the dynamic range, and
  an admin's file timing; ⚙ holds no Sound anywhere, and a cast's remote's 🔊 holds, on every device,
  the film's level on the receiver wherever it says a film channel, worked as the phone's pad works
  it (`useReceiverFilmSound`, D820 §1), then the receiver's Sound rows. The volume is one row of horizontal sliders
  (`src/volume-row.tsx`, D440 §2): mute, then the film's, marked by a film icon, or where the page cannot set
  the film's volume (an iPhone) the word that the phone's buttons do in its place; then, in a Watch
  Together session (`SessionVoiceContext`) with others' voices, the one Voices ↔ Film slider
  (D768 §5), Voices at its end, marked by Watch Together's icon: it scales every other
  person's voice and never the film (`src/voices-balance.ts`, the SDK's `voicesGain`), silent at the
  Film end, as they come at its middle, at `partnerGainMost` at the Voices end (D768 §2), and it is
  kept on the device (`src/kept-level.ts`, D768 §3), so it moves the voices on an iPhone too, where
  the film's volume is the buttons'. Each row is one stop of the d-pad: Right from mute goes to its
  slider, Left and Right set the slider, Up and Down move between rows, a finger drags each. Each person's own volume is in their ⋮
  as Voice loudness, with no Reset, on the host's panel and a guest's alike (`AdjustVolume`, D768 §4,
  D867 §10);
  the session's Your sound has the same balance as a level slider, Voices at its left, in the film's
  volume's place (`src/voices-balance-slider.tsx`, D768 §1). Talk sits beside 🔊 in a session on a
  device with a microphone (`SessionTalk`, `src/has-microphone.ts`, D440 §3).
  `src/volume-row.test.tsx`, `src/voices-balance.test.ts`, `src/has-microphone.test.ts`. A television's player opens full screen; on every other
  device the stage fills the window only in full screen, the page's top bar shown above it out of
  it (D555 §9, `src/play-layout.browser.test.tsx`). Out of it a computer's player fills the space
  above the bar, the picture and the overlay over it from the window's top and sides to the bar's
  top, black round a film of another shape, with no frame and no band of the page between it and
  the bar (D774 §9, `src/play.css`; `src/play-layout.browser.test.tsx`; VQ544), a guest by link's as everyone's, their page being in the shell's frame (D816, `src/play-layout-link-guest.browser.test.tsx`). On a phone held upright out of full screen
  (`src/upright.ts`) nothing lies over the film (D407 §9, D555 §8, `src/page-controls.tsx`): the
  controls are under it, never hidden, the timeline, the same buttons but the menus, which stay under
  them on the page, and the offers as ordinary buttons after a television's ‹; Down on the video goes
  to play, and as full screen ends unasked (a Fire TV's Back) focus goes to play, so the next Back
  leaves the page. The player's own controls name the video they command
  (`markPlayersControls`), as the bar under the film is outside its stage. A mouse's click on a
  computer's film plays or pauses it and its double click puts it full screen; a finger's or a pen's
  never does either, nor a click whose pointerType is not the mouse's or that comes just after a touch
  on the screen, as some phones' browsers give a tap's click (`TouchClock` in `src/player-taps.ts`,
  idiosyncrasies.md; the owner, 2026-11-13). For 0.2 s after the full-screen overlay
  shows, none of its controls takes a finger's, a pen's or a mouse's touch, in browser full screen
  too, so a second tap meant for the picture does not jump the film or press a button: nothing in it
  takes a hit (`data-held`, `player-overlay.css`) and its capture-phase listener stops every event of
  a gesture that came down in the hold, a drag to its end; a key's or a remote's press, and the click
  a key makes, is never held (`overlayHeldForMs` and `useOverlayHeld` in `src/player-taps.ts`; the
  owner, 2026-11-15, option a of three, widened to every control, VQ347;
  `src/player-overlay-held.test.tsx`, `src/player-overlay-held.browser.test.tsx`). `src/player-overlay.test.tsx`, `src/page-controls.test.tsx`,
  `src/seek-ahead.test.ts`, `src/timeline.test.tsx`, `src/play-castee-controls.test.tsx`,
  `src/player-commands.test.tsx`, `src/player-overlay.test.tsx`, `src/input-player.browser.test.tsx`,
  `src/input-commands.test.tsx`, `src/input-layer.test.tsx`,
  `src/focus-memory.test.ts`, `src/focus-engine.test.ts`, `src/input-buttons.test.ts`,
  `src/input-pads.test.ts`, `src/navigation.test.ts`, `src/app-shell.test.tsx`,
  `src/modal-dialog.test.tsx`, `src/modal-dialog.browser.test.tsx`, and the walks of every page
  in Chromium and Firefox at Silk's 960 × 480 and a desktop's size, `src/input-walk.browser.test.tsx`,
  `src/input-rows.browser.test.tsx`, `src/input-pages.browser.test.tsx`,
  `src/focus-navigation.browser.test.tsx`; on devices, VQ61 and VQ62.
  A row that scrolls sideways keeps room for the focus ring (`--focus-ring-room` in
  `src/tokens.css`), which it would clip.
- **A page opens on what it is for, says where it is, and Back finds where the person was**
  (ui-audit-2026-11-04.md R3–R6; the owner, 2026-11-04). _Arrival_ (R3): a page or dialog marks
  its main action with `arrivalMark` and focus goes there as it is drawn (`arriveWhenDrawn`,
  `src/focus-navigation.ts`; a dialog's by `src/modal-layer.ts`), shown with a ring after a key or
  a controller and none after a pointer or before any press (`focusAfterNoPress`; but on a
  television, whose remote is its only input; the picture, which holds focus for the player's keys,
  never shows one, nor does a place the page moves focus to by itself, as Activity's
  ended ones (the owner, 2026-12-07): `focusAPlace`, `src/jobs.test.tsx`; and the video the player gives focus back to after a
  press on its own controls shows none either, `src/player-commands.test.tsx`), every focus the
  app gives going through `src/focus-navigation.ts` (the lint's `noDirectFocus` refuses `.focus()` elsewhere,
  `eslint.config.js`), and taken only from nothing or from what opened it, never
  once the person has moved on; `src/arrival.browser.test.tsx`, its "focus a script gives before any
  key or controller has pressed" for the ring. As the app opens, before any press, focus goes in
  the page's arrival's place to the top bar's Home mark (`openingMark`, `openingArrivalIn`; the
  owner, 2026-11-26), where every key's move starts: but where the page's arrival is a text field,
  the page draws no top bar, or it marks no arrival (the Play page, whose picture takes focus); a
  page opened after keeps its own. A dialog with no marked arrival
  decides its own from its choices (D421): its first not marked a dangerous action
  (`dangerousMark`), never its Close, or, where every choice is, none, focus resting on the dialog
  itself (`choiceArrivalIn`); "where a dialog's focus arrives as it opens (D421)" in
  `src/modal-dialog.browser.test.tsx`. _The announcer_ (R4): the input
  layer appends one polite `<output>` to `document.body` and puts the new page's heading in it once
  the page draws it, so a screen reader says where it now is while focus stays on the arrival
  (`src/input-layer-run.ts`); "stays off the heading, which is announced, on a page opened and on one
  Back returns to" in `src/arrival.browser.test.tsx`. _Back's restore_ (R5): Back returns focus to
  what had it on the page left, noted on its history entry and found once the page draws it, before
  the page's arrival (`src/focus-memory.ts`); where the page returned to, having drawn what it
  will (no loading note, busy part or growing list left in it: `arrivalOnceDrawn`,
  `src/focus-navigation.ts`), no longer draws it and focus is on nothing, its arrival, as a fresh
  visit has it (the owner, 2026-11-30), never at the first look, which still sees the page left,
  and never over what a closed menu gave focus back to; a closed dialog or pop-up gives focus back to its
  opener (`src/modal-layer.ts`); a series' season is chosen in its place, no history step.
  `src/focus-memory.test.ts`, "gives focus back to the link a page was left by when Back returns to
  it", "gives focus to the page's arrival when Back returns to a page that no longer draws what had
  it", "waits for the page to draw what it will before giving its arrival what had focus's place"
  and "a page's arrival once it has drawn what it will" in `src/input-layer.test.tsx`, "lands on
  Overview's arrival by Back from Files that failed, its line gone" in
  `src/input-pages.browser.test.tsx`, "goes back to the episode it opened at %s, not the page's Play"
  in `src/input-rows.browser.test.tsx`, "a modal dialog closed" in
  `src/modal-dialog.browser.test.tsx`, "a pop-up closed" in `src/popover.browser.test.tsx`, "reaches
  every control of a series' page, and picks a season in its place" in
  `src/input-pages.browser.test.tsx`. _The fallback_ (R6): where nothing lies in line that way, an
  arrow from a control in no row or grid goes to the nearest off the line (`nearestOffTheLine`,
  `src/focus-engine.ts`), a grid's short last row keeping Right where it is (Q3); and an arrow
  searches the page's main content whole before the navigation, so Up from a list shorter than a row
  reaches its tools first (`containerAround`; the owner, 2026-11-04). `src/focus-engine.test.ts`,
  `src/focus-navigation.browser.test.tsx`, "goes Up from a list shorter than a row to its tools, where Up
  again stays, and Left to the rail (the owner, 2026-11-04; D722)" in
  `src/input-pages-lists.browser.test.tsx`. _Down from
  the way up_ does not pass the page's arrival (`beforeArrivalAttribute`, `src/focus-navigation.ts`):
  a title's Play is beside its poster and the nearest control straight below the trail is its list's,
  so Down went past the head; "Down from the way up" in `src/focus-navigation.browser.test.tsx`. _The walk_:
  every page the test services draw is walked by arrows from its arrival, failing on a control it
  cannot reach, the pages it leaves to others listed in it with why,
  `src/page-walk.browser.test.tsx`.
- **Focus only adds** (D189): ring, lift and modest scale are custom properties in
  `src/tokens.css`. Review-only until the first tile lands; then the geometry and luminance
  tests of [testing-strategy.md](../../../docs/contributors/design/plans/testing-strategy.md) enforce it.
- **Every icon is drawn by `Icon` and coloured by where it is drawn** (the owner, 2026-10-27):
  `src/icon.tsx` writes each icon's SVG, the QR code's alone apart, as a scanner needs black on
  white. Each drawing is in one of two files, never beside the screen that uses it: the player's in
  `src/player-icons.tsx`, every other in `src/icons.tsx` (`src/icon.test.tsx`), so a second screen
  takes the drawing and does not draw a near copy; their own sizes and colours are `src/icons.css`'s, a screen's sheet keeping only where it sets one apart. Its marks are the text colour, `currentColor`; a two-tone cue's ground behind them is
  `--icon-ground`; the region it is drawn in sets both, a status cue's its own class from its tokens.
  `src/icon.test.tsx`; the cues' colours, `src/app-shell.browser.test.tsx`; each icon together at
  `/ui-gallery`, `src/ui-gallery.test.tsx`.
- **Every colour is a token** (D138 §4), what is drawn over a film too (`--color-on-video`,
  `--color-video-scrim`, `--color-video-card`, `--color-video-control`, D369 §1): a stylesheet writes
  none out but `src/tokens.css` and the gallery's made-up posters. `src/colour-tokens.test.ts`.
- **The tokens have one source, `src/tokens.ts`**, as data a native theme can import
  (audit-client-2026-12-30.md §2.3 (c)): `src/tokens-css.ts` writes `src/tokens.css` from it
  (`node web/apps/web/src/write-tokens-css.ts`), its notes beside their values, and the file
  committed is the file written. `src/tokens-css.test.ts`.
- **The focus ring is whole where the browser asks for more contrast** (`forced-colors: active`,
  `prefers-contrast: more`): a stylesheet takes it away (`outline: none`: the dialog itself, the
  overlay's scrub bar, the film's mute while a person's slider is the one moved) only inside
  `@media (forced-colors: none) and (prefers-contrast: no-preference)`, and under forced colours,
  which draw no shadow, the ring's outline is the system's `Highlight`.
  `src/focus-ring-contrast.test.ts`.
- **A height against the screen is what it shows** (`100dvh`, never `100vh`, which on a phone is
  its height with the toolbars gone), and **a heading balances its lines** (`text-wrap: balance`
  on `h1`–`h3`). `src/stylesheet-choices.test.ts`.
- **What the page's content-security policy refuses, or in report-only would refuse, goes to the
  core's log** (`noteForTheLog`), each place once a page, at most ten: the client's pages are sent
  `require-trusted-types-for 'script'` report-only (internal/core/webclient), so the sinks still
  fed strings are found on the devices before it is enforced. `src/policy-violations.test.ts`;
  its start, VQ299.
- **A layout primitive's gap is a step of the space scale, by name** (the 2026-10-05 architecture
  research's R2; plans/toolkit.md step 5): `Stack`, its children in a column, lined up across it
  by `align` and drawn as the `element` asked for (a `div`, or a `p`, `ul`, `ol`, `li` or
  `header`), and `Cluster`, in a row that wraps, lined up across it by `align`, placed along it
  by `justify` and drawn as its `element` (a `div`, or a `p`, `li` or `header`) (`src/layout.tsx`;
  the owner, 2026-12-14, D716), take `space` as `"1"` to `"7"`, tokens.css's
  `--space-1` to `--space-7`, never a length, which `tsc` refuses. Each lays out its direct
  children alone, shrinks below its content where it is a flex item (`min-width: 0`), so a screen
  never needs the overflow fix, and answers to its container, never the viewport.
  `src/layout.browser.test.tsx`; each, and a pop-up holding a list, at `/ui-gallery`,
  `src/ui-gallery.test.tsx`. The screens'
  hand-written gapped rows and columns move to the primitives as they are touched.
- **A page, a section and the buttons that end them are the layout parts** (D538 §1;
  [standards/ui.md](../../../docs/contributors/standards/ui.md), rules 9 and 13): `Page`
  (`src/page.tsx`), its trail, `h1`, actions, one-line job, status, then Needs you first and absent
  when not given, its content no wider than `--size-page`; `Section` (`src/section.tsx`), an `h2`
  and its actions; `ActionRow` (`src/action-row.tsx`), the way back and then the main action,
  stacked full width under 36rem of its container. Over a film, a `Pill` (`src/pill.tsx`), a note
  that takes no press or focus, an `<output>` unless silent, and an `ActionPill` a fingertip tall,
  one in a picture's centre placed by `CentreNote` (`src/centre-note.tsx`, its words wrapping
  downward inside one side room, at a phone's width and a wide one:
  `src/centre-note.browser.test.tsx`; the owner, 2026-11-28);
  and an `OfferCard` (`src/offer-card.tsx`), an offer taken by one press or by its buttons, its
  words an `<output>`, its countdown in no live region. Each at 360, 1280 and 1920px, by mouse,
  touch, Tab and the remote: `src/layout-parts.browser.test.tsx`; each at `/ui-gallery`, drawn by
  the part itself: `src/ui-gallery.test.tsx`. No page uses them yet; the revamp's batch 3 moves
  the pages, and batch 4 the player's notes.
- **A button with a look of its own is a `Button`** (`src/button.tsx`; the client audit's §4.2,
  D895): its `variant`, `plain`, `main` or `quiet`, names the look base.css gives it, so a look
  misspelt fails the type check, and the irreversible red is no variant, drawn only in the confirm
  (rule 8); it is of type `button` unless
  a form's `submit`, and, where `isByRole`, a button by role (`src/button-by-role.tsx`), the TV's rule
  for one a key moves onto on a long list's page. It takes no class. `src/button.browser.test.tsx`;
  each variant at `/ui-gallery`, `src/ui-gallery.test.tsx`.
- **A record drawn on the surface is a `Card`** (`src/card.tsx`; the client audit's §4.2, D895): the
  surface's colour, the card's corners, its words wrapping anywhere rather than running out of it,
  its padding a named step, `compact`, `normal` or `roomy`, never a length; given a `space`, its
  children are a Stack's column (`stackClassName`, `src/layout.tsx`), and it is drawn as a `div` or a
  list's `li`. It takes no class: a page's own look inside it is the page's element, or a rule from
  the page's own list down (`.jobs > li > span`). A job, a file with a problem, a library's folder
  and a title's file are each one. `src/card.browser.test.tsx`; each padding at `/ui-gallery`,
  `src/ui-gallery.test.tsx`.
- **A record in a list, one row, is a `RecordRow`** (`src/record-row.tsx`; the client audit's §4.2,
  D895): a list's item holding its `title`, its details and its `actions`, in that order, with no
  wrapper of its own between them, a row a step apart down and four along that wraps where narrow;
  its `look` is `card` (on the surface, as a library in Libraries) or `plain` (on the page, as a
  device in Your devices), and its `align` is `baseline` or `center`. It takes no class.
  `src/record-row.browser.test.tsx`; each look at `/ui-gallery`, `src/ui-gallery.test.tsx`.
- **A list of rows with columns is a `GridList`** (`src/grid-list.tsx`; the owner, 2026-11-05).
  This covers the cast, needs a match, accounts, invitations and roles. Its columns line up in every
  row (CSS subgrid). Each column declares its text: `wrap`, `truncate` (one line, cut) or `fit` (one
  line, the column as wide as its widest cell). Each row is one pressable target, the caller's Link
  or button, and covers exactly the cells it draws. A row of several controls uses `GridFrame` with
  `GridRow` and `GridCell` (needs a match). "a grid list" in `src/grid-list.browser.test.tsx`.
- **A list's entries take no class from their user** (R5): a look one list needs is a named variant
  of the component, which any list may use (`ListEntry`'s `isInsetAsChoices`, the steppers'
  `isInAList`), or the user's own element inside it; no stylesheet reaches into another component's classes from outside it.
  `src/list-box.test.tsx`, `src/player-menus.browser.test.tsx`, `src/popover.browser.test.tsx`.
  `IconButton` takes none: its looks are `isOverVideo`, `isOnCard` and `mark` (`"running"`, `"applied"`).
  `ModalDialog` takes none either: its looks are `isWide` and `mark` (`"warning"`), a look one dialog
  needs inside it on its own element (the folder browser's paths); "a modal dialog's looks, named
  options rather than a class" in `src/modal-dialog.browser.test.tsx`.
- **A number is set in a stepper** (the owner, 2026-11-22: "a field to enter a number, with an up
  and down arrow to step up/down"; D538 §9, its next form): `Stepper` (`src/stepper.tsx`), its
  label leading one joined control, − then a text field and its unit then +, each sign an
  `IconButton`, given a min, a max, a step and a unit; a group (a `fieldset`) named by its label.
  A remote moves through its field as through every one-line field, Up and Down leaving the row
  and never stepping it, Left and Right moving the caret and, past its ends, to − and +, which OK
  presses; in a pop-up the control moves along by Left and Right before they close it
  (`rowAttribute`, `popover.tsx`), 🔊's file timing and 💬's subtitle timing among them. At a bound the sign that
  can go no further is `aria-disabled`, a press doing nothing, and stays in the focus order
  (`IconButton`'s `isUnavailable`), so a television never loses its focus. What is typed applies
  on Enter or on leaving the field, held at its bounds; what is no number is refused, a whole one,
  or where it shows its value in a unit of its own (`shownIn`) one with a fraction, as the
  subtitles' timing is kept in ms and shown and typed in seconds to a tenth; below zero it shows
  the minus sign, and above zero a + where asked (`isPlusShown`). Its caption is an `output` describing the group, said at each
  change and shown under the control while the value is not 0. It is drawn as the design
  system's mock-up (components/Stepper; the owner, 2026-11-23): − and + the same square, the
  field and its unit between dividers abutting both, the field as wide as its widest value, and
  the frame as wide as its parts, never stretched by its caption, which runs under the whole row.
  Every whole number is one, Settings' too however far apart its bounds, never the browser's number
  field (the owner, 2026-11-23: "The OS stepper component is inconsistent, so we can't use it";
  VQ382): the gallery's Form parts draw a wide one as Settings does. `src/stepper.test.tsx`,
  "steps a whole number, narrow or wide" in `src/settings.test.tsx`,
  `src/stepper.browser.test.tsx` (its look in "draws − and + the same square"), "reaches 🔊's file timing by a remote" and "reaches the Subtitles
  menu's timing's Later by a remote's Right" in `src/player-menus.browser.test.tsx`, and the gallery's "shows a stepper among the buttons" and "shows a number with wide bounds as a stepper alone" in
  `src/ui-gallery.test.tsx`.
- **A form is made of the parts, never of what they replace** (D538, interface rules 1 and 14): no
  native `<select>`, no `type="number"`, no `placeholder=` but a search box's, no `<p role="alert">`
  and no submit `disabled` by what its form holds. The sites there were when the rule came are
  listed by file in `src/form-rules.test.ts`, each to be moved onto its part and taken off the list;
  a new one fails.
- **A setting that applies at once is a switch** (D538, interface rule 7): `Switch`
  (`src/switch.tsx`), one `<button role="switch">` whose `aria-checked` is its state, its label
  leading and its track at its end, the knob changing side as well as colour; a click, a tap, Space,
  Enter and a remote's OK toggle it, one focus stop. A setting and no choice, it keeps a pop-up
  holding it open (`keepsOpenAttribute`). 🔊's Dialogue boost
  (`OwnChoiceBox`, `src/sound.tsx`; D774 §8) and the castee's (`src/cast-remote-choices.tsx`) are
  switches. `src/switch.test.tsx`, `src/choices.browser.test.tsx`, `src/play-castee-choices.test.tsx`.
- **A yes or no a form confirms is a checkbox, and one choice of a few is radio rows** (D538,
  interface rules 7 and 14): `Checkbox` and `RadioRows` (`src/checkbox.tsx`), native inputs
  redrawn, a 20-pixel box with a 2-pixel edge in `--color-control-edge`, each row its label and a
  fingertip tall, so a press anywhere on it chooses; a hint is the input's `aria-describedby`.
  Radio rows are a fieldset its legend names, Tab entering at the choice. Nothing applies until
  the form's Save; a setting applied at once is a Switch. `src/choices.browser.test.tsx`.
- **The player is drawn from one set of widgets** (D369 §1): a button that is an icon alone is an
  `IconButton` (`src/icon-button.tsx`), one size, 2.75rem; a film's timeline
  is a `Timeline` (`src/timeline.tsx`), in milliseconds, touched anywhere, drawn over a playback
  target by `TargetTimeline` (`src/target-timeline.tsx`) in the bar and the overlay, over the
  video and the castee alike; and the controls over a film or for one elsewhere are one bar, `PlayerControls`
  (`src/player-controls.tsx`), the TV overlay, a computer's and a phone's controls, over the
  video and the castee alike. `src/icon-button.test.tsx`, `src/timeline.test.tsx`,
  `src/player-controls.test.tsx`, `src/play-castee-controls.test.tsx`.
- **The controls command a playback target** (D555 §8, §10): a `PlaybackTarget`
  (`src/playback-target.ts`), the video here (`useVideoTarget`, `src/video-target.ts`) or the castee through the session
  (`useCasteeTarget`, `src/castee-target.ts`), its place, play or pause, seeks, sound and the
  choices its menus make, which one entry point draws, `TargetMenus` (`src/target-menus.tsx`), on
  the Play page's bar and overlay, over the video and the castee alike, a choice the target has no use for not
  drawn (a castee's 🔊 has no film volume where it says no film channel, D820 §1); and one Up next, `TargetUpNext` (`src/up-next.tsx`), which over the
  video here counts down and Back puts away, and over a castee counts nothing and its ✕ puts away
  (`src/castee-up-next.tsx`). A castee's key frames are asked for at its `reportedAtMs`, where it last
  said it stands, never where a seek chosen on the Play page aims. `src/castee-target.test.tsx`,
  `src/play-castee-frame.test.tsx`, `src/target-menus.test.tsx`, `src/target-up-next.test.tsx`.
- **A failure about what was typed marks the fields it is about** (plans 11-22 batch, item 6):
  `aria-invalid="true"` and described by the line that says why, from one hook, `useFormFields`
  (`src/form-fields.ts`), fed the fields a refusal names by `failedFields` (`src/problem.ts`: its
  problems' locations, and the fields a form's `codeFields` give a code such as `authRequired`). A
  field's mark goes when it is edited or the form is sent again; a failure of the network or a
  server busy marks nothing. What is missing is said at its own field, by the same hook's `check`,
  which moves focus to the first: a form's submit (`SubmitButton`, `src/submit-button.tsx`) is
  never disabled, and while it works it says so with `aria-busy` and takes no second press (D538,
  interface rule 14). `src/sign-in.test.tsx`, `src/register.test.tsx`,
  `src/device-activation.test.tsx`, `src/together-join.test.tsx`, `src/people-dialogs.test.tsx`,
  `src/library-pages.test.tsx`, `src/account.test.tsx`.
- **A Watch Together viewer's start asks ahead of its playing group by what this device's starts
  needed** (D631). Every start, a person's alone and a viewer's alike, is timed from its ask for the
  playback (`noteDecisionTimes`, the one timing its start report reads) to the video's first `canplay`
  or `playing` at its start, not while it seeks there; a start that never gets there keeps nothing.
  The browser's storage (`src/start-needed.ts`, `orpheum.start.neededMs`) keeps the last two, and the
  larger is the measure; a value that is no start's reads as none, and a storage the browser refuses
  keeps nothing and fails no start. A viewer's start asks the measure and 500 ms ahead, between 1 s
  and 8 s, and 2 s where nothing is kept (`startLeadOf`, `src/together-start.ts`); a catch-up seek's
  lead is its link's and no start's. `src/start-needed.test.ts`, `src/together-start.test.ts`,
  `src/play-group-start.test.tsx`, `src/together-playback.test.tsx`.
- **A person's start asks its window by what caused it, by the sdk's one rule** (D633, D628 §5):
  the page's every ask states its cause (`StartCause`) and, where it knows it, its place, and the
  sdk's `windowAskedFor` gives the window (the sdk's README). A start at the page's own place sends
  it as its point (`startPositionMs`), and plays from the chunk start answered where it lies in the
  window, else from its place (`startPlaceOf`). A cast received asks from its sender's place as a
  place picked (`castOver`, `firstAskOf`). `src/play.test.tsx`, `src/play-start-timing.test.ts`,
  `src/cast-remote-play-here.test.tsx`.
- **What the device keeps is reached through the services** (`Services.storage`, D895): the
  assembly (`src/client-start.ts`) makes the one storage and hands it to the services, and hooks and
  components take it from `useServices()`, so a native client can supply its own. An import of
  `browserStorage` anywhere else fails, but in the files listed beside the test as not yet moved,
  each with why; a file listed that no longer imports it fails too.
  `src/storage-through-services.test.ts`.

## Read before changing

[D51](../../../docs/contributors/decisions/working-notes.md), [D138](../../../docs/contributors/decisions/working-notes.md),
[D188](../../../docs/contributors/decisions/working-notes.md), [D189](../../../docs/contributors/decisions/working-notes.md),
[D193](../../../docs/contributors/decisions/working-notes.md) §6, [D222](../../../docs/contributors/decisions/working-notes.md),
[D246](../../../docs/contributors/decisions/working-notes.md), [D336](../../../docs/contributors/decisions/working-notes.md);
[web-client.md](../../../docs/contributors/design/plans/web-client.md);
[standards/typescript.md](../../../docs/contributors/standards/typescript.md);
for state that outlives a render (a module's variable, a storage key, a cache, a context),
[standards/page-state.md](../../../docs/contributors/standards/page-state.md);
for anything a person sees, [standards/ui.md](../../../docs/contributors/standards/ui.md) and the
[interface principles](../../../docs/contributors/principles/README.md#interface) (D538).

## Where to change

- The frame every screen renders in: `src/app-shell.tsx`; which screen an address names:
  `src/router.ts` and `src/app.tsx`.
- The screens: `browse.tsx` (films and series), `title.tsx`, `series.tsx`, `library-browse.tsx`
  (the Libraries page, D349, with `alphabet-rail.tsx`; a list's Sort and filter is
  `listing-tools.tsx`, D417), `identify.tsx` (needs a match), `libraries.tsx` (the admin's list of libraries and "Rescan everything", D361 §1, D357), `library-manage.tsx` (one library's page: its folders, scans, its "Rescan", retiring a folder and deleting the library, each confirmed by `confirm-button.tsx`, D361 §2), `create-library.tsx` (the page creating one; its form's fields and defaults are `library-draft.ts`'s), `welcome.tsx` (the first admin's first-time pages after being made, at /welcome and /welcome/discovery: libraries, then what a discovery gives, ending in a link home and one to Remote access, D528 §1; posters have no page, Orpheum ships its own TMDB key, D527 §1.3, §3), `library-offer.tsx` and `library-offer-kinds.ts` (the first of them offers a library for each folder of a media folder, its kind guessed from the folder's name), `library-folders.tsx` (Browse, a library's folders, D539 §3, drawn by `library-folders-view.tsx` from the file picker's row and path field in `file-picker-parts.tsx`, its search walking the library's folders in `library-folders-search.ts`, file-picker.md §12), `file-picker-state.ts` (the file picker's place and every move, a pure reducer, D881, file-picker.md §3) with `file-picker-rows.ts` (its rows and its choice, read from its state, D884 §5), `file-picker-path.ts` (a place written one way, `placeText`, and a typed path read, file-picker.md §3.3, §8) and `file-picker-hosts.ts` (the media machines as its hosts, file-picker.md §4), drawn by `file-picker.tsx` (the dialog) from `file-picker-hooks.ts` (its state, moves and Back, `useFilePicker`), `file-picker-model.ts` (its listing, its path field's draft and its suggestions) and `file-picker-focus.ts` (where focus goes after each move, its list's keys and the path field's leaving), with its words in `file-picker-words.ts`, its look in `file-picker.css`, its button in `file-picker-opener.tsx` and its code split in `file-picker-code.tsx`, `natural-order.ts` (names in the order people count, numbers by value), `match-correction.tsx` (an admin's "Identified incorrectly" on a film's, an episode's or a series' page, and its dialog of Enter manually and Report this, D301 §2, D306 §3), `rescan-action.tsx` (an admin's Rescan in a video page's "…", D535 §3, §5), `more-actions.tsx` (a page's "…" of rarely used actions), `files.tsx` (what
  the scanner saw), `settings.tsx` (keys, passwords and server settings), `jobs.tsx` (the job view), `system.tsx` (This machine, D837 K64: the server's facts, its database and when it started, and each machine's faults, software, sandbox, hardware encoding, disks and recent prepares, D225; what works is folded or left out, D831), `system-findings.tsx` (doctor's findings: a check not ok open and first, those that passed in one closed fold, `/diagnostics/checks?check=` opening and focusing one), `network.tsx` (the Network page, D528 §1, D834 §5: `network-warnings.tsx`'s warnings first, each a sentence with its action and its raw text folded, none inside Connection details, K42; the address at home with Change; the discovery; the upload speed, the router port and administering from away, asked first when an admin away turns it off, D860 §4; and, last, Connection details: the standing's facts, the certificate's expiry, the house's network and reaching it from outside), `node-confinement.tsx` (a machine's FFmpeg sandbox, on This machine), `about.tsx`,
  `sign-in.tsx`, `play.tsx` (the player, with `play-opened.ts`, how it opens its playback,
  `player-tracks.tsx`, the track and sound choices every piece over or under the film reads,
  `player-commands.ts`, its answers to a remote, and
  `up-next.tsx`, what plays next; its controls are `player-controls.tsx`, the buttons, in
  `player-overlay.tsx` over the film in full screen and `page-controls.tsx` under it otherwise, with
  `player-menus.tsx` (the overlay's 🔊, 💬 Audio & subtitles and ⚙ menus),
  `convenience-area.tsx` (the offers and when the film ends), `play-up.tsx` (Up and the trail),
  `timeline.tsx`, `icon-button.tsx` and `player-icons.tsx`; every other icon is in `icons.tsx`), `autoplay-setting.tsx` (the person's autoplay, on their account), `upward.ts` (where each page sits, D367), `up-trail.tsx` (the trail and Up), `episode-reached.ts` (the episode a series' page returns to), `route-chooser.tsx` (a drop-down of routes, or of choices a page keeps), `drop-down-place.ts` (where a drop-down's list opens), `phone-width.ts` (a phone's width, the stylesheets' breakpoint), `drop-down.tsx` (the one drop-down: a chooser's and the menu's, a pop-up holding a list), `popover.tsx` (a pop-up at its button, as wide as what it holds, with no Close, D408 §2), `stepper.tsx` (the one way to set a number: a field between − and +, D538 §9), `switch.tsx` (a setting applied at once), `checkbox.tsx` (a form's checkbox and radio rows), `ui-gallery-forms.tsx` (the gallery's form parts), `test-parts.ts` (what the form parts' browser tests share), `list-box.tsx` (a pop-up's list and its options, a place of context either side of the one focused, D408 §3), `copy-button.tsx` (the one Copy: its button, and its note saying the text was copied or the copy refused), `layout.tsx` (the layout primitives, `Stack` and `Cluster`, their gaps from the space scale), `page.tsx`, `section.tsx` and `action-row.tsx` (the layout parts: a page, its sections, the buttons that end them, D538 §1), `pill.tsx` and `offer-card.tsx` (a note and an offer over a film), `button.tsx` (a button with a named look), `card.tsx` (a record on the surface), `record-row.tsx` (a record in a list, one row), `grid-list.tsx` (a list whose rows share lined-up columns, each one pressable), `modal-layer.ts` (what a dialog and a pop-up share: the browser's modal, its closes, focus given back), `sort-choices.ts` (each sort either way, D366 §2), `watched-mark.tsx` (the watched check, and marking by hand with its Undo, D370), `watching.ts` (the film a tab watches: its page's warm-up
  and letting go of the last film's playbacks, D258), `sound.tsx` (the person's own sound choices: the boost's switch and the dynamic range),
  `audio-tracks.ts` (the audio track menu, D230), `ladder-sound.ts` (each ladder sound's level, the boost's centre, and a track chosen in a file played as it is; which ladder sound plays is the player's), `watch-together.tsx` (the host's Watch Together
  controls, in the session sheet's Watching with: links with notes, members, ending it), `play-join.tsx` (a guest's way in by their link, around
  their Play page), `play-group.tsx` and `play-group-film.tsx` (the Play page of the group's film, a guest's), `together-what-plays.tsx` (asking a guest's session what it plays),
  `together-leave.tsx` (a guest's Leave), `together-host.tsx` (the host's player in their session), `together-news.tsx` and
  `together-events.ts` (who is here and the named events), `use-together.ts` (the session's
  connection), `together-voice.tsx` (voice's controls, and each person's Voice loudness), `volume-range.tsx` (every volume slider, which a touch anywhere moves), `kept-level.ts` (a level kept on the device: the film's volume, the voices' balance), `voices-balance.ts` and `voices-balance-slider.tsx` (the Voices ↔ Film balance and its level slider, D768), `together-storage.ts` (the memberships this tab keeps, its casts' too),
  `subtitles.tsx` (the subtitle menu and offset) and `subtitle-search.tsx` (finding and fetching a
  subtitle a file lacks, from OpenSubtitles, D224), `this-device.tsx` (the This device page: its
  name, poster size, controller and subtitle style), `magnification.ts` (the device's poster size,
  the owner, 2026-12-12),
  `users.tsx` (the Users page, D399: three buttons, three sections), `people-dialogs.tsx` (the
  dialogs that make an account or an invitation), `invitations-section.tsx` (the invitations and
  their dialog), `roles-section.tsx` (the roles' rows),
  `role-dialog.tsx` (the one dialog that makes a role and shows one, each change saved at once, D403), `system-reachability.tsx` (Network's reachability check, in its Connection details) and `system-work.tsx`
  (the queue's health on This machine and in Activity, only the kinds with work waiting or failed), and `busy-group.tsx` (controls
  held while a request is answered).
- A remote's, a keyboard's and a controller's input (controller-input-2026-10-25.md §6.1):
  `input-buttons.ts` (which button and command a press is), `input-commands.ts` (keys and pads to
  commands, and what a command no one answers does), `input-layer.tsx` (the layer around every
  screen: Back's target, focus kept on history entries, `useCommands` for a component),
  `input-pads.ts` (a controller's layout and stick), `input-pad-poll.ts` (the pads polled once for
  every listener, 15 times a second, and the polls' cost), `controller-choice.ts` (the OK chosen on This device), `focus-engine.ts` (where an
  arrow moves focus, within containers), `focus-own-arrows.ts` (which arrows a text field, a range
  or a marked element keeps for itself), `focus-navigation.ts` (moving,
  starting), `focus-press.ts` (pressing), `scroll-into-view.ts` (scrolling what focus moved to into view) and `focus-memory.ts` (what a history entry remembers for Back) and `focus-run.ts` (the straight run
  of arrows whose place across an arrow keeps, D775 §2).
- The sound timing test: `sound-timing.tsx`, This device's page (D555 §12); `tone-wav.ts`, a
  tone as a WAV, for a test's sound.
- The look of plain elements everywhere: `src/base.css`; the skin's tokens: `src/tokens.ts`,
  which writes `src/tokens.css` (D251).
- Every user-visible string: `src/locales/en.ts` and its parts (`en-together.ts`,
  `en-navigation.ts`), and an area's own words, which its `<area>-words.ts` adds as its screens
  load (`play-words.ts`, `cast-words.ts`, `devices-words.ts`, `settings-words.ts`), through react-i18next (D51).
- Colours, sizes, focus effects: `src/tokens.ts` (then `npm --prefix web run tokens --workspace
  @orpheum/web`), never a component's CSS nor tokens.css by hand.
- The mount point: `src/main.tsx`, which loads the loader (`src/loader-main.tsx`) or the client
  (`src/client-main.tsx`) by what the page says it is, and `index.html`.
