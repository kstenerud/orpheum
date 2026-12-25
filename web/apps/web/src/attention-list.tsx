// SPDX-License-Identifier: MPL-2.0

import "./attention-list.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { attentionLine } from "./attention-lines.ts";
import { itemsOf, type AttentionItem, type AttentionPageKey } from "./attention-pages.ts";
import { WarningIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { useNeedsAttention } from "./needs-attention-read.ts";

/**
 * What needs an admin, one line to an item (D538 §12): the problems with the warning icon, then the
 * lines of the caller's own, then the notices, each line a link to the exact place it is fixed at. An
 * item of a kind this app does not know is skipped (D432 §2). Overview lists everything so in one
 * list (K11), and each page's Needs you its own.
 */
export function AttentionList(props: {
  readonly items: readonly AttentionItem[];
  /** Problem lines of the caller's own, after the items' problems (the titles, by name). */
  readonly children?: ReactNode;
}): JSX.Element {
  return (
    <ul className="attention-list">
      <AttentionLines items={props.items.filter((item) => item.isProblem)} />
      {props.children}
      <AttentionLines items={props.items.filter((item) => !item.isProblem)} />
    </ul>
  );
}

/** Items' lines, each a link to where it is fixed, a problem's with the warning icon. */
function AttentionLines(props: { readonly items: readonly AttentionItem[] }): JSX.Element {
  const { t, i18n } = useTranslation();
  return (
    <>
      {props.items.map((item, index) => {
        const line = attentionLine(t, item, i18n.language);
        if (line === undefined) {
          return null;
        }
        return (
          <li key={`${item.kind}-${String(index)}`}>
            {item.isProblem ? <WarningIcon /> : null} <Link to={line.to}>{line.text}</Link>
          </li>
        );
      })}
    </>
  );
}

/**
 * A page's own items of what needs the admin (D538 §12), as Overview and the menu's
 * marks read them (D478): those of a kind this app knows, none while they are read or failed.
 */
export function usePageAttention(page: AttentionPageKey): readonly AttentionItem[] {
  const { t, i18n } = useTranslation();
  const [counts] = useNeedsAttention();
  if (counts.state !== "loaded") {
    return [];
  }
  return itemsOf(counts.value.pages, page).filter(
    (item) => attentionLine(t, item, i18n.language) !== undefined,
  );
}

/** A page's Needs you (page.tsx): its own items' lines, or undefined while nothing needs the admin. */
export function pageNeedsYou(items: readonly AttentionItem[]): ReactNode {
  return items.length === 0 ? undefined : <AttentionList items={items} />;
}
