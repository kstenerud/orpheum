# Plan: the view's playback session

Status: PROPOSED (the owner's Q1, 2026-12-31). Nothing here is decided until the owner answers §5.

Depends on: D895 (the playback engine behind a port), D647 (a component is a view; behaviours are
hooks). The port is `VideoElement` in `web/packages/sdk/src/media-element.ts`.

## 1. The question

Views on the Play page take `RefObject<HTMLVideoElement | null>` and read the element themselves:
24 `.tsx` files in `web/apps/web/src` name `videoRef`. The owner asked for an engine-agnostic
interface the views use instead, with the web's `HTMLVideoElement` implementation behind it, so a
view is state plus callbacks and a native engine (D895) plugs in beneath it.

## 2. What already exists

Two mechanisms already do most of this job, and rule 11 (one way to do each job) says build on
them, not beside them:

- **`PlaybackTarget` / `PlayerSource`** (`apps/web/src/playback-target.ts`): position, duration,
  paused, ready, play-or-pause, seek, rights, and `PlayerSound` (volume, mute, their setters). It
  has two implementations already: the video here (`useVideoTarget`, `video-target.ts`) and a
  castee (`castee-target.ts`). The bar (`player-controls.tsx`) draws from it alone. It leaks the
  element in one place: `HereChoices.videoRef`, which the menus read for tracks and sound.
- **`useVideoStanding` / `StandingTaken`** (`video-standing.ts`): one shared reading of a video's
  standing per event, from which each hook takes what it draws (Up next, the skip, the pause
  mark, the bar).

There is also a class named **`PlaybackSession`** in `web/packages/player/src/playback-session.ts`:
the server-side session of one played file (ask, attach, report, reopen, leave). The owner's name
for the new interface collides with it (§5, question A).

## 3. What views need

Read from the current uses (Play page views, the bar, menus, Up next, skips, waits, sound delay):

| Need | Where today | In the session |
| --- | --- | --- |
| position, duration, paused, ended | `useVideoStanding`, `PlayerSource` | `standing` |
| a picture at the position (`readyState >= HAVE_CURRENT_DATA`) | `segments.tsx` | `standing.hasPicture` |
| waiting for data | `film-waits.tsx` (`useIsWaitingShown`) | `standing.isWaiting` |
| buffered ahead | the bar's load line, diagnostics | `standing.loadedToMs` |
| volume, mute, settable | `PlayerSound` | `sound` (as is) |
| play, pause, play-or-pause | `answerPlayerCommand`, `PlayerSource` | `playOrPause()` |
| seek, by whom | `seekAheadOf(video).aim`, `skipPast` | `seekTo(ms, askedBy)` |
| sound offset | `sound-offset-applied.ts` | `setSoundOffsetMs(ms)` |
| change events | `hearStanding` events | `useSessionStanding(session, taken)` |

## 4. Proposed shape

`PlaybackTarget` becomes the session, and gains what §3 lists that it lacks. In outline:

```ts
interface SessionStanding {
  positionMs; durationMs; isPaused; hasEnded; hasPicture; isWaiting; loadedToMs;
}
interface PlaybackTarget /* the session */ {
  kind: "here" | "castee";
  standing: SessionStanding;          // as now, positionMs etc. flattened
  sound?: PlayerSound;
  isReady; canSeek; canPlayPause; canNext;
  playOrPause(): void;
  seekTo(positionMs: number, askedBy?: AskedBy): void;
  choices: TargetChoices;             // "here" carries the engine's own choices, not a videoRef
}
```

- **The web implementation** stays `useVideoTarget` over the element; it, `seek-ahead-video.ts`,
  and the standing reader are the web adapters, and they take the port `VideoElement` wherever
  they read no DOM-only member (ownerDocument, focus, fullscreen, picture in picture, AirPlay,
  hls.js attachment stay in the adapters, as `media-element.ts` already says).
- **Views** take the session (or a narrow part of it) as props, never a ref.
- **Order of work:** (1) the standing layer and the hooks it serves take the port; (2) Up next,
  the skip, the pause mark, waits and sound delay read the session; (3) the menus' `videoRef`
  choice becomes the engine's track choices; (4) the lint the lead adds bans `HTMLVideoElement`
  outside the adapters.

## 5. Questions for the owner

- **A. The name** (decided, D902 §1). `PlaybackSession` is taken by the player's server session class. Keep
  `PlaybackTarget` as the view's session (proposed), rename the player's class, or choose another
  name for the view's?
- **B. Castee parity** (decided, D902 §2). A castee cannot say `hasPicture` or `loadedToMs`. Proposed: optional in
  the session, and a view that needs one degrades as it does for a missing frame callback.
- **C. Menus** (being designed, D902 §3). Audio and caption tracks are engine-specific today (hls.js, the element's
  `textTracks`). Proposed: a `tracks` part of the session, each engine listing its own; this is
  the largest remaining step and wants its own design pass.
