> **ABOUTME:** Where the web client keeps state that outlives a render, how long each piece lives
> and what goes wrong at its edges, with the rule D636 §7 asks for: six named lifetimes, one
> mechanism each, and the pieces that break it in the order to fix them as code is touched.

# State on the page: where it lives, and for how long

**Status:** research and a proposed rule, for the owner (inventory R2 and R19). No code changed.
**Read from:** `main` at the commit "docs(research): the design pass on a node's work, one record
of who holds a job". **Decisions:** D636 §7 (orders the rule), D637 (the kept page), D634 (the
cast's end ends its Cast session), D478 (`useResource`), D494 (the learnt picture limit). The
audit is `architecture-audit-2026-12-05.md` item 12 and its web part B8, in the lead's files.

## Recommendation

1. **Six lifetimes, each with one home.** *Render* (React state), *page visit* (a screen's
   context or effect), *tab* (one tab store), *session* (the signed-in account in this tab),
   *device* (one device store), *server* (asked again from the core). Nothing else.
2. **One registry names every kept key with its lifetime and storage.** `client-keys.ts` already
   lists the keys; it gains the lifetime, and its test scans every package, not one folder.
3. **Session state is forgotten in one place.** `useAnswersForgottenAsTheSessionChanges`
   (`app.tsx:148-161`) becomes the one forgetter, and every tab-lived cache that holds an
   account's data registers with it. Today three do not (defect 2).
4. **Two defects to fix first,** both small: D494's learnt picture limit is deleted at every
   page load (defect 1), and a second account in the same tab sees the first's titles, resume
   places and lists until each read answers (defect 2).
5. **The rest as code is touched** (D636 §7): the order in §5, smallest first.

## 1. What exists

Every place the web app keeps state that outlives a render, read on 2026-12-07. "At session
change" means `useAnswersForgottenAsTheSessionChanges` clears it.

