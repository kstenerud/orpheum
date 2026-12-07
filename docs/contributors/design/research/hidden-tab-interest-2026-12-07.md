> **ABOUTME:** What a hidden page's interest should be: the owner's rules of 2026-10-26 against
> today's code, what interest drives on the server, what today's behaviour costs, a text for the
> reserved D341 ready for the owner, and where three starts disagree on where they begin (R7).

# A hidden page's interest, and where a start begins

**Status:** research and a proposed decision, for the owner (inventory R35, and R7's part on
starts). No code changed, and D341 stays "Reserved" until the owner accepts a text.
**Read from:** `main` at the commit "docs(research): where state held on a page lives, and for how
long". **Decisions:** D324 (page interest), D309 (playback wants), D364 (casts), D634 (a cast's
end ends its Cast session), D637 (the kept page), D633 (a start's window by its cause).

## Recommendation

1. **Write D341 as the owner's four rules of 2026-10-26, made exact:** a hidden page keeps its
   page and tile interest for 30 s, then drops it; a page playing keeps the play's wants however
   long it is hidden; a finished play does not autoplay while hidden; a sender keeps no interest
   of its own in a cast, which the castee's reports keep.
2. **Today drops interest at once on hide** (`page-interest.ts:35-41`, `tile-interest.ts:145-153`),
   so a phone locked for a few seconds loses its title page's warm-up. The grace is the fix.
3. **One mechanism:** a `useShownLately(30 s)` reader in `shown-page.ts`, used by both interest
   hooks; the kept page (D637) already stops them by its effects.
4. **Up next's autoplay is not stopped by a hidden tab today** (no visibility check in
   `up-next.tsx` or `still-watching.tsx`): rule 2 is unbuilt. A small change.
