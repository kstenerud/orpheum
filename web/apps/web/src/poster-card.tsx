// SPDX-License-Identifier: MPL-2.0

import "./poster-card.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useCardMenu, useCardPlace } from "./card-menu-hint.ts";
import { tabOnlyAttribute } from "./focus-engine.ts";
import { Link } from "./link.tsx";
import { MoreActions } from "./more-actions.tsx";
import type { MoreAction } from "./more-actions-model.ts";
import { Poster } from "./poster.tsx";
import type { Route } from "./router.ts";

/** What a card's "…" holds (D597): its name, by the card's, and its actions. */
export interface CardMore {
  /** The "…"'s name, by the card's: "More for …". */
  readonly label: string;
  readonly actions: readonly MoreAction[];
}

/**
 * One poster as every list shows it, the grid's, Continue Watching's and the home page's rows alike
 * (the owner, 2026-10-25: "make all poster views the same. Regardless of where they are, they show
 * the icon tray and the play status if mid-play. Then they all react the same way, fill in the same
 * way"): the poster, its name and the lines under it, a link to where it leads, the status cues'
 * tray over its top-right corner, and how far in it is watched as a bar along its bottom; and what a
 * list may add, Continue Watching's "…" holding its Hide. Its size is the list's: a grid's column,
 * a row's --poster-width.
 *
 * Its "…" (D597) opens by a long press of OK on the card (useCardHold), and by the Menu key or
 * Shift+F10. Where a pointer or a finger presses it is a badge over the poster's top trailing
 * corner, a real button Tab and a screen reader reach, the cues' tray under it; where a remote's
 * arrows move focus it is not drawn and no stop, so the first Down from Home's banner lands on the
 * poster, the link says it has a menu and its keys, and a focused card shows "Hold OK for more" the
 * first few times (card-menu-hint.ts).
 */
export function PosterCard(props: {
  readonly to: Route;
  readonly posterSha256: string | undefined;
  /** A film's or series' still, shown in the top of its poster's place while it has no poster (D362). */
  readonly noPosterStillSha256?: string | undefined;
  /**
   * Its art in place of the portrait poster made from posterSha256: an other video's 16:9 tile
   * (D349 §9.1), whose own Still already shows a named blank where it has none.
   */
  readonly art?: ReactNode;
  /** Whether that art stands centred in a poster's height: a still in a row with a poster (D495 §4). */
  readonly isArtInPosterHeight?: boolean;
  readonly name: string;
  /** The lines under the name: a year, a file's name, why it cannot play now. */
  readonly details?: ReactNode;
  /** How far in it is watched, a whole percent, as a bar along the poster's bottom. */
  readonly progress?: { readonly percent: number; readonly label: string } | undefined;
  /** Shown faded: one that cannot play now. */
  readonly isDimmed?: boolean;
  /** The status cues' tray, over the poster's top-right corner (StatusTray). */
  readonly cues?: ReactNode;
  /** What may be done with it beside opening it, behind its "…": Continue Watching's Hide (D597). */
  readonly more?: CardMore | undefined;
  /** Watches the item, for a list that loads more as its end comes into view. */
  readonly watch?: ((element: Element | null) => void) | undefined;
  /** Whether it leads to the view shown now: a series' season in its row (D379). */
  readonly isCurrent?: boolean;
  /** Whether following it replaces the history's entry: a view of the same page (D367 §9). */
  readonly isReplacing?: boolean;
}): JSX.Element {
  const { to, posterSha256, noPosterStillSha256, art, name, details, progress, isDimmed } = props;
  const { cardRef, placeRef } = useCardPlace(props.watch);
  const menu = useCardMenu(cardRef, props.more !== undefined && props.more.actions.length > 0);
  return (
    <li ref={placeRef} className="poster-card">
      <Link
        to={to}
        className={linkClassOf(isDimmed === true)}
        isCurrent={props.isCurrent === true}
        isReplacing={props.isReplacing === true}
        menu={menu.linkSays}
      >
        <span className={artClassOf(props.isArtInPosterHeight === true)}>
          {art ?? <Poster sourceSha256={posterSha256} stillSha256={noPosterStillSha256} isTile />}
          {progress === undefined ? null : (
            <progress value={progress.percent} max={100} aria-label={progress.label} />
          )}
          {menu.isHintShown ? <CardMenuHint /> : null}
        </span>
        <span className="poster-card__name">{name}</span>
        {details}
      </Link>
      {props.more === undefined || props.more.actions.length === 0 ? null : (
        <span className="poster-card__more-place" {...{ [tabOnlyAttribute]: "" }}>
          <MoreActions
            label={props.more.label}
            className={menu.moreClass}
            actions={props.more.actions}
          />
        </span>
      )}
      {props.cues}
    </li>
  );
}

/**
 * A poster card that leads nowhere, drawn as PosterCard draws one, art, name and lines under it, at
 * the list's --poster-width: This device's examples of a poster size (D838 K76).
 */
export function ExamplePosterCard(props: {
  readonly art: ReactNode;
  readonly name: string;
  readonly details: ReactNode;
}): JSX.Element {
  return (
    <li className="poster-card">
      <span className="poster-card__link">
        <span className="poster-card__art">{props.art}</span>
        <span className="poster-card__name">{props.name}</span>
        {props.details}
      </span>
    </li>
  );
}

/** "Hold OK for more" (D597 §4), at the foot of the art: for the eye, the link names the menu. */
function CardMenuHint(): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="poster-card__hint" aria-hidden="true">
      {t("posterCard.holdForMore")}
    </span>
  );
}

/** One line under a poster's name, quieter than it: a year, a file, why it cannot play now. */
export function PosterDetail(props: {
  readonly children: ReactNode;
  readonly title?: string | undefined;
}): JSX.Element {
  return (
    <span className="poster-card__detail" title={props.title}>
      {props.children}
    </span>
  );
}

/** The class of a card's link: faded for one that cannot play now. */
function linkClassOf(isDimmed: boolean): string {
  return isDimmed ? "poster-card__link poster-card__link--dimmed" : "poster-card__link";
}

/** The class of a card's art: in a poster's height, a still in a row with a poster (D495 §4). */
function artClassOf(isInPosterHeight: boolean): string {
  return isInPosterHeight ? "poster-card__art poster-card__art--poster-height" : "poster-card__art";
}
