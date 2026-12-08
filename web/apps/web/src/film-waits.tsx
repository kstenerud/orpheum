// SPDX-License-Identifier: MPL-2.0

import "./film-waits.css";
import "./play-words.ts";

import type { LinkWaitWatch } from "@orpheum/player";
import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { CentreNote } from "./centre-note.tsx";
import { Pill } from "./pill.tsx";
import { Spinner } from "./spinner.tsx";
import { useIsWaitingShown } from "./film-waiting.ts";
import { useLinkWaitShare } from "./link-wait-bar.ts";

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
