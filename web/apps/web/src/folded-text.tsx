// SPDX-License-Identifier: MPL-2.0

import "./folded-text.css";

import { useId, useLayoutEffect, useRef, useState, type JSX } from "react";

/**
 * A text folded to its first lines, with a button that shows the rest and one that folds it again,
 * offered only where the text runs past the fold, measured as laid out (ui-audit-2026-11-04.md §3).
 * How many lines it keeps is the --folded-lines of what holds it (folded-text.css). The button says
 * whether the text is open (aria-expanded) and names the text it opens (aria-controls). A series'
 * synopsis (title-head.tsx Synopsis) and a file's error (failed-files.tsx) are folded so.
 */
export function FoldedText(props: {
  readonly text: string;
  /** The button's words while the text is folded. */
  readonly more: string;
  /** The button's words while the text is open. */
  readonly less: string;
  /** The text's id, where something else names it; else one of its own. */
  readonly id?: string;
  /** Whether the text keeps its line breaks and spaces, as a block of monospace (an error's account). */
  readonly isPreformatted?: boolean;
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
      {props.isPreformatted === true ? (
        <pre ref={keep} id={id} className={textClassName}>
          {props.text}
        </pre>
      ) : (
        <p ref={keep} id={id} className={textClassName}>
          {props.text}
        </p>
      )}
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

/**
 * Whether the folded text keep is given runs past its fold. Measured as laid out, before the first
 * frame is painted, and again as its width changes: first measured as it was observed, after the
 * first paint, More came a frame late and pushed down what is under it (the late-redraws audit,
 * 2026-11-28).
 */
function useIsPastTheFold(
  text: string,
  isOpen: boolean,
): { readonly keep: (element: HTMLElement | null) => void; readonly isPast: boolean } {
  const ref = useRef<HTMLElement | null>(null);
  const [isPast, setIsPast] = useState(false);
  useLayoutEffect(() => {
    if (ref.current === null || isOpen) {
      return undefined;
    }
    setIsPast(ref.current.scrollHeight > ref.current.clientHeight + 1);
    const element = ref.current;
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const resizes = new ResizeObserver(() => {
      setIsPast(element.scrollHeight > element.clientHeight + 1);
    });
    resizes.observe(element);
    return () => {
      resizes.disconnect();
    };
  }, [text, isOpen]);
  const keep = (element: HTMLElement | null): void => {
    ref.current = element;
  };
  return { keep, isPast };
}
