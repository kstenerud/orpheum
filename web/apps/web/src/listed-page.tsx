// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  attentionPageOrder,
  attentionPageRoute,
  itemCountOf,
  type AttentionPageKey,
} from "./attention-pages.ts";
import { ButtonByRole } from "./button-by-role.tsx";
import { RowArrowIcon, WarningIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { useNeedsAttention } from "./needs-attention-read.ts";
import type { Route } from "./router.ts";
import { useShellPart } from "./shell-read.ts";
import { isUpdateKnown, useUpdate } from "./update.tsx";

/** One of the pages a frame's list names, Admin's or Manage's (listed-pages-frame.tsx), as the list draws it. */
interface ListedPageTold {
  readonly route: Route;
  /** Its name in the catalogue's words. */
  readonly name: string;
  /** Whether it is an admin's, which Needs attention's pages and Update can be. */
  readonly isAdmins: boolean;
  readonly isCurrent: boolean;
}

/**
 * The page of Needs attention's a place is, where things can need the admin on it (D538 §12): only
 * an admin's.
 */
function attentionPageOf(route: Route, isAdmins: boolean): AttentionPageKey | undefined {
  if (!isAdmins) {
    return undefined;
  }
  return attentionPageOrder.find((page) => attentionPageRoute[page].screen === route.screen);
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
  const page = attentionPageOf(route, props.isAdmins);
  return page === undefined ? (
    <ListedPageRow does={{ to: route, isCurrent }} name={name} />
  ) : (
    <MarkedPlace route={route} name={name} isCurrent={isCurrent} page={page} />
  );
}

/** Where a row of the list leads: a page of the app, or a page elsewhere, opened in a tab of its own. */
type ListedPageRowDoes =
  | { readonly to: Route; readonly isCurrent: boolean }
  | { readonly outside: string }
  | { readonly onChoose: () => void };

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
        <ButtonByRole className="listed-pages__row" onClick={does.onChoose}>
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
 * the navigation's Attention does, which the shell's read says first (D476).
 */
function MarkedPlace(
  props: Omit<ListedPageTold, "isAdmins"> & { readonly page: AttentionPageKey },
): JSX.Element {
  const { t } = useTranslation();
  const [counts] = useNeedsAttention({
    given: useShellPart((shell) => shell.needsAttention),
  });
  const isNeeded = counts.state === "loaded" && itemCountOf(counts.value.pages, props.page) > 0;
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
