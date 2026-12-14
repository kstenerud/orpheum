> **ABOUTME:** The sweep of the web client's hand-set rows and columns of controls onto the layout
> parts `Stack` and `Cluster` (web/apps/web/src/layout.tsx, D695 §3), after the owner found a device
> activation's buttons too close together (2026-12-13): every candidate in `web/apps/web/src/*.css`,
> which moved and why each other one was left, and whether a check could refuse a new hand-set gap.
> Read before moving another row or column onto the parts.

# Rows and columns of controls onto the layout parts (2026-12-14)

The owner, 2026-12-13: "on the QR code sign in flow confirmation on the device, the buttons are too
close to each other. This should also be handled by the layout component automatically, without us
having to keep hand-tuning the spacing everywhere. There are probably other widget layouts that have
this problem."

Two pieces of work came of it:

1. **The fix.** A device activation's answers, the check code's pair and a scanned device's Claim,
   Cast and Cancel (`device-activation__answers`, 8 px apart, hand-set), are each a
   `<Cluster space="3">`, 12 px apart. The step is a proposal for the owner. Its test is
   `web/apps/web/src/device-activation.browser.test.tsx`.
2. **The sweep, in which nothing may move a pixel.** A row or column moved onto a part only where
   the part gives exactly what the stylesheet gave. That means its gap is one step of the space
   scale. Its other declarations are exactly what the part sets (`Cluster`: `display: flex`,
   `flex-wrap: wrap`, `align-items` by `align`, centre by default; `Stack`: a column with no
   `align-items`), or can stay on a wrapper. No media query, container query or television rule
   changes it, nothing selects through it with `>`, and no test selects its class. The parts take
   no `className`, `role` or element type, so a replaced element must be a plain `div`.
3. **The parts' new choices** (the owner, 2026-12-14). `Cluster` takes `justify` (`start` by
   default, `end`, `space-between`) and `Stack` takes `align` (`stretch` by default, `start`,
   `center`, `end`) and `element` (`div` by default, `p`, `ul`, `ol`, `li`, `header`); `Cluster`
   still takes no element. Each row the sweep had left was read again by the sweep's rule, nothing
   to move a pixel; the inventory says what each now lacks. One more moved; most of the rows the new
   choices fit are still held by a test, a `>` selector, a margin or an element of their own.
4. **D716 §1–§3** (the owner, 2026-12-14). `Cluster` takes `element` too (`div` by default, `p`,
   `li`, `header`: only what the rows below needed). The rows it then fits moved, and a test that
   selected one by its class selects it by role or name instead (D716 §2). A row of buttons stands
   12 px apart (D716 §3): six of the seven at 8 px were widened, measured in
   `web/apps/web/src/button-rows.browser.test.tsx` and, for the guest's top bar,
   `together-viewer-bar.browser.test.tsx`. The inventory's outcomes below say which.

## How the candidates were found

Every rule in `web/apps/web/src/*.css` declaring `display: flex` (or `inline-flex`) and a `gap`
(131 rules, comments stripped), read by hand for the rows and columns whose children are controls:
buttons, links drawn as buttons, inputs, selects and pills. A rule's class was then searched for
across every `.css`, `.tsx` and test file. No rule spaces controls by margins between siblings
(`+` selectors: none between controls).

Gaps are written as the space scale's step: `3` is `var(--space-3)`, `2 / 4` is a row gap of
step 2 and a column gap of step 4.

## The inventory

