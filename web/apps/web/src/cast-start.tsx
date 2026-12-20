// SPDX-License-Identifier: MPL-2.0

import "./cast.css";

import type { CastToReceive } from "@orpheum/sdk/live-connection";
import type { TFunction } from "i18next";
import { useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import {
  type CastAnswer,
  castAnswerTo,
  inThisDevicesWords,
  useEndsWithTheCast,
  useHoldsTheFocus,
} from "./cast-start-press.ts";

/** "Press OK to start", in this device's words for a press. */
function startText(t: TFunction): string {
  return inThisDevicesWords({
    television: t("castStart.television"),
    touch: t("castStart.touch"),
    pointer: t("castStart.pointer"),
  });
}

/**
 * A cast taken on a page never pressed since it loaded, held until a press starts it (D468 §2):
 * "Press OK to start" over the whole window, one button, focused and kept focused, so a remote's OK
 * answers it, as Enter, a click or a tap anywhere do. No other answer, and no time limit. Its press
 * is the one that lets every video of the session play with sound (sticky activation) and puts the
 * page full screen (transient activation, so asked in the press itself); onPressed is told it. A
 * cast that ends while it waits, its sender gone, closes it (onGone).
 */
export function CastStartPress(props: {
  readonly cast: CastToReceive;
  readonly onPressed: (answer: CastAnswer) => void;
  readonly onGone: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { cast, onPressed } = props;
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEndsWithTheCast(cast, props.onGone);
  useHoldsTheFocus(buttonRef);
  return (
    <button
      ref={buttonRef}
      type="button"
      className="cast-start"
      onClick={(event) => {
        onPressed(castAnswerTo(cast.castId, event.nativeEvent));
      }}
    >
      {startText(t)}
    </button>
  );
}
