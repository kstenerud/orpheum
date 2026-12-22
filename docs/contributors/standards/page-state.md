> **ABOUTME:** Where the web client keeps state that outlives a render: the six lifetimes, the one
> mechanism each lives in, and the one registry of the keys it keeps in the browser's storage. Read
> it before adding a module-level variable, a storage key, a cache or a context. Each rule names its
> enforcement.

# Page State Standard

- **Status:** accepted by the owner, 2026-12-07 ("Agreed", to the recommendation of
  [page-state-lifetimes](../design/research/page-state-lifetimes-2026-12-07.md) §4), ordered by
  [D636](../decisions/working-notes.md#d636--the-architecture-audits-design-items-what-is-mended-and-in-what-order)
  §7: applied to code as it is touched, not as a sweep.
- **Applies to:** `web/apps/*/src` and `web/packages/*/src`.

State kept past a render had no rule, so each piece chose its own lifetime by where it happened to
be written: a tab cache holding an account's titles outlived a sign-out, and a device's learnt
measure was deleted at every load. The research above found both, and the rule below is what would
have prevented them.

## 1. Six lifetimes, one mechanism each

**Every piece of state that outlives a render names one of six lifetimes, and lives in that
lifetime's one mechanism.** Nothing else.

| Lifetime | Ends when | Mechanism |
| --- | --- | --- |
| Render | the component unmounts | `useState`, `useRef` |
| Page visit | the screen is left (a kept page's visit lasts while it is kept) | the screen's context, or its effect's closure |
| Tab | the tab closes | one tab store: `tabStorage()` for what a reload keeps; for what it need not, a module's store, reset by `resetOnEachTestMount` |
| Session | sign-out, another account, or the token changing | `useResource`'s answers, `rememberedInTheSession`, or a store given to `forgottenWithTheSession` (`session-forgetting.ts`) |
| Device | never, or by its own expiry | `browserStorage()`, every key in the registry |
| Server | the core says otherwise | not kept: asked again ([D478](../decisions/working-notes.md#d478--a-client-keeps-each-reads-latest-answer-for-the-tab-by-key-and-asks-for-nothing-it-already-holds) says what the tab holds meanwhile) |

The tab's module store is to become `createStore`, which tests reset by construction (the research's
§5 item 6); until it exists a module's store gives its reset to `resetOnEachTestMount`
(`screen-load.tsx`).

**Enforced by:** **review-only**. A lint on module-level state is to follow once the breaches it
would find are fixed (the owner, 2026-12-07).

## 2. Choosing a lifetime

**The shortest the person would not notice losing.** Would they notice a reload losing it? Then
tab, not module. Another account seeing it? Then session, not tab. Another visit on another day?
Then device.

**Enforced by:** **review-only**.

## 3. Module-level variables

**A module-level variable holds code, a constant, or a `WeakMap` keyed by an element.** Any other
is a tab store, or a session store given to the session's forgetter. A `WeakMap` keyed by an element
lives as the element does, which is right.

**Enforced by:** **review-only**, until the lint of §1.

## 4. The session is forgotten in one place

**What the tab holds of an account is forgotten by `forgetTheSession` (`session-forgetting.ts`),
which the app runs as the session's token changes, and by nothing else.** A memory of a kind of
page is made by `rememberedInTheSession` (`remembered.ts`), which gives it to the forgetter as it is
made; any other module holding an account's data in memory gives its clearing to
`forgottenWithTheSession` as it loads. What outlives a module's load (the worker's kept images, the casts' credentials in
`sessionStorage`) is named in `session-forgetting.ts` itself, as no module may have loaded to give
it. A second account signed in in the same tab saw the first's titles, resume places and lists while
its own reads were under way, as three caches were forgotten by nothing.

**An account's data is never device-lived.** A device's measure may be (its sound's latency, its
picture buffer's evidence, D651); a library's shape may not, or it is kept by the account's id
(`home-rows-shown.ts`).

**Enforced by:** `session-change.test.tsx`, which signs in as one account, reads a film and a
series, signs in as another in the same tab and finds nothing of the first drawn while the
second's reads wait; and its test of the forgetter itself. Whether a new store is given to the
forgetter is **review-only**.

## 5. One registry of storage keys

**Every key the web keeps in either storage is listed in `client-keys.ts`**; at each client start
every other key under Orpheum's prefix is removed, as an older release's (the owner, 2026-10-17:
"clear anything attributed to it that it doesn't recognize"). A key not listed is deleted at the
next load: the player's learnt picture limit was, and so was the session's own `orpheum.kind`. A key
listed for the session is removed at sign-out, and no tab-lived key goes to `localStorage`.

A key is named `orpheum.<area>.<stem>` (naming.md §6); a renamed one is moved from its old name at
the start, before the clearing, by `renamed-keys.ts` (D783 §5), and the SDK's steps are
`orpheum.sdk.steps`. Each entry is to carry its lifetime and its storage (the research's §5 item 4);
until then the comment beside each entry says what it keeps.

**Enforced by:** `client-keys.test.ts`: every `orpheum.` key named in any app's or package's
source is listed, and every key a session on the core's own origin writes, its prefix joined in
code, is listed. A lifetime per entry is **review-only** until the registry carries one.

## 6. Lifetimes the browser says

**A lifetime the browser says (`pagehide`, `pageshow`, `visibilitychange`, the back-forward cache)
is read through one module, which tells *hidden*, *frozen* and *gone* apart.** It is to be
`shown-page.ts`, not yet written; today several modules read these events themselves, and one
(`kept-path.ts`) reads a `pagehide` not persisted as the page gone for good.

**Enforced by:** **review-only**.

## 7. A kept page's state is its visit's

**A page kept under Play
([D637](../decisions/working-notes.md#d637--the-page-a-film-is-played-from-stays-under-its-play-page-hidden))
keeps its visit's state, does no work while hidden, and its reads read again as it shows.**

**Enforced by:** `kept-page.test.tsx`, `kept-page.browser.test.tsx`.
