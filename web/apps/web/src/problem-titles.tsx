// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { AttentionItem } from "./attention-pages.ts";
import { WarningIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import type { NeedsAttentionCounts } from "./needs-attention-read.ts";

/** The most titles of a kind named; above it, the kind's count line alone says them (D831 §8). */
const mostNamed = 5;

/** Whether a kind's titles are named, each once, instead of counted (D831 §8). */
function isNamed(count: number, listed: readonly unknown[]): boolean {
  return listed.length > 0 && count <= mostNamed;
}

/**
 * Titles to check's lines but the count line of a kind whose titles are named: a title is said
 * once (D831 §8).
 */
export function unnamedItems(
  value: NeedsAttentionCounts,
  items: readonly AttentionItem[],
): readonly AttentionItem[] {
  const isEachSeriesNamed = isNamed(value.seriesReadWronglyCount, value.seriesReadWrongly ?? []);
  const isEachFilmNamed = isNamed(value.filmsWithoutSoundCount, value.filmsWithoutSound ?? []);
  return items.filter(
    (item) =>
      !(item.kind === "seriesReadWrongly" && isEachSeriesNamed) &&
      !(item.kind === "filmsWithoutSound" && isEachFilmNamed),
  );
}

/**
 * The series likely read wrongly (D306 §6) and the films without sound (the owner, 2026-11-02),
 * each by name, leading to its page, while there are at most five of the kind; above that, the
 * kind's count line alone says them (D831 §8, amending D432 §5). Titles to check's own lines,
 * after its counts.
 */
export function ProblemTitles(props: { readonly value: NeedsAttentionCounts }): JSX.Element {
  const { t } = useTranslation();
  const { value } = props;
  const readWrongly = value.seriesReadWrongly ?? [];
  const withoutSound = value.filmsWithoutSound ?? [];
  return (
    <>
      {isNamed(value.seriesReadWronglyCount, readWrongly)
        ? readWrongly.map((series) => (
            <li key={`series-${String(series.seriesId)}`}>
              <WarningIcon />{" "}
              <Link to={{ screen: "series-page", collectionId: series.seriesId }}>
                {series.name}
              </Link>
              {t("needsAttention.seriesReadWrongly", { count: series.unplacedCount })}
            </li>
          ))
        : null}
      {isNamed(value.filmsWithoutSoundCount, withoutSound)
        ? withoutSound.map((film) => (
            <li key={`film-${String(film.itemId)}`}>
              <WarningIcon /> <Link to={{ screen: "title", itemId: film.itemId }}>{film.name}</Link>
              {t("needsAttention.filmWithoutSound")}
            </li>
          ))
        : null}
    </>
  );
}
