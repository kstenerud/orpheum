> **ABOUTME:** Why the Network page scrolls sideways at a phone's width (400 px), measured in a
> headless browser with the app's own stylesheets, and the one-line fix with the test that holds
> it. Research inventory row R22.

# The Network Page Scrolls Sideways at 400 px

- **Status:** PROPOSED — 2026-12-07. Cause measured on a local copy of the page's markup and
  styles; **not re-walked on staging**. Nothing is built.
- **Inventory:** [research-inventory-2026-12-07.md](research-inventory-2026-12-07.md) R22, from
  the lead's walk of 2026-12-04 (the document was 488 px wide at 400 px).

## 1. Recommendation

The page is widened by **unbreakable fingerprints in plain paragraphs**: a `SHA256:` followed by 43
base64 characters has no point a browser may break at, and no rule lets it break anywhere, so it
runs about 90 px past its paragraph and the document scrolls. Give the page's text permission to
break inside a long word, `overflow-wrap: anywhere`, on the System pages' paragraphs (`.system p`)
or, better, once on `body` so every page gets it; and add a browser test at 400 px that the
document is no wider than the screen. **XS** for the rule, **S** with the test.

## 2. The question

At 400 px the document is 488 px wide and the page scrolls sideways; the walk found nothing inside
`main` wider than the screen, so the cause was unknown.

## 3. Today's code

- `web/apps/web/src/network.tsx:18` renders `div.system` holding `SystemDiscovery`
  (`system-discovery.tsx`) and `OwnRelaySection` (`own-relay.tsx`).
- The long tokens, each in a plain `<p>`:
  - **Trusted keys:** `system-discovery.tsx:624-653`, the root keys line, `"<role> SHA256:<43
    base64>"` joined by ", " (text at `locales/en-system.ts:261`).
  - **Identity:** `system-discovery.tsx:656-667`, the client origin and the safe32 fingerprint
    (grouped with spaces, so it can break between groups); the discovery identity is `od1-` and 52
    lowercase base32 characters (`discovery/trust/root.go:328-334`), one word.
  - **Own relay:** `own-relay.tsx:112`, the relay's fingerprint `SHA256:…` (text at
    `en-system.ts:386-387`).
- `web/apps/web/src/base.css:35` sets `overflow-wrap: anywhere` on `h1`–`h3` only. No rule
  covers paragraphs, so a word longer than the line overflows it.
- The page gutter is `--space-page: var(--space-4)` (`tokens.css:121`); the app shell's banner
  wraps (`app-shell.css:22-33`) and is not the cause.

## 4. Measurement

A local page with the app's `tokens.css`, `base.css` and `system.css` and the three paragraphs'
markup, rendered by Playwright's headless Chromium at `--window-size=400,800`, measured
`scrollWidth`:

| Element | `scrollWidth` (px) |
| --- | --- |
| The document | 504 |
| The trusted keys paragraph | 488 |
| The identity paragraph | 407 |
| The own relay's fingerprint paragraph | 488 |

The 488 px of the two fingerprint paragraphs is the walk's 488 px. The paragraph's own box stays
the column's width; only its text overflows, which is why "nothing inside `main` is wider" looked
true to the walker: a box check sees no wide element, only a content overflow. The document's 504
px here (16 px more than the walk) is the local page's missing shell; fonts on a real phone differ,
so the exact width will too.

With `overflow-wrap: anywhere` added to `body`, each paragraph measured 368 px and the document 400
px.

## 5. Options

1. **`overflow-wrap: anywhere` on `body`** (recommended). Every page's long words break before they
   overflow; ordinary prose is unchanged, because a word that fits is never broken. Covers the next
   fingerprint, path or URL on any page.
2. **On `.system p` only.** Smallest change; leaves the same fault for any other page with a long
   token (a library folder's path, a long file name on a title page).
3. **A `code.fingerprint` element** with its own wrapping and a monospaced face. Better to read and
   copy, a little more work in three components; can follow option 1.

`word-break: break-all` was not considered: it breaks ordinary words too.

## 6. The test

A browser test at a 400 px viewport, in the pattern of `app-shell.browser.test.tsx`, rendering the
Network page with a trusted root, an identity and an own relay filled in, asserting
`document.documentElement.scrollWidth <= 400`. It fails when the rule is reverted (D190). A
wider check, every admin page at 400 px, is the UI standard's to ask for, not this fix's.

## 7. Questions for the owner

1. **Where the rule goes.** `body` (recommended), or the System pages only?
2. **Fingerprints shown as code.** Should the fingerprints also get a monospaced `code` element
   (option 3), now or later?