| File | Class | Gap | Outcome |
| --- | --- | --- | --- |
| device-activation.css | `.device-activation__answers` | 2 | **Fixed** (the first commit, not the sweep): a `Cluster` at step 3, the owner's to confirm |
| watch-together.css | `.together-plays__buttons` (together-plays.tsx, together-dialog.tsx) | 3 | **Moved**: wrap, centre and step 3 are `Cluster`'s own; a plain `div`; no other selector, test, query or television rule names it |
| action-row.css | `.action-row__buttons` | 3 | Left: `justify="end"` now fits, but `> *` rules in its container query and modal-dialog.css select through it, and the query makes it a column |
| app-shell.css | `.app-shell__nav` | 2 | Left: does not wrap; a flex item (`flex: 1 1 100%`) carrying a custom property |
| app-shell.css | `.app-shell__places` | 5 | Left: does not wrap; a flex item (`flex: 1 1 auto`) |
| app-shell.css | `.app-shell__watching` | 1 | Left: does not wrap; scrolls across (`overflow-x: auto`) |
| app-shell.css | `.app-shell__end` | 0 | Left: a gap of 0 is no step of the scale |
| app-shell.css | `.app-shell__note` | 2 / 3 | Left: two gaps; padding, border and margin on the element; holds text |
| banner.css | `.banner__actions` | 3 | Left, **widened** to 12 px (D716 §3): a `span`; `.banner__actions > a` in banner.css and overlay-parts.browser.test.tsx |
| browse.css | `.browse__bar` | 3 / 4 | Left: two gaps; `justify-content: space-between`; margin |
| cast.css | `.cast-remote__buttons` | 3 | Left, **widened** to 12 px (D716 §3): exactly `Cluster justify="end"`, but the element carries `data-focus-container`, `aria-disabled` and a click handler, which the part does not take, and play-castee-start.test.tsx and play-castee-controls.test.tsx read its `aria-disabled` |
| continue-watching.css | `.continue-watching__hidden` | 2 | Left: a line of text with its button; margin and colour on the element |
| file-browser.css | `.file-browser__bar` | 3 | Left: does not wrap; `min-block-size` |
| file-browser.css | `.file-browser__crumbs ol` | 1 | Left: an `ol` whose list styles the rule resets, and it holds a `ref` (`useIsFolded` measures it), which the part does not take |
| file-browser.css | `.file-browser__details` | 2 | Left: does not wrap; `flex: none` |
| file-browser.css | `.file-browser--with-side .file-browser__side` | 2 | Left: set only under a modifier; `flex: none` and a width |
| film-volume-slider.css | `.film-volume` | 3 | Left: does not wrap |
| form-row.css | `.form-row` | 2 / 4 | Left: two gaps |
| libraries.css | `.libraries__actions` | 3 | **Moved** (D716 §2) and **widened** (§3): a `Cluster element="p" space="3"` |
| loader-households.css | `.loader-households li` | 2 | **Moved** (D716 §2): a `Cluster element="li" justify="space-between"`, in loader-at-loader-origin.tsx and loader-activate.tsx; the tests select it through the list's class, which stays |
| listing-tools.css | `.list-criteria` | 3 | Left: a pop-up's panel with its own width and padding |
| more-actions.css | `.page-actions` | 2 / 3 | Left: two gaps; margin |
| more-actions.css | `.more-actions__offers` | 3 | Left: `Stack align="start"` now fits, but the element carries a margin |
| offer-card.css | `.offer-card__buttons` | 3 | Left, **widened** to 12 px (D716 §3): no `align-items` (stretch), where `Cluster` centres; over the film |
| page-controls.css | `.page-controls__offers` | 3 | Left: the player's page controls; descendant rules in page-controls.css and page-controls.test.tsx select it |
| page.css | `.page__heading-row` | 2 / 4 | Left: two gaps; `justify-content: space-between`; a heading with the actions |
| page.css | `.page__actions` | 3 | Left: a container query sets its `flex-basis`; layout-parts.browser.test.tsx selects it |
| play.css | `.play__link-debug` | 2 | Left: link-debug-tools.test.tsx selects the class, and its check of absence would pass vacuously without it |
| remote-pad.css | `.remote-pad__menus` | 2 | Left, **not widened**: `justify="end"` fits, but computed padding and custom properties; play-castee.css selects it with `>`; four tests select it. At 12 px a Watch Together session's six buttons no longer fit one line on a phone 390 wide (play-layout.browser.test.tsx, "has room in the pad's menus' row …"), which the owner's to settle |
| section.css | `.section__header` | 1 / 4 | Left: two gaps; `justify-content: space-between`; margin |
| section.css | `.section__actions` | 3 | Left: `.section__actions > a`; a container query; layout-parts.browser.test.tsx selects it |
| series.css | `.series__season-head` | 3 | Left: `Cluster align="baseline" justify="space-between"` fits, but `.series__season-head > .watched-marking` in series.css selects through it (title-head.browser.test.tsx selects it too) |
| settings.css | `.settings__field` | 2 | **Moved** (D716 §2): a `Cluster align="end"`; settings.browser.test.tsx finds What it is for by its role and name, and the row as its parent |
| status-note.css | `.status-line` | 2 / 3 | Left: two gaps; margin; a container |
| subtitles.css | `.subtitles` | 2 / 4 | Left: two gaps |
| system-problem-reports.css | `.system-problem-reports__sound-offset`, `__download`, `__downloaded` | 2 | Left: `Stack align="start"` fits, but the rule's margin, shared with the two downloads; system-problem-reports.test.tsx counts the `__sound-offset` rows, one a suggesting report, which no role or name says |
| system-problem-reports.css | `.system-problem-reports__forms` | 3 | Left: no `align-items` (stretch) |
| system.css | `.system__heading-row` | 2 / 4 | Left: two gaps |
| together-on-the-remote.css | `.together-on-the-remote` | 2 | **Moved** (with the new choices): a `Stack align="start"`; a plain `div`; no other selector, test, query or television rule names it |
| together-on-the-remote.css | `.together-on-the-remote__buttons` | 3 | Left, **widened** to 12 px (D716 §3): does not wrap |
| together-viewer.css | `.together-viewer__bar` | 3 | **Moved** (D716 §2): a `Cluster element="header" space="3"`; its tests select the `header` |
| together-viewer.css | `.together-viewer__bar-actions` | 3 | Left, **widened** to 12 px (D716 §3): `margin-inline-start: auto` as the bar's flex item; together-viewer-bar.browser.test.tsx selects `… button:first-child` |
| ui-gallery.css | `.ui-gallery__buttons` | 3 | **Moved** (D716 §2): two `Cluster element="p" space="3"` |
| ui-gallery.css | `.ui-gallery__icons` | 3 | Left: app-shell.browser.test.tsx selects `.ui-gallery__icons svg` |
| users.css | `.people__actions` | 3 | Left: no `align-items` (stretch); margin |
| watch-together.css | `.watch-together__actions` | 3 | Left: no `align-items` (stretch); margin |
| watch-together.css | `.watch-together__people-head` | 3 | **Moved** (D716 §2): a `Cluster justify="space-between"`; together-over-the-film.test.tsx finds the People heading by its text |
| watch-together.css | `.watch-together li` | 2 / 4 | Left: an `li`; two gaps; `justify-content: space-between`; padding and background |
| your-devices.css | `.your-devices__device` | 1 / 4 | Left: two gaps; a device's line of text with its buttons |

