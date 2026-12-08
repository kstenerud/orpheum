// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { CentreNote } from "./centre-note.tsx";
import { Pill } from "./pill.tsx";

/**
 * The line over a film the browser would not start (useStartRefused), saying why the picture stands
 * still and what starts it, drawn only then: a centre Pill, a status a screen reader says as it
 * shows (standards/ui.md, over the film).
 */
export function StartRefusedShown(props: { readonly isShown: boolean }): JSX.Element | null {
  const { t } = useTranslation();
  return props.isShown ? (
    <CentreNote className="player-overlay-refused">
      <Pill>{t("playerControls.pressPlayToStart")}</Pill>
    </CentreNote>
  ) : null;
}

/** Whether the browser refused the film's start, for the overlay that drew it from here. */
export { useStartRefused } from "./start-refused.ts";
