// SPDX-License-Identifier: MPL-2.0

import { canSetVolume, heardVolumeOf, setHeardVolume } from "@orpheum/player/without-hls";
import { soundChangedBy } from "@orpheum/sdk/sound-change-cause";
import { useEffect, useState } from "react";

import { keptLevel } from "./kept-level.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** Where this browser keeps the film's volume, 0 to 1, as a number. */
export const filmVolumeKey = "orpheum.sound.filmVolume";

/**
 * The film's volume on this device, from 0 to 1: one value every film's player follows and a slider
 * anywhere sets (D281 §5), kept in the browser so the next film, and the next visit, play at it;
 * full where none is kept.
 */
const kept = keptLevel(filmVolumeKey, 1);

/** Sets the film's volume, kept within 0 and 1, and tells whoever follows it. */
export function setFilmVolume(volume: number): void {
  kept.set(volume);
}

/** The film's volume now. */
export function filmVolume(): number {
  return kept.read();
}

/** Forgets the volume read, so the next read is the browser's again: a test's page loaded anew. */
export function forgetFilmVolumeRead(): void {
  kept.forgetRead();
}

/**
 * Makes video play at the film's volume, and takes a change made at the video's own controls as
 * the film's volume; returns the stopping. An iPhone's volume is its buttons' alone: there the
 * video does not move (WebKit's audio policy for iOS).
 */
export function followFilmVolume(video: VideoElement): () => void {
  const apply = (): void => {
    soundChangedBy(video, "player");
    setHeardVolume(video, filmVolume());
  };
  const taken = (): void => {
    // The volume the person set, not the element's, which a lowering by levelling is in (D436).
    setFilmVolume(heardVolumeOf(video));
  };
  apply();
  const unsubscribe = kept.subscribe(apply);
  video.addEventListener("volumechange", taken);
  return () => {
    unsubscribe();
    video.removeEventListener("volumechange", taken);
  };
}

/**
 * Whether this browser lets a page set a film's volume: an iPhone's does not, its volume buttons
 * alone set it, and a slider there moved nothing (the owner's test, 2026-10-12; idiosyncrasies.md,
 * "iOS: an element's volume is read-only to the page").
 */
export function useIsVolumeSettable(): boolean {
  // A page drawn with no document, as a test draws it to markup, is taken to be able to.
  const [isSettable] = useState(
    () => typeof document === "undefined" || canSetVolume(document.createElement("video")),
  );
  return isSettable;
}

/** Makes the video play at the film's volume while it shows (followFilmVolume); none while null. */
export function useFilmVolumeFollowed(video: VideoElement | null): void {
  useEffect(() => (video === null ? undefined : followFilmVolume(video)), [video]);
}
