// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of data-cap-choices.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import type { OfferedRung } from "@orpheum/player";
import { useTranslation } from "react-i18next";
import { deviceDataCaps, gbPerHourOf, isWithinCap, type DataCaps } from "./data-cap.ts";
import { useCapNow } from "./quality-choices.ts";

/** How a rung's row is said, its height first where its playlist gives one ("1080p · 0.9 GB per hour", D774 §5). */
export function useRungWords(): (rung: OfferedRung) => string {
  const { t } = useTranslation();
  return (rung: OfferedRung): string => {
    const perHour = t("play.quality.perHour", { gb: gbPerHourOf(rung.kbps).toFixed(1) });
    return rung.height === undefined
      ? perHour
      : t("play.quality.rung", { height: rung.height, perHour });
  };
}

/**
 * Whether the cap now lets a film's own file of fileKbps play (isWithinCap): the original is offered
 * only then (D488 §4, D491).
 */
export function useIsWithinCap(fileKbps: number, caps: DataCaps = deviceDataCaps()): boolean {
  return isWithinCap(fileKbps, useCapNow(caps).capKbps);
}
