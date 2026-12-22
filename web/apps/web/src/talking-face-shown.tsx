// SPDX-License-Identifier: MPL-2.0

import "./talking-face-shown.css";

import type { JSX } from "react";

import { chipLetter, PersonChip } from "./person-chip.tsx";
import { useTalkingFace } from "./talking-face.ts";
import { useIsTalkingFaceShown } from "./talking-face-choice.ts";

/**
 * Who talks, over the film in Watch Together (R57): their chip, ringed, top left (D796) on its own dark
 * backing (R59, as nothing dims while the controls are hidden), shown whether the controls show or
 * not, fading as their talk ends (talking-face-shown.css). Nothing else of the session shows over the film.
 * Seen, not said: a voice is what a screen reader's user hears of it. None where this browser's
 * person turned it off in the session sheet (talking-face-choice.ts, D798).
 */
export function TalkingFace(): JSX.Element | null {
  const face = useTalkingFace();
  const isShown = useIsTalkingFaceShown();
  if (face === undefined || !isShown) {
    return null;
  }
  return (
    <div className="talking-face" data-talking={face.isTalking ? "" : undefined} aria-hidden="true">
      <PersonChip
        letters={chipLetter(face.name)}
        joinOrder={face.joinOrder}
        isTalking={face.isTalking}
      />
    </div>
  );
}
