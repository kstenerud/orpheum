// SPDX-License-Identifier: MPL-2.0

import "./folded-text.css";

import { useId, useState, type JSX } from "react";

import { useIsPastTheFold } from "./past-the-fold.ts";

/**
 * A text folded to its first three lines, with a button that shows the rest and one that folds it
 * again, offered only where the text runs past the fold, measured as laid out (ui-audit-2026-11-04.md
 * §3). The button says whether the text is open (aria-expanded) and names the text it opens
 * (aria-controls). A series' synopsis (title-head.tsx Synopsis) is folded so.
 */
export function FoldedText(props: {
  readonly text: string;
  /** The button's words while the text is folded. */
  readonly more: string;
  /** The button's words while the text is open. */
  readonly less: string;
  /** The text's id, where something else names it; else one of its own. */
  readonly id?: string;
  readonly className?: string;
  readonly moreClassName?: string;
}): JSX.Element {
  const ownId = useId();
  const id = props.id ?? ownId;
  const [isOpen, setIsOpen] = useState(false);
  const { keep, isPast: isFolded } = useIsPastTheFold(props.text, isOpen);
  const textClassName = isOpen ? undefined : "folded-text__folded";
  return (
    <div
      className={props.className === undefined ? "folded-text" : `folded-text ${props.className}`}
    >
      <p ref={keep} id={id} className={textClassName}>
        {props.text}
      </p>
      {isFolded || isOpen ? (
        <button
          type="button"
          className={props.moreClassName}
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => {
            setIsOpen(!isOpen);
          }}
        >
          {isOpen ? props.less : props.more}
        </button>
      ) : null}
    </div>
  );
}
