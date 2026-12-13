// SPDX-License-Identifier: MPL-2.0

import "./pause-mark-shown.css";
import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { PauseMark } from "./pause-mark.ts";
import { PauseIcon } from "./player-icons.tsx";

/**
 * The pause mark (D701 §2; the owner, 2026-12-13: "the pause pill, sized to be about 1/3 the
 * smaller dimension … No text. It pops up, partially translucent, stays 0.5s, and then fades out
 * gracefully"): the pause icon alone on the pill's rounded backing in the middle of the picture,
 * a third of the frame's smaller side, at once as it shows, faded out as its moment ends
 * (usePauseMark). No word shows: "Paused" is said once as it shows, an `<output>` as a said Pill is,
 * its words seen by a screen reader alone. It takes no pointer and no focus. Its user draws it
 * afresh for each pause (a key), so each is said.
 */
export function PauseMarkShown(props: {
  readonly mark: PauseMark | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { mark } = props;
  if (mark === undefined) {
    return null;
  }
  return (
    <div className={mark.isShown ? "pause-mark" : "pause-mark pause-mark--fading"}>
      <output className="pause-mark__disc">
        <PauseIcon />
        <span className="pause-mark__said">{t("playerControls.paused")}</span>
      </output>
    </div>
  );
}
