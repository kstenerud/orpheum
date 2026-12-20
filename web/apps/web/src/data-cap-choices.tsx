// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import {
  deviceDataCaps,
  gbPerHourOf,
  isWithinCap,
  rungUnderCap,
  type DataCaps,
} from "./data-cap.ts";
import { ListOption, ListSubmenu } from "./list-box.tsx";
import { useCapNow, useOfferedRungs } from "./quality-choices.ts";

/**
 * ⚙'s Quality (D538 §10), a submenu (D490) of the device's data use (D488): its entry names the cap,
 * for the network the device is on where its browser says which, and what it plays, "Quality on
 * Wi-Fi: 0.6 GB per hour · 720p ›", the height the film plays at where given, "· limited network"
 * after it on a limited one, "Quality: Automatic · 720p · limited network ›" (R63); its list
 * Automatic, no cap, then one choice per rung the core offers the film, highest first, each its
 * video's and sound's GB per hour, the film's own picture among them (D491), the one the cap plays
 * marked; then This network is limited, the device's switch, which plays by the limited network's
 * cap, the mobile one (D754 §5); then what follows them (children). A cap chosen is kept for the
 * network and the films after, as Data use's always was. Nothing while the film plays its own file,
 * which offers no rungs: a cap is chosen on a film on its ladder.
 */
export function QualityChoices(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly caps?: DataCaps | undefined;
  /** What follows the rungs: the original's entry, where the page offers it. */
  readonly children?: ReactNode;
  /**
   * Whether children show, so Quality is offered before the film's rungs are known, or where they
   * never come: the original stays a way out of a ladder that will not load.
   */
  readonly isChildShown?: boolean;
  /** The height the film's ladder plays at now, which the row names ("· 720p"); none where unknown. */
  readonly height?: number | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const caps = props.caps ?? deviceDataCaps();
  const told = useOfferedRungs(props.videoRef);
  const { kind, capKbps, isMarkedLimited } = useCapNow(caps);
  const rungs = told ?? [];
  if (rungs.length === 0 && props.isChildShown !== true) {
    return null;
  }
  const playing = rungUnderCap(rungs, capKbps);
  const perHourOf = (rung: number): string =>
    t("play.quality.perHour", { gb: gbPerHourOf(rung).toFixed(1) });
  const chosen = playing === undefined ? t("play.quality.automatic") : perHourOf(playing);
  const value =
    props.height === undefined
      ? chosen
      : t("play.quality.atHeight", { value: chosen, height: props.height });
  return (
    <ListSubmenu
      // Said limited, the network is named by that, not as mobile data it may not be.
      name={t(`play.quality.heading.${isMarkedLimited ? "unknown" : kind}`)}
      value={kind === "mobile" ? t("play.quality.onLimited", { value }) : value}
    >
      <ListOption
        isCurrent={playing === undefined}
        onChoose={() => {
          caps.choose(undefined);
        }}
      >
        {t("play.quality.automatic")}
      </ListOption>
      {[...rungs].reverse().map((rung) => (
        <ListOption
          key={rung}
          isCurrent={rung === playing}
          onChoose={() => {
            caps.choose(rung);
          }}
        >
          {perHourOf(rung)}
        </ListOption>
      ))}
      <ListOption
        isCurrent={isMarkedLimited}
        onChoose={() => {
          caps.markLimited(!isMarkedLimited);
        }}
      >
        {t("play.quality.networkLimited")}
      </ListOption>
      {props.children}
    </ListSubmenu>
  );
}

/**
 * Whether this device's cap now lets a film's own file of fileKbps play (isWithinCap): the original is
 * offered only then (D488 §4, D491).
 */
export function useIsWithinCap(fileKbps: number, caps: DataCaps = deviceDataCaps()): boolean {
  return isWithinCap(fileKbps, useCapNow(caps).capKbps);
}
