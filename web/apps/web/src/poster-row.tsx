// SPDX-License-Identifier: MPL-2.0

import "./poster-row.css";

import { useRef, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { posterRowAttribute } from "./focus-containers.ts";
import { rowHeadingAttribute } from "./focus-engine.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { IconButton } from "./icon-button.tsx";
import { useLayout } from "./layout-decision.ts";
import { RowArrowIcon } from "./icons.tsx";
import {
  noEnds,
  scrollRowAPage,
  useRowEnds,
  type RowDirection,
  type RowEnds,
} from "./poster-row-ends.ts";
import { useRovingTabStop } from "./roving-tab-stop.ts";

/**
 * A row of posters that scrolls sideways (Home's rows, a series' seasons), the one way to draw one:
 * the list a remote moves along by Left and Right (data-focus-container), scrolling it, and Tab
 * enters and leaves in one step (useRovingTabStop); and, for a mouse with no sideways wheel, an
 * arrow at each end where there is more that way (the owner, 2026-11-04). The arrows show only on a device whose pointer hovers and is fine, while the
 * pointer is over the row or focus is in it (poster-row.css); they are out of Tab's order and a
 * remote's (IconButton's isPointerOnly), so a phone and a television are as they were. On every
 * device, each end with more beyond it fades out, the focused poster always clear of the fade
 * (poster-row.css; D189). listRef, given, is the list's, for a row that scrolls itself to a poster (SeasonRow).
 */
export function PosterRow(props: {
  readonly className?: string | undefined;
  /** The list's name, where no heading names it. */
  readonly label?: string | undefined;
  /**
   * The id of the heading over the row, where one names it: moving up to the row shows the heading
   * with it, clear of the banner (rowHeadingAttribute).
   */
  readonly headingId?: string | undefined;
  readonly listRef?: RefObject<HTMLUListElement | null> | undefined;
  /** Whether its first poster is where focus goes as its page opens (focus-navigation.ts). */
  readonly isArrival?: boolean | undefined;
  /** The posters, each an `li`. */
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const ownRef = useRef<HTMLUListElement>(null);
  const listRef = props.listRef ?? ownRef;
  const ends = useRowEnds(listRef);
  const arrows = useLayout().input === "mouse" ? ends : noEnds;
  useRovingTabStop(listRef);
  const scroll = (direction: RowDirection): void => {
    scrollRowAPage(listRef, direction);
  };
  return (
    <div className="poster-row__frame">
      <ul
        ref={listRef}
        className={rowClassOf(ends, props.className)}
        aria-label={props.label}
        data-focus-container=""
        {...{ [posterRowAttribute]: "" }}
        {...(props.isArrival === true ? arrivalMark : {})}
        {...(props.headingId === undefined ? {} : { [rowHeadingAttribute]: props.headingId })}
      >
        {props.children}
      </ul>
      {arrows.hasMoreBack ? (
        <span className="poster-row__arrow poster-row__arrow--back">
          <IconButton
            label={t("posterRow.scrollBack")}
            icon={<RowArrowIcon direction="back" />}
            isPointerOnly
            onClick={() => {
              scroll("back");
            }}
          />
        </span>
      ) : null}
      {arrows.hasMoreOn ? (
        <span className="poster-row__arrow poster-row__arrow--on">
          <IconButton
            label={t("posterRow.scrollOn")}
            icon={<RowArrowIcon direction="on" />}
            isPointerOnly
            onClick={() => {
              scroll("on");
            }}
          />
        </span>
      ) : null}
    </div>
  );
}

/**
 * The list's classes: an edge fade at each end it has more beyond (poster-row.css; the owner,
 * 2026-11-11: "Let's try it and see"), and the row's own.
 */
function rowClassOf(ends: RowEnds, own: string | undefined): string {
  return [
    "poster-row",
    ends.hasMoreBack ? "poster-row--more-back" : undefined,
    ends.hasMoreOn ? "poster-row--more-on" : undefined,
    own,
  ]
    .filter((name) => name !== undefined)
    .join(" ");
}
