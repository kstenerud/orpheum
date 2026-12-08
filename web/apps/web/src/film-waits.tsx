// SPDX-License-Identifier: MPL-2.0

import "./film-waits.css";
import "./play-words.ts";

import type { LinkWait, LinkWaitWatch } from "@orpheum/player";
import { useEffect, useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { CentreNote } from "./centre-note.tsx";
import { Pill } from "./pill.tsx";
import { Spinner } from "./spinner.tsx";
import { useIsWaitingShown } from "./film-waiting.ts";

/**
 * How long a wait has been the link's, in ms, before the spinner's bar shows how much of its chunks
 * has come over the link (the owner, 2026-11-17): a wait that long is the link's holding the film up,
 * not the server's (D506 §4).
 */
export const linkWaitBarAfterMs = 3000;

/** How often the spinner reads its wait's chunks, in ms, for its bar to move as they come. */
const linkWaitReadEveryMs = 250;

/** The bar's least and most filled, so it never looks empty nor done while it waits (the owner, 2026-11-17). */
const leastShare = 0.1;
const mostShare = 0.9;

/**
 * How much of the bar under the spinner is filled for wait, between a tenth and nine tenths of it:
 * the bytes of its chunks come against those needed, the least while no head has said a length, the
 * most once all of it has come; undefined, no bar, where wait says nothing (the server making a chunk
 * of it, a player that loads no chunks of its own), or before it has been the link's for
 * linkWaitBarAfterMs. A bar shown already, isBarShown, stays without waiting again: once shown, it
 * shows until the film has enough to play, hidden only while the server makes a chunk (D506 §1, §4).
 */
export function linkWaitShare(wait: LinkWait | undefined, isBarShown = false): number | undefined {
  if (wait === undefined || (!isBarShown && wait.linksForMs < linkWaitBarAfterMs)) {
    return undefined;
  }
  if (wait.neededBytes === 0) {
    return leastShare;
  }
  return Math.min(mostShare, Math.max(leastShare, wait.arrivedBytes / wait.neededBytes));
}

/**
 * How much of the spinner's bar is filled (linkWaitShare) while isShown, read every
 * linkWaitReadEveryMs from a watch watchLinkWait begins as the spinner shows, or once it can (its
 * player made), stopped as the spinner hides; undefined while it is hidden.
 */
function useLinkWaitShare(
  isShown: boolean,
  watchLinkWait: (() => LinkWaitWatch | undefined) | undefined,
): number | undefined {
  const [share, setShare] = useState<number | undefined>(undefined);
  const watchLinkWaitRef = useRef(watchLinkWait);
  useEffect(() => {
    watchLinkWaitRef.current = watchLinkWait;
  }, [watchLinkWait]);
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    let watch = watchLinkWaitRef.current?.();
    let isBarShown = false;
    const read = (): void => {
      watch ??= watchLinkWaitRef.current?.();
      const next = linkWaitShare(watch?.read(), isBarShown);
      isBarShown = next !== undefined;
      setShare(next);
    };
    const timer = setInterval(read, linkWaitReadEveryMs);
    return () => {
      clearInterval(timer);
      watch?.stop();
      setShare(undefined);
    };
  }, [isShown]);
  return share;
}

// Whether a film is paused as asked, or meant to play, is the SDK's, which the player's playback
// session reads too (playback-assembled-once.md phase 3a).

/**
 * The spinner over a film meant to play that waits for data (useIsWaitingShown), so its person
 * knows it is getting ready, not paused (the owner, 2026-11-15): at its start, after a seek to where
 * too little is loaded, and in a stall. None over a film that failed, whose page says why. It takes
 * no pointer, and says "Getting ready to play" to a screen reader as it shows. It is a turning ring,
 * or, asked for less motion, the still-reading hourglass pulsing (spinner.tsx). Under it, once
 * the wait has been the link's for linkWaitBarAfterMs (D506 §4), a bar shows how much of
 * the wait's chunks has come (linkWaitShare; the owner, 2026-11-17), watched by watchLinkWait, none
 * where it is undefined; it adds no words, so a screen reader is not told it.
 */
export function FilmWaitsSpinner(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly isFailed: boolean;
  readonly watchLinkWait?: (() => LinkWaitWatch | undefined) | undefined;
}): JSX.Element {
  const isShown = useIsWaitingShown(props.videoRef) && !props.isFailed;
  const share = useLinkWaitShare(isShown, props.watchLinkWait);
  return (
    // Its words are a Pill's, read out once as they show (D538 §1).
    <span className="film-waits" hidden={!isShown}>
      {isShown ? <FilmWaitsLook share={share} /> : null}
    </span>
  );
}

/**
 * What the spinner draws while it shows: its sign, the ring or, asked for less motion, the
 * hourglass (spinner.tsx); under it, where share is not undefined, the bar filled to that share
 * (linkWaitShare), which says nothing; and under those "Getting ready to play", a Pill whose words
 * take the place of the sign's label (D538 §1). The UI gallery draws
 * it too, so it shows the real thing (the owner, 2026-11-17).
 */
export function FilmWaitsLook(props: { readonly share: number | undefined }): JSX.Element {
  const { t } = useTranslation();
  const { share } = props;
  return (
    <>
      <span className="film-waits__sign" aria-hidden="true">
        <Spinner isOverFilm />
      </span>
      {share === undefined ? null : (
        <span className="film-waits__bar" aria-hidden="true">
          <span className="film-waits__fill" style={{ width: `${String(share * 100)}%` }} />
        </span>
      )}
      <CentreNote className="film-waits__words">
        <Pill>{t("playerControls.gettingReady")}</Pill>
      </CentreNote>
    </>
  );
}
