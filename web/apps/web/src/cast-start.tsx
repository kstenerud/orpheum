// SPDX-License-Identifier: MPL-2.0

import "./cast.css";

import type { CastToReceive } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useEffect, useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useLatest } from "./latest.ts";
import { useToken } from "./services.ts";
import { useTogether } from "./use-together.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import {
  type CastAnswer,
  pressOf,
  enterFullScreen,
  inThisDevicesWords,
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
  useEffect(() => {
    // Focused, and focused again wherever the focus goes after: the arrows reach nothing behind
    // it, so OK always answers it. Taken back once the focus has moved, as a focus() in the blur
    // itself is not kept everywhere.
    const button = buttonRef.current;
    focusWithTheBrowsersRing(button);
    const takeBack = (event: FocusEvent): void => {
      if (button !== null && event.target !== button) {
        focusWithTheBrowsersRing(button);
      }
    };
    document.addEventListener("focusin", takeBack);
    return () => {
      document.removeEventListener("focusin", takeBack);
    };
  }, []);
  return (
    <button
      ref={buttonRef}
      type="button"
      className="cast-start"
      onClick={(event) => {
        onPressed({
          castId: cast.castId,
          by: pressOf(event.nativeEvent),
          fullScreen: enterFullScreen(document),
        });
      }}
    >
      {startText(t)}
    </button>
  );
}

/**
 * Tells onGone once the cast ends, as its sender stops it while its receiver waits for its press; and
 * tells the cast's session it waits for its OK, which its remote shows (D555 §4).
 */
function useEndsWithTheCast(cast: CastToReceive, onGone: () => void): void {
  const token = useToken();
  const { connection, snapshot } = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
  });
  useEffect(() => {
    connection?.setCastState("waitingForOK");
  }, [connection]);
  const isEnded = snapshot?.status === "ended";
  const goneRef = useLatest(onGone);
  useEffect(() => {
    if (isEnded) {
      goneRef.current();
    }
  }, [goneRef, isEnded]);
}
