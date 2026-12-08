// SPDX-License-Identifier: MPL-2.0

import "./end-of-list.css";

import { useRef, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useEndAskedWhenNear } from "./asked-when-near.ts";
import { stillLoadingMark } from "./focus-navigation.ts";

/**
 * The end of a list that has more: it asks for more as it nears the view, which a remote's or a
 * keyboard's focus moving down brings it into, and says so while more loads. It holds no button: a
 * "Show more" that loaded more unpressed confused, and on a remote focus left on it was lost when
 * more came, the next press jumping to the page's top (the owner, Fire TV, 2026-10-25).
 *
 * It asks while still aheadOfView below the screen, and again once a page has come while it is still
 * that near: asked only as it came into view, the next page was asked for on a TV's last row, and Down
 * from that row, finding nothing below in the grid until the page came, left it for the alphabet
 * rail beside it (the Fire TV's trace, 2026-11-11: Down from the 55th of 60 films took focus to "Y").
 */
export function EndOfList(props: {
  readonly onMore: () => void;
  readonly isLoadingMore: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const endRef = useRef<HTMLDivElement>(null);
  useEndAskedWhenNear(endRef, props.onMore, props.isLoadingMore);
  return (
    <div ref={endRef} className="end-of-list">
      <output {...(props.isLoadingMore ? stillLoadingMark : {})}>
        {props.isLoadingMore ? t("common.loading") : ""}
      </output>
    </div>
  );
}
