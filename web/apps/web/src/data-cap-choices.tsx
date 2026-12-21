// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { OfferedRung } from "@orpheum/player";
import type { JSX, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import {
  deviceDataCaps,
  gbPerHourOf,
  isWithinCap,
  rungUnderCap,
  type DataCaps,
} from "./data-cap.ts";
import { ListNote, ListOption, ListSubmenu } from "./list-box.tsx";
import { type CapNow, useCapNow, useOfferedRungs } from "./quality-choices.ts";

/**
 * ⚙'s Quality (D538 §10), a submenu (D490) of the person's quality for limited networks (D769): its
 * entry says what plays and why, "Quality: 0.6 GB per hour · 720p · limited network ›", the height
 * the film plays at where given, "Automatic" on an unlimited network, which plays with no cap (R63);
 * its list, under "On limited networks", Automatic, no limit, then one choice per rung the core
 * offers the film, highest first, each its picture's height with its video's and sound's GB per
 * hour, "1080p · 0.9 GB per hour", and of two that say the same one row (rowsOf, D774 §5), the
 * film's own picture among them (D491), the one the person's quality plays marked; then This network is limited, the
 * person's override either way (D769 §2), and where the core remembers their word for this network,
 * "Remembered for this network · Forget" (D769 §3); then what follows them (children). The quality
 * chosen is the person's, on every device of theirs and the films after. Nothing while the film
 * plays its own file, which offers no rungs: a quality is chosen on a film on its ladder.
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
  const now = useCapNow(caps);
  const rungs = (told ?? []).map((rung) => rung.kbps);
  const { rungWordsOf, value } = useQualityEntry(rungs, now, props.height);
  if (rungs.length === 0 && props.isChildShown !== true) {
    return null;
  }
  const rows = rowsOf(told ?? [], rungUnderCap(rungs, now.limitedKbps), rungWordsOf);
  return (
    <ListSubmenu name={t("play.quality.heading")} value={value}>
      <ListNote>{t("play.quality.onLimitedNetworks")}</ListNote>
      <ListOption
        isCurrent={!rows.some((row) => row.isCurrent)}
        onChoose={() => {
          caps.choose(undefined);
        }}
      >
        {t("play.quality.automatic")}
      </ListOption>
      {rows.map((row) => (
        <ListOption
          key={row.words}
          isCurrent={row.isCurrent}
          onChoose={() => {
            caps.choose(row.kbps);
          }}
        >
          {row.words}
        </ListOption>
      ))}
      <ListOption
        isCurrent={now.isLimited}
        onChoose={() => {
          caps.markLimited(!now.isLimited);
        }}
      >
        {t("play.quality.networkLimited")}
      </ListOption>
      {now.isRemembered ? (
        <ListOption
          onChoose={() => {
            caps.markLimited(false);
          }}
        >
          {t("play.quality.remembered")}
        </ListOption>
      ) : null}
      {props.children}
    </ListSubmenu>
  );
}

/** One of Quality's rows: what it says, the rung it chooses, and whether the person's quality plays it. */
interface QualityRow {
  readonly words: string;
  readonly kbps: number;
  readonly isCurrent: boolean;
}

/**
 * Quality's rows of rungs, highest first, each said by wordsOf (its height with its GB per hour,
 * D774 §5): of rungs that say the same, one row, choosing the highest of them, and marked where
 * chosen is any of them.
 */
function rowsOf(
  rungs: readonly OfferedRung[],
  chosen: number | undefined,
  wordsOf: (rung: OfferedRung) => string,
): readonly QualityRow[] {
  const rows: QualityRow[] = [];
  for (const rung of [...rungs].reverse()) {
    const words = wordsOf(rung);
    const index = rows.findIndex((row) => row.words === words);
    const alike = rows[index];
    if (alike === undefined) {
      rows.push({ words, kbps: rung.kbps, isCurrent: rung.kbps === chosen });
    } else if (rung.kbps === chosen) {
      rows[index] = { ...alike, isCurrent: true };
    }
  }
  return rows;
}

/**
 * Quality's entry: what plays among rungs under the cap now, Automatic where nothing caps it, with
 * the height where given, and "· limited network" where the network is (R63); and how a rung's row
 * is said, its height first where its playlist gives one ("1080p · 0.9 GB per hour", D774 §5).
 */
function useQualityEntry(
  rungs: readonly number[],
  now: CapNow,
  height: number | undefined,
): { readonly rungWordsOf: (rung: OfferedRung) => string; readonly value: string } {
  const { t } = useTranslation();
  const perHourOf = (rung: number): string =>
    t("play.quality.perHour", { gb: gbPerHourOf(rung).toFixed(1) });
  const rungWordsOf = (rung: OfferedRung): string =>
    rung.height === undefined
      ? perHourOf(rung.kbps)
      : t("play.quality.rung", { height: rung.height, perHour: perHourOf(rung.kbps) });
  const playing = rungUnderCap(rungs, now.capKbps);
  const said = playing === undefined ? t("play.quality.automatic") : perHourOf(playing);
  const value = height === undefined ? said : t("play.quality.atHeight", { value: said, height });
  return { rungWordsOf, value: now.isLimited ? t("play.quality.onLimited", { value }) : value };
}

/**
 * Whether the cap now lets a film's own file of fileKbps play (isWithinCap): the original is offered
 * only then (D488 §4, D491).
 */
export function useIsWithinCap(fileKbps: number, caps: DataCaps = deviceDataCaps()): boolean {
  return isWithinCap(fileKbps, useCapNow(caps).capKbps);
}
