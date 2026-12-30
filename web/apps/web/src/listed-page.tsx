// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  attentionPageOrder,
  attentionPageRoute,
  itemCountOf,
  type AttentionPageKey,
} from "./attention-pages.ts";
import { ButtonByRole } from "./button-by-role.tsx";
import { dangerousMark } from "./focus-navigation.ts";
import { RowArrowIcon, WarningIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { useNeedsAttention } from "./needs-attention-read.ts";
import { useAttentionCount } from "./attention-count.ts";
import type { Route } from "./router.ts";
import { isUpdateKnown } from "./update.tsx";
import { useUpdate } from "./update-hooks.ts";

/** One of the pages a frame's list names, Admin's or Manage's (listed-pages-frame.tsx), as the list draws it. */
interface ListedPageTold {
  readonly route: Route;
  /** Its name in the catalogue's words. */
  readonly name: string;
  /** Whether it is an admin's, which Overview's pages and Update can be. */
  readonly isAdmins: boolean;
  readonly isCurrent: boolean;
}

/**
 * The pages of Overview's that a place marks, where things can need the admin on it (D538 §12):
 * only an admin's. Libraries marks Titles to check's too, Needs a match being beneath it (D832).
 */
function attentionPagesOf(route: Route, isAdmins: boolean): readonly AttentionPageKey[] {
  if (!isAdmins) {
    return [];
  }
  if (route.screen === "libraries") {
    return ["titlesToCheck", "librarySetup"];
  }
  return attentionPageOrder.filter((page) => attentionPageRoute[page].screen === route.screen);
}

/**
 * One of the pages a frame's list names (D722 §9): a row of the list by its name, marked the page
 * shown as a row of the navigation's panel is. Update carries its pill while an update waits
 * (UpdatePlace); any other where things can need the admin, the warning's icon (MarkedPlace).
 */
export function ListedPage(props: ListedPageTold): JSX.Element {
  const { route, name, isCurrent } = props;
  if (props.isAdmins && route.screen === "update") {
    return <UpdatePlace route={route} name={name} isCurrent={isCurrent} />;
  }
  if (props.isAdmins && route.screen === "overview") {
    return <AttentionPlace route={route} name={name} isCurrent={isCurrent} />;
  }
  const pages = attentionPagesOf(route, props.isAdmins);
  return pages.length === 0 ? (
    <ListedPageRow does={{ to: route, isCurrent }} name={name} />
  ) : (
    <MarkedPlace route={route} name={name} isCurrent={isCurrent} pages={pages} />
  );
}

/** Where a row of the list leads: a page of the app, or a page elsewhere, opened in a tab of its own. */
type ListedPageRowDoes =
  | { readonly to: Route; readonly isCurrent: boolean }
  | { readonly outside: string }
  | { readonly onChoose: () => void; readonly isDangerous?: boolean };

/**
 * A row of a frame's list: its name, what marks it, and the arrow a phone's list ends each row with
 * (listed-pages-frame.css shows it where the list stands alone).
 */
export function ListedPageRow(props: {
  readonly does: ListedPageRowDoes;
  readonly name: string;
  /** What a screen reader hears in place of its name and marks. */
  readonly spoken?: string | undefined;
  /** What marks it, after its name. */
  readonly children?: ReactNode;
}): JSX.Element {
  const { does } = props;
  const content = (
    <>
      <span className="listed-pages__row-name">{props.name}</span>
      {props.children}
      <span className="listed-pages__row-arrow">
        <RowArrowIcon direction="on" />
      </span>
    </>
  );
  if ("onChoose" in does) {
    return (
      <li>
        <ButtonByRole
          className="listed-pages__row"
          onClick={does.onChoose}
          {...(does.isDangerous === true ? dangerousMark : {})}
        >
          {content}
        </ButtonByRole>
      </li>
    );
  }
  if ("outside" in does) {
    return (
      <li>
        <a
          href={does.outside}
          className="listed-pages__row"
          target="_blank"
          rel="noreferrer noopener"
        >
          {content}
        </a>
      </li>
    );
  }
  return (
    <li>
      <Link
        to={does.to}
        className={
          does.isCurrent ? "listed-pages__row listed-pages__row--current" : "listed-pages__row"
        }
        isCurrent={does.isCurrent}
        label={props.spoken}
      >
        {content}
      </Link>
    </li>
  );
}

/**
 * An admin's place things can need them on, marked while any does (D538 §12): the warning icon
 * after its name, and ", needs attention" after it for a screen reader; no number. It reads what
 * the Overview page does, itself: the shell's read carries how many things need the admin,
 * not by page (D723 §5).
 */
function MarkedPlace(
  props: Omit<ListedPageTold, "isAdmins"> & { readonly pages: readonly AttentionPageKey[] },
): JSX.Element {
  const { t } = useTranslation();
  const [counts] = useNeedsAttention();
  const isNeeded =
    counts.state === "loaded" &&
    props.pages.some((page) => itemCountOf(counts.value.pages, page) > 0);
  return (
    <ListedPageRow
      does={{ to: props.route, isCurrent: props.isCurrent }}
      name={props.name}
      spoken={isNeeded ? t("attention.needsAttention", { name: props.name }) : undefined}
    >
      {isNeeded ? (
        <span className="listed-pages__mark">
          <WarningIcon />
        </span>
      ) : null}
    </ListedPageRow>
  );
}

/**
 * Overview in Server's list, its first row, and Server in a phone's You (own-frame.tsx): while
 * things need the admin it carries how many in a pill, and says so to a screen reader as Server's
 * item on the rail does (the owner, 2026-12-16). The count is the shell's (useAttentionCount).
 */
export function AttentionPlace(props: Omit<ListedPageTold, "isAdmins">): JSX.Element {
  const { t } = useTranslation();
  const count = useAttentionCount(true);
  const said = count === 1 ? t("nav.attentionCountOne") : t("nav.attentionCount", { count });
  return (
    <ListedPageRow
      does={{ to: props.route, isCurrent: props.isCurrent }}
      name={props.name}
      spoken={
        count > 0 ? t("nav.menuWithAttention", { does: props.name, attention: said }) : undefined
      }
    >
      {count > 0 ? (
        <span className="listed-pages__pill listed-pages__pill--attention">{count}</span>
      ) : null}
    </ListedPageRow>
  );
}

/**
 * Update in the list (D722 §9, D462 §8): while an update waits it carries the "Update" pill, the
 * one mark of it outside what needs attention, and says so to a screen reader; no warning's icon
 * beside the pill.
 */
function UpdatePlace(props: Omit<ListedPageTold, "isAdmins">): JSX.Element {
  const { t } = useTranslation();
  const update = useUpdate(true);
  const isKnown = isUpdateKnown(update.state === "loaded" ? update.value : undefined);
  return (
    <ListedPageRow
      does={{ to: props.route, isCurrent: props.isCurrent }}
      name={props.name}
      spoken={isKnown ? t("nav.updateWaits", { name: props.name }) : undefined}
    >
      {isKnown ? <span className="listed-pages__pill">{t("nav.updatePill")}</span> : null}
    </ListedPageRow>
  );
}