**Moved: 1 class, 2 elements (with the fix, 2 classes and 4 elements); with the new choices, 1 class
and 1 element more; with D716 §2, 6 classes and 9 elements more. Left: 40.** Of the rows held by an
element or a test, `.file-browser__crumbs ol` (a `ref`), `.cast-remote__buttons` (its attributes),
`.remote-pad__menus`, `.series__season-head` (a `>` selector) and
`.system-problem-reports__sound-offset` (a margin, and a test counting the rows) stay.

The sweep left these out, by the brief:

- **The parts of one control:** `.switch`, `.checkbox__row`, `.pill`, `.route-chooser`,
  `.route-chooser__button`, `.list-criteria__button`, `.play__up`, `.stepper__middle`,
  `.app-shell__main label`, `.how-it-plays__fact`. These lay out an icon and its words inside a
  control, not a row of controls.
- **The player:** its overlay, its bars and controls (`player-controls*`, `player-overlay*`,
  `.convenience-area`, `.corner-notes`, `volume-row*`, `offer-card*` apart from its buttons above).
- **Grids and lists:** `.list-box`, `.list-box__submenu`, `.up-trail__crumbs`, `.poster-row`,
  `.credited-person__titles`. The grid columns of fields (`.field`, `.password-field`,
  `.credentials-form__form`, `.watch-together__controls`, `.ui-gallery__forms`) are `display: grid`,
  not flex. A grid's stretch is not a flex column's in every case, so none was measured as one.
