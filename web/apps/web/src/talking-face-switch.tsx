// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Switch } from "./switch.tsx";
import { showTalkingFace, useIsTalkingFaceShown } from "./talking-face-choice.ts";
import { useSessionHere } from "./together-membership.ts";

/**
 * The switch for the face over the film, in the session sheet's Watching with while this page is in
 * a session (D798): some find a face coming and going over the film distracting (the owner,
 * 2026-12-22). This browser's alone, on until turned off (talking-face-choice.ts).
 */
export function TalkingFaceSwitch(): JSX.Element | null {
  const { t } = useTranslation();
  const isShown = useIsTalkingFaceShown();
  if (useSessionHere() === undefined) {
    return null;
  }
  return (
    <Switch label={t("together.showWhoIsTalking")} isOn={isShown} onSwitch={showTalkingFace} />
  );
}
