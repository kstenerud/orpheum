// SPDX-License-Identifier: MPL-2.0

/*
 * A film playing alone here kept playing in picture-in-picture once its player's ← has left the
 * Play page (R41), or the idle bar's ▶ has opened it there (D766 §2): the Play page itself stays
 * mounted, hidden and inert (WithKeptPage), so its one video, its playback and the reports that
 * keep its place go on as they were, and showing it again is showing the same page, the film never
 * loaded again. The bar shows it while it is away (now-playing-bar.tsx); the bar's press, or the
 * window's own way back to the tab, returns to it; the window closed pauses it, the bar staying with
 * ▶, which opens the window again (D766 §2, amending D753 §2 and D764 §4–§5); the bar's ⏮ and ⏭
 * play the one before or after it in that same window, the page staying (D772 §1); the bar's × stops
 * it, its place kept for Resume, as leaving a player does.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { sequenceRouteOf, type AroundFile } from "./around-file.ts";
import {
  documentPictureInPictureOf,
  keptSlotOf,
  openFilmWindow,
  type FilmWindow,
} from "./film-window.ts";
import { isThisHandheld } from "./handheld.ts";
import { isOnTelevision } from "./input-mode.ts";
import type { Navigation } from "./navigation.ts";
import type { SequenceMoves } from "./player-control.ts";
import type { Route } from "./router.ts";
import { useServices, type Services } from "./services.ts";

/** A Play page's route. */
type PlayRoute = Extract<Route, { screen: "play" }>;

/**
 * The film kept in picture-in-picture: its Play page's route, and its video, in the window: the
 * browser's picture-in-picture of the video, or the film's own window (filmWindow, D764); in none
 * once the window is closed, paused for the bar's ▶. A video isMadeForIt the idle bar's ▶ made,
 * the window open before its Play page was, which that page plays its film in (useVideoMadeForIt).
 */
export interface KeptInPictureInPicture {
  readonly route: PlayRoute;
  readonly video: HTMLVideoElement;
  readonly filmWindow?: FilmWindow | undefined;
  readonly isMadeForIt?: boolean;
}

/** The one film kept in picture-in-picture, for the tab; none while its player shows or it stopped. */
let kept: KeptInPictureInPicture | undefined;
const listeners = new Set<() => void>();

function setKept(now: KeptInPictureInPicture | undefined): void {
  if (now !== kept) {
    // The film's own window closes as its film stops being kept, its nodes back in its Play page
    // before that page shows again or goes; it stays as it follows the next film (playMovedInItsWindow).
    if (now?.filmWindow !== kept?.filmWindow) {
      kept?.filmWindow?.close();
    }
    kept = now;
    for (const listener of listeners) {
      listener();
    }
  }
}