- **Text and pages:** banners, notes, headings, `.problem-report` (a form of text and a field),
  `.credentials-form`, `.together-viewer__continue`, `.poster--blank`, and the rest of the 131.

**Unsure, and so left:** `.offer-card__buttons`, `.people__actions`, `.watch-together__actions` and
`.system-problem-reports__forms` hold buttons of one height and would most likely look the same as
a `Cluster`. A button whose label wraps would then centre where it now stretches, so they were left.

**Widened (D716 §3):** `.banner__actions`, `.cast-remote__buttons`, `.offer-card__buttons`,
`.libraries__actions`, `.together-on-the-remote__buttons` and `.together-viewer__bar-actions` stand
12 px apart. `.remote-pad__menus` stays at 8 px: at 12, a Watch Together session's six buttons no longer fit
the row on a phone 390 wide, and play-layout.browser.test.tsx holds them to one line. Its padding or the six-in-a-line promise is the owner's to change.

## A check that refuses a new hand-set gap between controls

This is a proposal only. Gates are the owner's, and nothing is built.

**A stylesheet cannot tell which children a rule lays out.** A check over the CSS alone cannot tell
a row of buttons from an icon and its words (`.pill`, `.switch`) or the player's bars, and those are
most of the 131 rules with flex and a gap. Refusing every new `display: flex` with a `gap` would
alarm falsely on most rules that are right to stay.

**A narrow check would have few false alarms.** It would refuse a new rule whose declarations are
only `Cluster`'s or `Stack`'s signature: `display: flex`, a single `gap: var(--space-N)`, and
either `flex-wrap: wrap` with at most `align-items`, or `flex-direction: column` with nothing more.
Such a rule is by construction what a part draws, so its own existence is the alarm. Of today's
rules, it would have caught the two fixed here (`.device-activation__answers`,
`.together-plays__buttons`) and flagged `.banner__actions`, `.libraries__actions`,
`.page__actions`, `.section__actions`, `.play__link-debug`, `.settings__field` and
`.page-controls__offers`. Each of these is held by an element type, a child selector, a query or a
test, so they would start in a baseline that only shrinks, the way the other ratchets do. A rule
that adds anything else (a justify, a second gap, a margin) passes. That is the check's gap: a row
of buttons with a margin added slips through.

**A second, wider half would sit on the components.** It would refuse a `className` naming a row of
controls (`__buttons`, `__actions`, `__answers`) on a plain `div` whose CSS rule sets
`display: flex`. This needs the CSS and TSX read together, so it costs more to write, and its names
are a convention, not a guarantee.

Before either half is built, the parts could take what most of the left rows lack: `justify` on
`Cluster` (`flex-end`, `space-between`: 10 rows), `align` on `Stack` (`flex-start`: 3), and the
element's type (`p`, `ul`, `li`, `header`). Extending the parts is the owner's call (D695 §3). The
owner took the first two, and the element on `Stack` alone (2026-12-14; the third numbered piece
above). Read again, one row moved: the rest the new choices fit are held by what the proposal did
not count, a test selecting the class, a `>` selector, a margin, or an element on a row.
