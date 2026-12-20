// SPDX-License-Identifier: MPL-2.0

/*
 * A film playing alone here kept playing in picture-in-picture once its player's ← has left the
 * Play page (R41): the Play page itself stays mounted, hidden and inert (WithKeptPage), so its one
 * video, its playback and the reports that keep its place go on as they were, and showing it again
 * is showing the same page, the film never loaded again. The bar shows it while it is away
 * (now-playing-bar.tsx); the bar's press, or the window's own way back to the tab, returns to it;
 * the window closed stops it, its place kept for Resume, as leaving a player does.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";

import type { FilmWindow } from "./film-window.ts";
import type { Navigation } from "./navigation.ts";
import type { Route } from "./router.ts";
import { useServices, type Services } from "./services.ts";

/** A Play page's route. */
type PlayRoute = Extract<Route, { screen: "play" }>;

/**
 * The film kept in picture-in-picture: its Play page's route, and its video, in the window: the
 * browser's picture-in-picture of the video, or the film's own window (filmWindow, D764).
 */
export interface KeptInPictureInPicture {
  readonly route: PlayRoute;
  readonly video: HTMLVideoElement;
  readonly filmWindow?: FilmWindow | undefined;
}

/** The one film kept in picture-in-picture, for the tab; none while its player shows or it stopped. */
let kept: KeptInPictureInPicture | undefined;
const listeners = new Set<() => void>();

function setKept(now: KeptInPictureInPicture | undefined): void {
  if (now !== kept) {
    // The film's own window closes as its film stops being kept, its nodes back in its Play page
    // before that page shows again or goes.
    kept?.filmWindow?.close();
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
 * page again, where it stands; closed, it stops there. Closed reads as the film paused, as a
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
          letPictureInPictureGo();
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
        letPictureInPictureGo();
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
