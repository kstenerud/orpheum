// SPDX-License-Identifier: MPL-2.0

import "./action-row.css";

import type { JSX, ReactNode } from "react";

/**
 * The buttons that end a form, a dialog or a card, in one order everywhere (standards/ui.md, the
 * parts; D538 §1): the way back first ("Cancel"), then the main action, so focus meets them in that
 * order and the drawn order matches it at every width. Wide, they sit at the row's end, the main
 * one last; narrower than 36rem of their own container, they are a column of full-width buttons, the
 * main one at the bottom, nearest the thumb. Not for a toolbar, nor a page's actions (Page's).
 */
export function ActionRow(props: {
  /** The main action: a submit, or a dangerous action's first ask. */
  readonly main: ReactNode;
  /** The way back, "Cancel", where there is one. */
  readonly secondary?: ReactNode;
}): JSX.Element {
  return (
    <ActionRowFrame>
      {props.secondary}
      {props.main}
    </ActionRowFrame>
  );
}

/**
 * An ActionRow about buttons its caller gives already in its order, the way back then the main
 * action: a dialog's foot (modal-dialog.tsx). The foot had layout rules of its own beside these,
 * and the two drifted apart (the owner, 2026-11-28).
 */
export function ActionRowFrame(props: {
  readonly children: ReactNode;
  /** The element it is: a dialog's foot is its footer. */
  readonly as?: "div" | "footer";
  /** A class of its own beside the row's, as the dialog's foot's, for its padding and its edge. */
  readonly className?: string;
  /** What is said under the buttons, of what pressing them does: the invite's "starts when". */
  readonly note?: ReactNode;
}): JSX.Element {
  const Frame = props.as ?? "div";
  const className = props.className === undefined ? "action-row" : `action-row ${props.className}`;
  return (
    <Frame className={className}>
      <div className="action-row__buttons">{props.children}</div>
      {props.note === undefined ? null : <p className="action-row__note">{props.note}</p>}
    </Frame>
  );
}
