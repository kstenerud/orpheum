// SPDX-License-Identifier: MPL-2.0

import "./cast.css";

import type { JSX, ReactNode } from "react";

import { Pill } from "./pill.tsx";

/**
 * A cast's sign in a picture's centre: its words in a pill, a spinner before them while something
 * here is waited for, and what comes with it (the start's Cancel, why that failed) each on a line
 * under it, the words staying in the centre as those come and go (a cast's page drew its words, then
 * moved them up as Cancel came a moment later: the owner, 2026-11-28). The one drawing of it, for the film's picture while a Google Cast device connects
 * (chromecast-connecting.tsx) and the cast's page from then on (castee-start.tsx): two drawings laid
 * the same start out two ways, one after the other (the owner, 2026-11-28).
 */
export function CastSign(props: {
  /** Which picture's sign it is, the class its place there is styled by. */
  readonly where: "castee-play__centre" | "chromecast-connecting";
  readonly words: string;
  readonly hasSpinner: boolean;
  readonly children?: ReactNode;
}): JSX.Element {
  return (
    <span
      className={
        props.where === "chromecast-connecting"
          ? "cast-sign chromecast-connecting"
          : "cast-sign castee-play__centre"
      }
    >
      <Pill {...(props.hasSpinner ? { icon: <span className="cast-remote__spinner" /> } : {})}>
        {props.words}
      </Pill>
      <span className="cast-sign__under">{props.children}</span>
    </span>
  );
}
