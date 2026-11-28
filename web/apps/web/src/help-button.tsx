// SPDX-License-Identifier: MPL-2.0

import "./help-button.css";

import type { JSX, ReactNode } from "react";

import { AboutIcon } from "./icons.tsx";
import { PopoverButton } from "./popover.tsx";

/**
 * A button that opens a few sentences at it, the one way to (the owner, 2026-11-28, the UI audit's
 * duplication finding 5): a help button's (HelpButton), a setting's What it is for
 * (setting-info.tsx), a warning sign's what is wrong (warning-sign.tsx). An icon button, ⓘ unless
 * given another, whose press, tap, Enter or a remote's OK opens its note in a pop-up at it
 * (popover.tsx), laid inside the screen by the pop-up's script, never cut by the box it sits in, and
 * closes it again; nothing happens on a hover, which a phone and a television do not have, and
 * nothing is in a `title`. The pop-up closes at Escape, Back, a press outside or the button again,
 * focus going back to the button. The note holds nothing to press: focus is on the pop-up holding
 * it, which a screen reader reads and a keyboard scrolls. Its parts are a few paragraphs, a step
 * apart, no wider than a line is read at (help-button.css's `.help-note`).
 */
export function NoteButton(props: {
  /** The button's accessible name ("About subtitle delay", "What is wrong: …"). */
  readonly buttonLabel: string;
  /** The pop-up's name for a screen reader: what its note is about. */
  readonly label: string;
  /** The button's icon: ⓘ unless another (a warning sign's triangle). */
  readonly icon?: ReactNode;
  /** The button's class: an icon button, its icon in the accent while open, unless another. */
  readonly openerClassName?: string;
  /** A class the note adds to `.help-note` (a warning's edge). */
  readonly noteClassName?: string;
  readonly children: ReactNode;
}): JSX.Element {
  const noteClass =
    props.noteClassName === undefined ? "help-note" : `help-note ${props.noteClassName}`;
  return (
    <PopoverButton
      label={props.label}
      opener={props.icon ?? <AboutIcon />}
      openerClassName={props.openerClassName ?? "icon-button help-button"}
      openerNaming={{ "aria-label": props.buttonLabel }}
      isFromItsTop={false}
    >
      <div className={noteClass}>{props.children}</div>
    </PopoverButton>
  );
}

/**
 * A button that opens a few sentences of help most people do not need (D538, interface rule 3), in
 * NoteButton's pop-up; nothing a person needs to use the control is here: that is visible text.
 * label says what it is about ("About subtitle delay"); help is its paragraph, or its paragraphs,
 * the short words first and more after them.
 */
export function HelpButton(props: {
  readonly label: string;
  readonly help: string | readonly string[];
}): JSX.Element {
  const paragraphs = typeof props.help === "string" ? [props.help] : props.help;
  return (
    <NoteButton buttonLabel={props.label} label={props.label}>
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </NoteButton>
  );
}
