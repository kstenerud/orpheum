# UI duplicates audit, 2026-12-23

The owner asked for it after the iPhone's Watch Together screen, in Safari, still showed the old
interface, and the talking face proved drawn by the overlay alone (the owner, 2026-12-23): "an audit
of all of the UI sections we've been working on to make sure there aren't multiple implementations".
A read-only sweep of `web/apps/web/src` against the revamp's areas (plans/ui-revamp-2026-12-19.md).
Facts are from the code at main on 2026-12-23; inferences are marked.

## The iPhone: the link guest's page

A guest by link, not signed in, takes `app.tsx` `isLinkGuestsPage`: `GuestsWayIn` and
`LinkGuestsBar`, then `LinkGuestsPage` (`play-join.tsx`) → `GroupFilmPage` (`play-group.tsx`) →
`ViewerSession`. The film and its controls are the shared ones (`GroupFilm` draws `FilmPlayer`,
`OverTheFilm`, `PageControls`, as the own Play page does). What makes the page the old interface is
what `ViewerSession` wraps them in for a link guest alone:

- `GuestTopBar` (`together-guest-controls.tsx`): a visible header with the logo, an `h1` "Watch
  Together", the old Cast button and Leave. A signed-in guest's heading is visually hidden.
- `ByLinkPanel` (`play-group.tsx`): a `TogetherPanel` under the film with `TogetherNews`, the
  entries and `VoiceControls`.
- Cast is `GuestsCastEntry` (`together-guest-cast.tsx`), a popover, not the sheet's "Playing on"
  (`cast-dialog.tsx`).
- The frame is `.together-viewer` (60rem, page padding), not the Play page's `.play`, with a visible
  title line over the film (`play-group-film.tsx`), which the own Play page hides off TV.
- The premise in `play-group.tsx` ("a guest by link has no bar, so their page keeps its panel") is
  stale: `app.tsx` now gives the link guest the bar, pill, sheet and Talk, so they get both the old
  panel and top bar and the new bar and sheet. Inference: the sheet's `GuestsSession`
  (`together-watching-with.tsx`) uses `useToken()` and `useSessionEnd(true, …)`, so it assumes a
  signed-in guest, and needs making safe for one by link.

## Duplicates

| Job | Implementations | Reached by | Difference seen | Severity |
| --- | --- | --- | --- | --- |
| Guest's session controls | `ByLinkPanel` + `GuestTopBar`; the sheet's `WatchingWith` → `GuestsSession` → `GuestsSessionPanel` | the first by a link guest alone; the sheet by every guest | the link guest sees both | seen |
| Guest's Cast | `GuestsCastEntry` popover; the sheet's `PlayingOn` | link guest; everyone with the bar | different look, words and stop | seen |
| Leave | `GuestsEntries`' `LeaveButton`; `GuestsSession`'s; the bar's ‹ | a link guest gets all three | three Leaves on one screen | seen |
| Session news | `TogetherNews` in the panel; `NewsOfOthers` corner notes | link guest both; others the notes | told twice | seen |
| Title over the film | `together-viewer__title` (`play-group-film.tsx`); `PlayBack`'s hidden `h1` (`play-up.tsx`) | guests; own Play | guests see a line own Play hides | seen |
| Page frame | `.together-viewer` (`together-viewer-tap.tsx`); `.play` (`play.tsx`) | guests; own Play | padding, width; `.play:has(--fills-window)` misses guests | seen / latent |
| Over the picture of a cast remote held upright | `CasteePlaying` passes `UprightOverThePicture` (`play-castee.tsx`); `GuestsCastPage` passes `over={null}` (`guest-cast-page.tsx`) | own cast; a guest casting the group's film | the guest's remote has no talking face and no offers (today's face bug again) | seen |
| End cast in full screen's place (D803) | `CasteePanel`/`CasteeWindow` `ending`; `GuestsCastPage` passes none | own cast; guest cast | the guest's remote has no End cast | seen |
| Offers over the film | `PlayersOffers` (Skip, Up next, `up-next.tsx`); `GuestsUpNext` (Up next, `together-guest-controls.tsx`) | own Play; guests | guests never get Skip; the code does not say whether by intent | latent / seen |
| Poster to the info page | the overlay's `BackArrow` `info` (`play-up.tsx`); the bar's `useWayBackForTheBar` (`play-way-back.ts`); the guest overlay branch passes no `info` | own Play; a guest in full screen | inference: a guest's overlay poster opens no title page | latent |
| Debug panel | `TogetherDebug` in `ViewerSession`; in `watch-together.tsx` | guest page; host sheet | two places, not compared further | latent |
| Session over, dead end | `SessionOver`/`NoSessionHere` (`together-viewer-outside.tsx`); `discovery-gate*.tsx` | guests; elsewhere | not compared | unverified |

Navigation (rail, tabs, TV) is built from `navigation-place-items.tsx` alone. The talking face, the
skipped sign and the Chromecast note live in `OverTheFilm`/`PageControls`, which own Play and both
guests' film pages share.

## Where each would live, one place

- Session controls, Leave, news for a link guest: the sheet's `WatchingWith`/`GuestsSessionPanel`,
  made safe for one by link; `ByLinkPanel`, `GuestTopBar`'s by-link branch and `GuestsEntries` go.
- Guest's Cast: the sheet's `PlayingOn`, the membership's cast path folded in; `GuestsCastEntry` goes.
- Guest's frame and title: `GroupFilm` inside the Play page's `.play` frame; `.together-viewer` and
  its title line go.
- A cast remote's over-the-picture and End cast: inside `CasteePanel`/`CasteeWindow`, so no caller
  can leave them out.
- Offers: one piece in `up-next.tsx` that reads the rights, a guest getting Skip where they may seek.
- The poster's way to the info page: worked out once in `play-way-back.ts`, the overlay's
  `BackArrow` reading it, the guest branch too.