| Store | Mechanism | Holds | Created / dropped | Lifetime it acts |
| --- | --- | --- | --- | --- |
| `answers` of `useResource` | `rememberedInTheTab(200, 4_000_000)`, `use-resource.ts:61-83` | the core's answers to reads (D478) | first read / at session change (`forgetEveryAnswer`), test mount | session |
| Kept images | Cache API, `kept-images.ts:47,68` | posters and stills | first draw / at session change (`forgetKeptImages`) | session |
| Cast memberships | sessionStorage, `orpheum.together.casts` | credentials of casts this tab takes part in | cast start / at session change (`forgetCastMemberships`) | session |
| `rememberedTitles` | `rememberedInTheTab`, `title.tsx:592` | a title's detail, with `resumePositionMs` (`resumeMsOf`, line 603) | title read / **only at test mount** | tab (should be session) |
| `rememberedSeries` | `rememberedInTheTab`, `series.tsx:597` | a series' detail | as above | tab (should be session) |
| `listsKept` | module map of 5, `browse.tsx:95` | the Libraries page's lists (`library-browse.tsx`) | as above | tab (should be session) |
| Session keys | localStorage, `orpheum.session`, `.deviceId`, `.deviceProof`, `.locator` | the signed-in session and the device's identity | sign-in / sign-out | session and device |
| Device settings | localStorage, `orpheum.discovery.realm`, `.controller.ok`, `.dataCaps`, `.cast.sending`, `.cast.receiving`, `.sound.latencyMs`, `.start.neededMs`, `.sound.filmVolume`, `.settings.advancedShown` | what this device learnt or was set to | first set / never | device |
| `orpheum.home.rowsShown` | localStorage, `home-rows-shown.ts:17` | how many rows Home last drew, for its placeholders | Home drawn / never | device (holds an account's shape) |
| Notes and hints | localStorage, `orpheum.cardMenu.hint*`, `.localNetwork.noteDismissed`, `.plainHttp.noteDismissed`, `.securityUpdate.snoozed` | what the person has seen | dismissal / never | device |
| Reload marks | sessionStorage, `orpheum.pairing`, `.transport`, `.reloadedForClient`, `.screenCode.*`, `.main.reloadedFor*`, `.together.reloadedForVersion` | that this tab reloaded once, and why | before a reload / read after it | tab |
| Watch Together | sessionStorage, `orpheum.together.host`, `.viewer`, `.endedHere`, `.sound` | this tab's part in a session | join / leave | tab |
| `orpheum.pictureBufferLimit` | localStorage, `packages/player/src/picture-room.ts:86`, via `forward-buffer.ts:213` | the learnt picture-buffer limit, kept 7 days (`learntLimitKeptMs`, D494) | a stall / **every client start** (defect 1) | device, intended |
| `orpheum-steps` | sessionStorage, `packages/sdk/src/steps.ts:16`, module `let kept` | the last steps of a worker or WebRTC start | a step / never (outside the `orpheum.` prefix) | tab |
| History state | `history.state`: `appDepth`, `below` (`belowKept`), `inPlace`, `note`, `heldDepth` (`navigation.ts:129-195,284-313,383-404`) | the way back, the page under Play | navigation / with its entry | history entry |
| Kept page | `<Activity mode="hidden">`, `kept-page.tsx:30,120-146` | Home, the lists, a title, a library, a person, under Play (D637) | Play opened from one / Back, or the code boundary (§3 item 3) | page visit, stretched |
| Live connection | `createLiveConnection` in `useMemo` per token, `live.tsx:143-161` | the live socket and what it was told | token / token change | session, by mount |
| Kept transports | `kept-path.ts:346-367` (`transportsUsed`) | the WebRTC paths | first use / a `pagehide` not persisted | tab, said by the browser |
| Service worker | module state `sw.ts:100-127`; Cache API `sw.ts:358,416,519`, `client-files.ts:43` | the client's files, the bypass | install / new version | device (worker) |
| Contexts | 86 `createContext` in 39 files (`ServicesContext`, `LiveContext`, `MeContext`, `IsAdminContext`, `IsGuestContext` and eight more for guests, `PlayContext`, `UpNextContext`, ...) | what a subtree shares | mount / unmount | render or page visit |
| Module variables | about 200 module-level `let`s and maps (the audit's B8: 94 in 51 files at its commit); 14 reset by `resetOnEachTestMount` (`screen-load.tsx:234-250`) | listed below | module load / page load | tab, by accident |

The module-level variables that hold more than code (each read): cast state (`cast.ts:202,205`
`endAnswers`, `endsAsked`; `google-cast.ts:172,474,478` `opening`, `linked`, `sentCastId`;
`google-cast-connecting.ts:29-40`; `cast-session-lost.ts:14`); Watch Together
(`together-session-end.ts:81` `endingHere`; `together-mine.ts:23` `hostedElsewhere`); playing
(`playing-here.ts:17,44,78`; `episode-reached.ts:24` `reached`; `still-watching.tsx:31,34`
`autoplayedInARow`, `lastPressAtMs`; `film-volume.ts:17`; `start-marks.ts:30-32`;
`start-refused.ts:34-36`; `decision-times.ts:31`); notes (`notice.ts`, `tray-dialog.ts`,
`newer-client.ts:39`, `worker-bypassed-note.tsx:20-22`); in the SDK `playback-report.ts:117`
`lastSeqByToken`, `media-carrier.ts:16-42`, `media-credentials.ts:36`, `page-audio.ts:20`,
`rtc-ladder.ts:103`, `voice-live.ts:8`, `ready-ahead.ts:53`, `following-a-group.ts:10`; and
`link-shaping.ts:34` in the player. `WeakMap`s keyed by an element live as the element does, which
is right, and are left out.

**How kept keys are cleaned.** `client-keys.ts` lists every `orpheum.` key the client owns (the
owner, 2026-10-17: "clear anything attributed to it that it doesn't recognize"), and
`client-main.tsx:282-287` removes every other `orpheum.` key from both storages at each client
start (`removeLeftOverKeys`, through `removeUnownedKeys` in `browser-storage.ts`); the loader keeps
only its own (`loader-main.tsx:26,153`). The registry says nothing of a key's lifetime or storage.
`client-keys.test.ts` checks that each key named in the code is listed, but reads only the files
directly in `apps/web/src` (a flat `readdirSync(import.meta.dirname)`), not the SDK or the player.

## 2. Defects found

1. **D494's learnt picture limit never survives a page load.** `picture-room.ts:86` keeps
   `orpheum.pictureBufferLimit` in localStorage for 7 days; the key is not in `clientKeys`, so
   `removeLeftOverKeys` deletes it at the next client start. A device that learnt its limit by a
   stall stalls again on its next visit. The test misses it because the key is in
   `packages/player`. *Fix (XS):* list the key; the test scans `packages/*/src` too. *Not
   measured on a device;* by the order of `start()`, the removal comes before any film.
2. **A second account in the same tab sees the first's data.** `forgetEveryAnswer` clears
   `useResource`'s answers, but `rememberedTitles` (`title.tsx:592`), `rememberedSeries`
   (`series.tsx:597`) and `listsKept` (`browse.tsx:95`) are separate tab caches that only a test
   mount clears (`remembered.ts:71`). Sign-out on the core's own origin does not reload
   (`session.ts:214`, `signOut: () => setToken(undefined)`), so the next account opening a title
   sees the first's resume place, and the first's library lists, until the read answers. Under a
   discovery's loader sign-out leaves the page, which clears them. *Fix (S):* register the three
   with the forgetter, or move them onto `useResource`'s store, which is the rule's answer.
3. **Home's row shape crosses accounts.** `orpheum.home.rowsShown` is the device's; another
   account's Home draws the first's number of placeholder rows. Minor: a skeleton's count.
4. **A kept transport may be closed under a kept page.** `kept-path.ts:346-367` closes WebRTC for
   good on a `pagehide` whose `persisted` is not true; a phone that sends that and later shows the
   same page reconnects over a closed path. *Unverified on a phone* (VQ477): a lifetime the
   browser says, read as one the page chose.

## 3. R19's three findings

1. **`isSendingToldNow` briefly true after a reconnect: fixed.** The commit "fix(web): the tray's
   cast icon is dimmed while the server's word on it is stale" (2026-12-07) clears
   `isSendingToldOnSocket` in `#connect()` (`packages/sdk/src/live-connection.ts:608-609`, "the new
   socket says afresh") and sets it on the `sending` message (`:527`); `live.tsx:189` requires a
   connection too (`snapshot?.isConnected === true && snapshot.isSendingToldOnSocket`). Tested at
   `live-connection.test.ts:376-389`. Nothing left.
2. **`isDrawn` in `test-walk.tsx` sees hidden elements: still true.** `test-walk.tsx:339-341` is
   `document.querySelector(selector) !== null`, where `drawnAll` beside it (`:344-346`) uses
   `checkVisibility()`; `drawn()` (`:766`) polls `isDrawn`. Under D637 a kept page's elements stay
   in the document, hidden, so a walk asking whether Home's cards are drawn while Play shows is
   told yes. 172 call sites in about 19 browser tests; one waits for false. *Fix (S):* `isDrawn`
   uses `checkVisibility()`, and that one wait is read again. `focus-engine.ts:176` has its own
   private `isDrawn(element)`, another job; leave it.
3. **A Play page's code-load note replaces the kept page: still true.** `kept-page.tsx:120-146`
   wraps both Play's slot and the kept page's Activity in one `LaterScreen` keyed by the route
   (`resetKey={keyOf(route)}`); its `ScreenCodeBoundary` (`screen-load.tsx:341-415`) renders
   `ScreenNotLoadedPage` in place of all its children on `ScreenCodeNotLoaded`. The kept page is
   unmounted, and Back, changing the key, builds it from nothing: D637's gain lost when the
   network is bad. *Fix (S):* Play's slot gets its own `ScreenCodeBoundary` inside the outer one,
   the kept page outside it. *Not checked:* whether another error thrown from Play does the same.

## 4. The proposed rule

A standard draft, `docs/contributors/standards/page-state.md`, for the owner's review:

> **Every piece of state that outlives a render names one of six lifetimes, and lives in that
> lifetime's one mechanism.**
>
> | Lifetime | Ends when | Mechanism |
> | --- | --- | --- |
> | Render | the component unmounts | `useState`, `useRef` |
> | Page visit | the screen is left (a kept page's visit lasts while it is kept) | the screen's context, or its effect's closure |
> | Tab | the tab closes | one tab store: `tabStorage()` for what a reload keeps, `createStore` for what it need not |
> | Session | sign-out, another account, or the token changing | `useResource`'s answers, or a store registered with the session's one forgetter |
> | Device | never, or by its own expiry | `browserStorage()`, every key in the registry with its lifetime |
> | Server | the core says otherwise | not kept: asked again (D478 shows what the tab holds meanwhile) |
>
> 1. A module-level variable holds code, a constant, or a `WeakMap` keyed by an element; any
>    other is a tab store made with `createStore`, which tests reset by construction.
> 2. A key in either storage is listed in `client-keys.ts` with its lifetime and storage; a key
>    listed `session` is removed at sign-out, and no `tab` key goes to localStorage.
> 3. An account's data is never device-lived. A device's measure may be (sound latency); a
>    library's shape may not.
> 4. A lifetime the browser says (`pagehide`, `pageshow`, `visibilitychange`, bfcache) is read
>    through `shown-page.ts` alone, which tells *hidden*, *frozen* and *gone* apart.
> 5. A kept page's state is its visit's: D637's "no work while hidden" holds for it, and its reads
>    read again as it shows.
>
> **Choosing a lifetime for new state:** the shortest the person would not notice losing. Would
> they notice a reload losing it? Then tab, not module. Another account seeing it? Then session,
> not tab. Another visit on another day? Then device.

What could hold it, as tests and lints (gates, so each is the owner's to add):

- `client-keys.test.ts` scans `apps/*/src` and `packages/*/src`, and each entry carries
  `lifetime` and `storage`; a test asserts that every `session` entry is removed by the forgetter.
- A web architecture test or lint rule: no module-level `let` or mutable `Map`/`Set` outside
  `createStore` and an allowlist that only shrinks, the audit's B8 count as its baseline.
- A test that signs in as one account, reads a title, signs out, signs in as another, and finds
  nothing of the first in any registered store. It would have caught defect 2.

## 5. What the rule asks of what exists

Sized XS (minutes), S (an hour or two), M (a day). In the order to fix as code is touched, the
defects first:

1. **XS** — list `orpheum.pictureBufferLimit`; the key test reads every package (defect 1).
2. **S** — `rememberedTitles`, `rememberedSeries` and `listsKept` forgotten with the session
   (defect 2).
3. **S** — §3 items 2 and 3: `isDrawn` sees only what is visible; Play's own code boundary.
4. **S** — `client-keys.ts` gains a lifetime and storage per key; `orpheum-steps` joins the
   prefix and the registry.
5. **S** — `orpheum.home.rowsShown` kept per account, or per tab (defect 3).
6. **M** — `createStore` (the audit's B8), and the 14 `resetOnEachTestMount` users moved onto it
   as each is touched; the cast and Watch Together variables first, since D636 §2 and §4 touch
   them anyway.
7. **M** — the live connection outside React (D636 §2) makes its lifetime the session's, not a
   mount's; `kept-path.ts`'s transports join it, which settles defect 4's mismatch.
8. **As touched** — contexts holding session data (`MeContext`, `IsAdminContext`, the nine guest
   contexts) become readers of a session store; contexts sharing a subtree's render stay.

## 6. The owner's questions

1. The six lifetimes as named, with §4's draft as the standard's first text?
2. Defects 1 and 2 fixed now, as two small `fix(web)` commits, before the rule's build?
3. The lint on module-level state and the cross-account test (§4): gates you add now, or wait for
   the first `createStore` batch?
4. Defect 3: Home's placeholder count per account, or per tab (lost on reload, a skeleton's guess)?
