// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { attentionLine } from "./attention-lines.ts";
import { AttentionList } from "./attention-list.tsx";
import {
  attentionPageName,
  attentionPageOrder,
  attentionPageRoute,
  itemsOf,
  type AttentionItem,
  type AttentionPageKey,
} from "./attention-pages.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { WarningIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { useNeedsAttention, type NeedsAttentionCounts } from "./needs-attention-read.ts";
import { Page } from "./page.tsx";
import { Section } from "./section.tsx";
import { Loaded } from "./loaded.tsx";
import { StatusNote } from "./status-note.tsx";
import type { Resource } from "./use-resource.ts";
import { reportedKinds, UnknownFailures } from "./unknown-failures.tsx";
import { useUnknownFailures, type UnknownFailuresReport } from "./unknown-failures-read.ts";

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
function unnamedItems(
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
function ProblemTitles(props: { readonly value: NeedsAttentionCounts }): JSX.Element {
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

/**
 * One page's section: its name with the warning icon, the way to it, then its lines, which are the
 * page's arrival: focus goes to the first section's first line as the page opens, and as Back
 * returns to it once the line that had focus is gone (input-layer-run.ts startOnEntry).
 */
function PageSection(props: {
  readonly page: AttentionPageKey;
  readonly value: NeedsAttentionCounts;
  readonly unknownFailures: Resource<UnknownFailuresReport | undefined>;
}): JSX.Element {
  const { t } = useTranslation();
  const name = t(`nav.${attentionPageName[props.page]}`);
  return (
    <Section
      heading={name}
      mark="warning"
      actions={
        <Link to={attentionPageRoute[props.page]}>{t("attention.goTo", { page: name })}</Link>
      }
    >
      <div {...arrivalMark}>
        <AttentionList
          items={
            props.page === "titlesToCheck"
              ? unnamedItems(props.value, itemsOf(props.value.pages, props.page))
              : itemsOf(props.value.pages, props.page)
          }
        >
          {props.page === "titlesToCheck" ? <ProblemTitles value={props.value} /> : null}
        </AttentionList>
        {props.page === "system" ? <UnknownFailures report={props.unknownFailures} /> : null}
      </div>
    </Section>
  );
}

/**
 * The pages something needs the admin on, in the menu's order: those with an item of a kind this app
 * knows, and System's while failures of unknown cause are reported too.
 */
function pagesNeeding(
  value: NeedsAttentionCounts,
  unknownFailures: Resource<UnknownFailuresReport | undefined>,
  isKnown: (item: AttentionItem) => boolean,
): readonly AttentionPageKey[] {
  return attentionPageOrder.filter(
    (page) =>
      itemsOf(value.pages, page).some(isKnown) ||
      (page === "system" && reportedKinds(unknownFailures).length > 0),
  );
}

/**
 * Everything that needs the admin, in one place, which the status tray's warning sign leads to
 * (D280), by the page it is fixed on (D538 §12): one section to a page, in the menu's order, its
 * name and the way to it, then one line to each thing, a link to the exact place, the problems
 * first; the failures of unknown cause in full in System's (D511 §6). With nothing, it says so.
 */
export function NeedsAttention(): JSX.Element {
  const { t, i18n } = useTranslation();
  // The tray's answer shows at once, read again behind it (D478).
  const [counts] = useNeedsAttention();
  const unknownFailures = useUnknownFailures();
  return (
    <Page heading={t("needsAttention.heading")} job={t("attention.job")}>
      <Loaded
        resource={counts}
        render={(value) => {
          const pages = pagesNeeding(
            value,
            unknownFailures,
            (item) => attentionLine(t, item, i18n.language) !== undefined,
          );
          return pages.length === 0 ? (
            <StatusNote told={{ kind: "success", text: t("needsAttention.nothing") }} />
          ) : (
            <>
              {pages.map((page) => (
                <PageSection
                  key={page}
                  page={page}
                  value={value}
                  unknownFailures={unknownFailures}
                />
              ))}
            </>
          );
        }}
      />
    </Page>
  );
}
