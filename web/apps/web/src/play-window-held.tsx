// SPDX-License-Identifier: MPL-2.0

import { useRef, useState, type JSX } from "react";

import { useStandsInUntilAStageFillsTheWindow } from "./window-held.ts";

/**
 * Keeps the window covered, black, as one Play page moves on to another's file, until the new page's
 * own film fills it (keepFillingTheWindow): the page drawn again has no stage until its playback
 * answers, and the shell's banner under it showed for that moment (the owner, 2026-11-14, VQ267 on
 * the Android phone: "whenever it switches to the next or previous video I see a brief flash of the
 * orpheum top bar"). The page's own stage fills the window once drawn, the page full screen still
 * (useWholeWindow, D555 §9), which lets this go; so does a playback that failed (isFailed), the
 * page then showing why, and one not answered within playbackStartSlowAfterMs, the page and the bar
 * then showing, with their ways out (the owner's Chrome, 2026-12-31).
 */
export function WindowHeldForTheFilm(props: { readonly isFailed: boolean }): JSX.Element | null {
  const [isLetGo, setIsLetGo] = useState(false);
  if (isLetGo || props.isFailed) {
    return null;
  }
  return (
    <StandInStage
      onTaken={() => {
        setIsLetGo(true);
      }}
    />
  );
}

/**
 * A black stage filling the window in the film's place, from the frame the page it replaces goes in,
 * until another stage fills the window (onTaken).
 */
function StandInStage(props: { readonly onTaken: () => void }): JSX.Element {
  const standInRef = useRef<HTMLDivElement>(null);
  useStandsInUntilAStageFillsTheWindow(standInRef, props.onTaken);
  return <div ref={standInRef} className="film-player__stage" aria-hidden="true" />;
}
