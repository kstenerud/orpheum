// SPDX-License-Identifier: MPL-2.0

/**
 * What the Play page hands the bar for its way back (P1–P3; the brief's step 3): the film it plays,
 * its parent page, where ‹ goes up to, the title, whose page its poster and name open (D789), and the
 * video, whose times the bar's second line follows. The
 * bar stands outside the page, in the shell, so the page puts them here as it plays and takes them
 * away as it goes; one Play page is open at a time.
 */

import { useEffect, useSyncExternalStore } from "react";

import { useDeviceFilmPlayed } from "./device-film-played.ts";
import type { Route } from "./router.ts";
import { parentOf, type Crumb, type Upward } from "./upward.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** The Play page's way back, as the bar draws it. */
export interface PlayWayBack {
  readonly fileId: number;
  /** The title it plays as, whose name and poster the bar draws; undefined where unknown. */
  readonly itemId: number | undefined;
  readonly parent: Crumb | undefined;
  /** The title's page, which the poster and name open (D789); undefined where the title is unknown. */
  readonly info: Route | undefined;
  readonly video: VideoElement | undefined;
}

let current: PlayWayBack | undefined;
const listeners = new Set<() => void>();

function set(next: PlayWayBack | undefined): void {
  current = next;
  for (const listener of listeners) {
    listener();
  }
}

/** What a Play page plays, as the bar takes it: its file and the title it plays as, where known. */
export interface FilmOfThePage {
  readonly fileId: number;
  readonly itemId: number | undefined;
}

/**
 * Puts the Play page's film in the bar, both things the bar takes from the page at once, so no page
 * hands one without the other (the owner, 2026-12-23: a cast's page handed only its film, and the
 * bar's poster went back instead of to the title's page): this device's film, where isPlayedHere
 * (useDeviceFilmPlayed, D787 §1), and the way back the bar draws while the page is open
 * (useWayBackForTheBar, D789), its ‹ to upward's parent, its second line following video's times.
 * Every Play page calls it: the player's, a failed start's, a cast's and a guest's.
 */
export function useFilmInTheBar(
  film: FilmOfThePage,
  upward: Upward | undefined,
  shown: { readonly video?: VideoElement | null | undefined; readonly isPlayedHere: boolean },
): void {
  useDeviceFilmPlayed(film.fileId, film.itemId, shown.isPlayedHere);
  useWayBackForTheBar(film, upward, shown.video);
}

/**
 * Hands the bar the Play page's way back while the page plays film's file, of its title, its parent
 * none while the page above is unread or where it has none (useFilmInTheBar).
 */
function useWayBackForTheBar(
  film: FilmOfThePage,
  upward: Upward | undefined,
  shown: VideoElement | null | undefined,
): void {
  const { fileId, itemId } = film;
  const parent = upward === undefined ? undefined : parentOf(upward);
  const video = shown ?? undefined;
  useEffect(() => {
    const info = titlePageOf(itemId);
    const mine: PlayWayBack = { fileId, itemId, parent, info, video };
    set(mine);
    return () => {
      if (current === mine) {
        set(undefined);
      }
    };
  }, [fileId, itemId, parent, video]);
}

/**
 * The title's page the way back's poster and lines open (D789, D793), worked out here alone for the
 * bar's and full screen's alike (ui-duplicates-audit-2026-12-23); undefined where the title is unknown.
 */
export function titlePageOf(itemId: number | undefined): Route | undefined {
  return itemId === undefined ? undefined : { screen: "title", itemId };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The open Play page's way back, whatever it plays; undefined where no Play page is open. */
export function useOpenPlayWayBack(): PlayWayBack | undefined {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
}

/** The Play page's way back where a Play page playing fileId is open; undefined where none is. */
export function usePlayWayBack(fileId: number | undefined): PlayWayBack | undefined {
  const held = useOpenPlayWayBack();
  return held !== undefined && held.fileId === fileId ? held : undefined;
}