function keptNow(): KeptInPictureInPicture | undefined {
  return kept;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Keeps the film of the Play page at route playing in picture-in-picture in video, as its ← leaves:
 * in filmWindow, where it went to its own window.
 */
export function keepInPictureInPicture(
  route: PlayRoute,
  video: HTMLVideoElement,
  filmWindow?: FilmWindow,
): void {
  setKept({ route, video, filmWindow });
}

/** Lets the film kept in picture-in-picture go: its Play page goes, the film stopped, its place kept. */
export function letPictureInPictureGo(): void {
  setKept(undefined);
}

/**
 * Pauses the film kept in now as its window is closed, kept in none, its Play page still kept and the
 * bar showing it with ▶ (D766 §2); nothing where it is no longer the one kept.
 */
function pausedAsItsWindowCloses(now: KeptInPictureInPicture): void {
  if (kept !== now) {
    return;
  }
  now.video.pause();
  setKept({ ...now, filmWindow: undefined });
}

/** Whether the film kept in now shows in a window: its own, or the browser's of its video. */
function isInAWindow(now: KeptInPictureInPicture): boolean {
  return now.filmWindow !== undefined || document.pictureInPictureElement === now.video;
}

/**
 * Whether the browser can put video in a window of its own now that floats over the browser, which
 * stays usable under it: none on a television, nor in Firefox; nor on a phone or a tablet
 * (isThisHandheld), whose picture-in-picture is the system's, the browser itself
 * taken out to the home screen (the owner, 2026-12-20: "If this can't be done, then we have to stop
 * triggering PiP"; idiosyncrasies.md, Chrome on Android).
 */
export function hasPictureInPicture(video: HTMLVideoElement | null): video is HTMLVideoElement {
  return (
    video !== null &&
    !isOnTelevision() &&
    !isThisHandheld() &&
    (document.pictureInPictureEnabled || documentPictureInPictureOf(window) !== undefined)
  );
}

/**
 * Puts video in a window of its own where it can, asked in the press, as the browser wants: in the
 * film's own window where the browser has Document picture-in-picture and video is a kept one, its
 * slot's nodes the page's own; else in the browser's picture-in-picture. Answers the film's window,
 * if that is where it went.
 */
export async function intoAWindow(video: HTMLVideoElement): Promise<FilmWindow | undefined> {
  const api = documentPictureInPictureOf(window);
  const slot = keptSlotOf(video);
  if (api !== undefined && slot !== undefined) {
    return await openFilmWindow(api, window, { video, slot });
  }
  await video.requestPictureInPicture();
  return undefined;
}

/**
 * The bar's ▶ for the film kept in now (D766 §2): in its window, play plays it; its window closed,
 * the press opens it again first, as the browser wants, and plays it there; where none can open, or
 * the browser refuses, the press shows its Play page, playing.
 */
export function playKeptInItsWindow(
  now: KeptInPictureInPicture,
  play: () => void,
  navigation: Navigation,
): void {
  if (!now.video.paused || isInAWindow(now)) {
    play();
    return;
  }
  const toItsPage = (): void => {
    navigation.go(now.route);
    play();
  };
  if (!hasPictureInPicture(now.video)) {
    toItsPage();
    return;
  }
  intoAWindow(now.video).then((filmWindow) => {
    if (kept !== now) {
      filmWindow?.close();
      return;
    }
    setKept({ ...now, filmWindow });
    play();
  }, toItsPage);
}

/**
 * Whether the idle bar's ▶ can open route's film in a window of its own before its Play page has
 * loaded it (openInItsWindow): only the film's own window can, the browser's picture-in-picture
 * wanting a film loaded; none on a television, a phone or a tablet, as hasPictureInPicture.
 */
export function canOpenInItsWindow(): boolean {
  return !isOnTelevision() && !isThisHandheld() && documentPictureInPictureOf(window) !== undefined;
}

/**
 * The idle bar's ▶ (D766 §2): opens the film of route in its own window in the press, as the browser
 * wants, a video made for it that its Play page, kept hidden under the page shown, plays the film in
 * (useVideoMadeForIt). Refused, the press shows the Play page instead.
 */
export function openInItsWindow(route: PlayRoute, navigation: Navigation): void {
  const api = documentPictureInPictureOf(window);
  if (api === undefined) {
    navigation.go(route);
    return;
  }
  const video = document.createElement("video");
  const opening = openFilmWindow(api, window, { video });
  const now: KeptInPictureInPicture = { route, video, isMadeForIt: true };
  setKept(now);
  opening.then(
    (filmWindow) => {
      if (kept !== now) {
        filmWindow.close();
        return;
      }
      setKept({ ...now, filmWindow });
    },
    () => {
      if (kept === now) {
        letPictureInPictureGo();
      }
      navigation.go(route);
    },
  );
}

/**
 * The bar's ⏮ or ⏭ for the film kept in now (D772 §1): plays to, the one before or after it, in the
 * same window, which stays open and follows, the page behind it staying where it is. Its Play page,
 * kept hidden, gives way to to's, which plays it in the very video the window holds
 * (useVideoMadeForIt). With its window closed, or in the browser's picture-in-picture, whose video
 * goes with its Play page, the press opens to in a window of its own as the idle bar's ▶ does
 * (openInItsWindow), and where none can open, shows to's Play page.
 */
function playMovedInItsWindow(
  now: KeptInPictureInPicture,
  to: PlayRoute,
  navigation: Navigation,
): void {
  if (now.filmWindow === undefined) {
    openInItsWindow(to, navigation);
    return;
  }
  setKept({ route: to, video: now.video, filmWindow: now.filmWindow, isMadeForIt: true });
}

/**
 * The bar's ⏮ and ⏭ for the film kept in now (D772 §1), from what plays around it: each plays the
 * one before or after it in its window (playMovedInItsWindow), where there is one; none for a film.
 */
export function keptMovesOf(
  now: KeptInPictureInPicture,
  around: AroundFile | undefined,
  navigation: Navigation,
): SequenceMoves {
  const moving = (to: PlayRoute | undefined): (() => void) | undefined =>
    to === undefined
      ? undefined
      : () => {
          playMovedInItsWindow(now, to, navigation);
        };
  return {
    previous: moving(sequenceRouteOf(around?.previous)),
    next: moving(sequenceRouteOf(around?.upNext?.episode)),
  };
}

/**
 * The video the idle bar's ▶ made for the Play page of fileId to play its film in (openInItsWindow),
 * as the page is first drawn; read once, so the page plays on in it as it shows again.
 */
export function useVideoMadeForIt(fileId: number): HTMLVideoElement | undefined {
  const [made] = useState(() =>
    kept?.isMadeForIt === true && kept.route.fileId === fileId ? kept.video : undefined,
  );
  return made;
}

/** The film kept in picture-in-picture now, if any, re-rendering as it is kept or let go. */
export function useKeptInPictureInPicture(): KeptInPictureInPicture | undefined {
  return useSyncExternalStore(subscribe, keptNow, keptNow);
}

/**
 * The navigation a Play page is given (usePlayerKept): the navigation itself while its film is not
 * kept in picture-in-picture. While it is, the Play page's route is its own, not the address's, and
 * a move it makes itself, at the film's end or to the next episode, lets the film go instead of
 * taking the person from the page they went to.
 */
function keptPlayersNavigation(navigation: Navigation): Navigation {
  // Away while kept and the address is no Play page: as its ← keeps it, it is still its own.
  const isAway = (): boolean => kept !== undefined && navigation.route().screen !== "play";
  const unlessAway =
    <Arguments extends readonly unknown[]>(move: (...moveArguments: Arguments) => void) =>
    (...moveArguments: Arguments): void => {
      if (isAway()) {
        letPictureInPictureGo();
        return;
      }
      move(...moveArguments);
    };
  return {
    ...navigation,
    route: () => (isAway() ? (kept?.route ?? navigation.route()) : navigation.route()),
    go: unlessAway(navigation.go),
    replace: unlessAway(navigation.replace),
    up: unlessAway(navigation.up),
    back: (up) => {
      if (isAway()) {
        letPictureInPictureGo();
        return true;
      }
      return navigation.back(up);
    },
  };
}

/**
 * Ends the keeping once the address is a Play page again: its own, the same page shown again, the
 * window given up for it; another film's, whose Play page took the place of the one kept.
 */
function useEndsAsAPlayerShows(isPlay: boolean, now: KeptInPictureInPicture | undefined): void {
  useEffect(() => {
    if (!isPlay || now === undefined) {
      return;
    }
    letPictureInPictureGo();
    if (document.pictureInPictureElement === now.video) {
      void document.exitPictureInPicture().catch(() => undefined);
    }
  }, [isPlay, now]);
}

/**
 * Answers the window's leaving while the film is kept in it: its return to the tab shows its Play
 * page again, where it stands; closed, it pauses there (pausedAsItsWindowCloses). Closed reads as the film paused, as a
 * desktop browser pauses it first, or as the page hidden, as Chrome on Android tells the close
 * before its pause, with the browser elsewhere, its return to the tab showing the page first
 * (idiosyncrasies.md). A film paused in the window and then returned to the tab reads as closed:
 * the browser tells the two apart in no other way a page can read. The film's own window tells
 * them apart itself (film-window.ts, D764).
 */
function useAnswersTheWindowLeaving(
  now: KeptInPictureInPicture | undefined,
  navigation: Navigation,
): void {
  useEffect(() => {
    if (now === undefined) {
      return undefined;
    }
    if (now.filmWindow !== undefined) {
      let isAnswering = true;
      void now.filmWindow.gone.then((how) => {
        if (!isAnswering || kept !== now) {
          return; // let go already, as its player showed again or it stopped
        }
        if (how === "toTheTab") {
          navigation.go(now.route);
        } else {
          pausedAsItsWindowCloses(now);
        }
      });
      return () => {
        isAnswering = false;
      };
    }
    const left = (): void => {
      if (kept !== now) {
        return; // let go already, as its player showed again
      }
      if (now.video.paused || document.visibilityState === "hidden") {
        pausedAsItsWindowCloses(now);
        return;
      }
      navigation.go(now.route);
    };
    now.video.addEventListener("leavepictureinpicture", left);
    return () => {
      now.video.removeEventListener("leavepictureinpicture", left);
    };
  }, [now, navigation]);
}

/**
 * The Play page under route, for WithKeptPage to draw: route itself where it is Play, else the Play
 * page of a film kept in picture-in-picture (isAway), drawn hidden; and the services the Play page
 * is given (keptPlayersNavigation), one object while the app's are the same.
 */
export function usePlayerKept(route: Route): {
  readonly player: Route | undefined;
  readonly isAway: boolean;
  readonly playersServices: Services;
} {
  const services = useServices();
  const now = useKeptInPictureInPicture();
  const isPlay = route.screen === "play";
  useEndsAsAPlayerShows(isPlay, now);
  useAnswersTheWindowLeaving(now, services.navigation);
  const playersServices = useMemo(
    () => ({ ...services, navigation: keptPlayersNavigation(services.navigation) }),
    [services],
  );
  if (isPlay) {
    return { player: route, isAway: false, playersServices };
  }
  return { player: now?.route, isAway: now !== undefined, playersServices };
}