5. **R7:** of the three disagreements on where a start begins, one still holds (a library's
   folders), one holds in a smaller form (`paused=1` without `at`), one is gone in behaviour (a
   castee's next episode), leaving a misnamed cause; §6.

## 1. The owner's rule, where it is stated

- The lead's record of the owner's answers of 2026-10-26, in the lead's archived memory
  (`night-2026-10-25.md:112-115`): "> 30 s hidden = disinterest unless playing; finished
  background playback doesn't autoplay; Android audio controls = not disinterest (VQ); controller
  not disinterested while its cast receiver plays, autoplay ok". **The owner's own words were not
  found;** this is the lead's paraphrase.
- `docs/contributors/design/plans/inventory-2026-10-27.md:111`, row A-14: "A tab hidden over 30 s
  stops raising work unless it plays; a finished background play does not autoplay; a controller
  whose receiver plays keeps its interest (owner's rules, 2026-10-26)", from the audit of
  2026-10-25, W2 (`audit-2026-10-25.md:181,1412`: polls kept running in hidden tabs).
- D341 itself (`working-notes.md:22028`): "Reserved (2026-10-26) for a branch being built from the
  owner's answers of 2026-10-26". The branch never landed a text.
- D324 §1 (`working-notes.md:21310`): "A page says it is shown while it is ... either lapses within
  seconds of the page left or the playing stopped." Built as the moment it hides.
- `working-notes.md:24225`: hidden is said only by a handheld's page (`pageThatPausesWhenHidden`);
  "a computer's hidden tab plays on, and may lead". This is a playback rule, consistent with rule 1.
- **The number D341 is used twice.** `navigation-and-widgets-answers-2026-10-27.md:1654` and
  `toolkit.md:151` call the Diagnostics page "D341". That citation is wrong whichever text D341
  gets; the Diagnostics page's own decision should be found and the two citations corrected.

## 2. What interest drives on the server

- **Page and tile interest (D324).** `PUT /interest/page` every `interestSaidEverySeconds` (15,
  range 5–120, `settings/registry_interest.go`), lapsing after `interestLapsesAfterSeconds` (45,
  "three missed words"); `DELETE` drops it at once. `interest/raise.go:139-185` raises a looked-at
  title's work to `PriorityLookedAt` (less for each later look) and releases the jobs of looks gone.
  Tiles do the same for the cards on screen (`register.go:52-97`).
- **Playback wants (D309).** `PUT /playback/{token}/wants` (`interest.ts:117-133`) from
  `sayInterestOf` (`interest.ts:45-101`): playing, paused, seeking, the start gate's wait, a
  foreseen step down. A player playing lapses after `chunkInterestLapsesAfterSeconds` (120,
  `registry_sweep.go:212`) of silence; paused or gone, it wants only what it keeps ahead
  (`playback/doc.go:35-45`). It has no visibility handling: a hidden tab playing keeps its wants.
- **Now playing.** `playback/report.go:269-277`: a play heard within 30 s
  (`nowPlayingHeardWithin`) is playing, and `Raise` puts its file at `PriorityPlayNow`.
- **A cast** lives by the castee's reports, not the sender's (`live/doc.go:57-90`, `EndGoneCasts`).
  A sender's hidden page neither ends nor slows it.

So the costs of a wrong word are a warm-up dropped (page, tiles) or work kept for nobody (a
background tab's look kept by a timer); the play itself is never at stake.

## 3. What today's behaviour costs

| Case | Today | Cost |
| --- | --- | --- |
| A phone locked for a moment on a title page | `visibilitychange` hidden → `leave()` DELETEs at once (`page-interest.ts:35-41`); shown → PUTs again | the title's warm-up released and asked again; on a busy node a lost place in the queue. Small, often |
| A computer's background tab on a title page | DELETE on hide; nothing while hidden | right, though at once rather than after 30 s |
| A background tab playing with sound | playback wants go on (`interest.ts` has no visibility check); a desktop does not pause (`hidden.ts:80-110`) | right: rule 1's "unless playing" |
| A handheld hiding the player | `pauseWhenHidden` pauses (`hidden.ts`, `film-player.tsx:303`), said as `isPaused` | right: the pause is the person's, not the page's |
| Picture-in-picture, or AirPlay | `pauseWhenHidden` does not pause; wants go on | right (the owner's Android audio-controls rule, still a VQ) |
| A page kept hidden under the player (D637) | Activity runs the effects' cleanups: the title page DELETEs its interest while the film plays, PUTs on Back | none: the play raises the file at `PriorityPlayNow` above any look |
| A cast sender in a pocket | the cast lives by the castee (`live/doc.go`); the sender's page interest goes at once | none to the cast; D634's end of an orphaned Cast session waits for the page to show and be told |
| Up next with the tab hidden | the countdown runs, no visibility check in `up-next.tsx` or `still-watching.tsx` | rule 2 broken: a background tab plays the next episode for nobody. Bounded by "Still watching?" (D339) after a run of autoplays |

**Not measured:** a browser's own throttling of a hidden page's timers (Chrome's intensive
throttling of a silent hidden page to about one wake a minute after five minutes, from Chrome's
documentation). It would stretch a 30 s grace on a silent page, never shorten it; a page playing is
not throttled that way.

## 4. How D634, D637 and the reconnect interact

- **D637.** The kept page's effects are stopped by Activity, so its interest hooks clean up as
  Play opens and say again as Back shows it. A 30 s grace must live in the hook's effect, so that
  it too is cleaned up by Activity: a kept page must not hold a look for the 30 s after Play opens.
  The grace is for the *tab* hidden, not the *page*.
- **The reconnect on showing** (`shown-page.ts:51-104`). On pageshow or visible again the live
  connection reconnects; interest is a plain request and needs nothing of it. A grace makes most
  returns from a locked phone need no new PUT at all.
- **D634.** Ends an orphaned Cast session only on `isSendingToldNow`, which waits for the
  connection's word after a reconnect (fixed, see `page-state-lifetimes-2026-12-07.md` §3). It
  does not read interest; nothing in D341 changes it.
- **`kept-path.ts:346-367`.** A `pagehide` not persisted closes WebRTC for good; a phone that sends
  it and comes back keeps a page over closed paths (VQ477). Interest goes over HTTP and is spared;
  the play's reports are not.

## 5. The proposed D341, ready for the owner

> ## D341 — A hidden page's interest
>
> **Date/Status:** 2026-10-26 (the owner's rules), written 2026-12-07. **Proposed.** Amends D324
> §1 ("lapses within seconds of the page left").
>
> **Decision.**
>
> 1. **A page hidden keeps its interest for 30 s.** Page and tile interest are said while the tab
>    is shown and for 30 s after it is hidden; past that they are dropped, and said again as the
>    tab shows. A page left, or a kept page under Play (D637), drops its interest at once.
> 2. **A play keeps its wants however long its tab is hidden,** while it plays: a hidden tab
>    playing is someone listening. A handheld's hide pause (`pauseWhenHidden`) is the person's
>    pause and is said as one. Picture-in-picture and the system's media controls are playing.
> 3. **A play finished in a hidden tab does not autoplay the next one.** Up next waits, shown, for
>    the tab to show; its countdown starts then.
> 4. **A cast's sender holds no interest of its own in the cast.** The castee's reports keep it
>    (D364); the sender's page may hide or sleep, and a castee's Up next autoplays as the
>    person's setting says.
>
> **Why.** A phone locked for a moment is still the person's; work dropped and asked again costs
> the node its place in the queue. A tab hidden for minutes is not; work for it is work for nobody.
> A play is its own evidence of a person.
>
> **Consequences.** One reader, `shown-page.ts`'s "shown within 30 s", serves both interest hooks.
> The 30 s is a constant, not a setting, until a device shows it wrong.

**The build's shape (S).** `shown-page.ts` gains `useShownWithin(ms)`; `page-interest.ts` and
`tile-interest.ts` say while it is true and leave as it turns false, in place of their own
`visibilitychange` handlers; `up-next.tsx`'s countdown runs only while `document.visibilityState`
is visible (through the same reader). The server needs nothing: its 45 s lapse already covers a
silent page past the grace.

**Its tests.** With the fake clock (`clocktest` on the server side is not needed): a page hidden
for 29 s says nothing new and sends no DELETE; at 30 s it DELETEs; shown again it PUTs. Tiles the
same. A kept page under Play DELETEs at once. A film ended in a hidden tab does not call the next
episode's play until the tab shows. Each fails with the change reverted.

## 6. R7: where a start begins

D633 ("feat(player): a person's start asks its window by what caused it") maps each start's cause
to a window (`start-window.ts:99-125`, `causeOfAsk`). Against it:

1. **A library's folders pass the list's resume place as a given place: still true.**
   `library-folders.tsx:114` calls `play(video.resumePositionMs)`, which builds
   `start: startAtOrResume(atMs)` (`:102`), an `at` start. `firstAskOf` (`play.tsx:787-800`) turns
   any given place into cause `castOver`, window `placePicked`. So a folder's resume asks the window
   of a picked place, not a resume's, and is logged as a cast taken over; and the place is the
   list's, possibly older than the server's. *Fix (XS):* the row passes `undefined` (`resumes`), as
   every other list does; "start from the beginning" stays `play(0)`.
2. **`paused=1` without `at` is ignored: still true.** `router.ts:311` reads `paused=1` whatever
   `at` says, but `firstAskOf` returns `undefined` for a resume (`play.tsx:797-799`), dropping
   `isPaused` with it. Every writer today pairs the two (`castee-session.tsx:144-146`,
   `play-or-send-on.tsx:121`) except where no place is known, where `startAtOrResume(undefined)`
   gives `resumes` and the pause is lost: a cast taken back whose receiver said no place opens
   playing. *Fix (S):* `FirstAsk` carries `isPaused` without a place, a resume asked paused.
   *Not traced:* how `useOpenedPlayback` passes a pause on its later asks.
3. **A castee's move to the next episode opens it resuming: gone in behaviour.** The castee's
   route says `resumes` (`live.tsx:522-523`, `castee-session.tsx:214`), where Up next here says
   `fromTheStart` (`up-next.tsx:221`). But the server puts the moved cast at 0:00
   (`internal/core/api/casts.go:216`, "at 0:00, wherever the person left it (the owner,
   2026-12-04)"), the handed cast carries `positionMs` 0 (a pointer, so 0 is sent:
   `live/messages.go:95`), and `firstAskOf`'s receiving branch asks that place
   (`play.tsx:791-795`). The route's `resumes` is nominal. Left: the cause is `playPage` (window
   `resume`), where Up next's is `upNext`; a naming difference, not a place.
4. **`castOver` names every given place.** Start over's 0:00 and an address's `at` are logged as
   a cast taken over. Their window, `placePicked`, is right (the comment at `start-window.ts:99-104`
   says so); only the log reads wrong. *Fix (S):* `PlayStart` carries its cause, and `firstAskOf`
   passes it through (the audit's B5 asks for the start's entry points to be one).

## 7. The owner's questions

1. D341 as in §5, the 30 s grace for page and tile interest, a play's wants kept while it plays?
2. Rule 3: Up next in a hidden tab waits shown for the tab, or counts down and then waits?
3. "Android audio controls = not disinterest (VQ)": is picture-in-picture or the media controls
   being up the right test of "playing", or must the play also be heard (not muted)?
4. R7 items 1 and 2 fixed as two small `fix(web)` commits now, item 4 with the start's one entry
   (the audit's B5)?
5. The Diagnostics page cited as "D341" in two plans: correct the citations to its own decision?
