// SPDX-License-Identifier: MPL-2.0

import "./person-chip.css";

import type { JSX, ReactNode } from "react";

import { WeakSignalIcon } from "./icons.tsx";

/** How many colours a person may carry (person-chip.css, tokens.css's --color-person-1 to 8, D740 §2). */
export const personColourCount = 8;

/**
 * The colour, 1 to personColourCount, a person carries: by their place in the order the session's
 * people joined it, which the server gives, so the same on every device and kept for the session
 * whoever leaves (D740 §2); the ninth to join takes the first's again.
 */
export function personColourOf(joinOrder: number): number {
  return (((joinOrder % personColourCount) + personColourCount) % personColourCount) + 1;
}

/** A name's first letters, as many as count, the first a capital: by what a reader sees as letters. */
function firstLetters(name: string, count: number): string {
  const letters = Array.from(name.trim()).slice(0, count);
  const [first = "?", ...rest] = letters;
  return first.toLocaleUpperCase() + rest.join("").toLocaleLowerCase();
}

/**
 * What each person's chip shows of their name, in the order of names: its first letter, or its
 * first two where another among them starts with the same letter (D440 §2).
 */
export function lettersOf(names: readonly string[]): readonly string[] {
  const firsts = names.map((name) => firstLetters(name, 1));
  return names.map((name, at) =>
    firsts.filter((first) => first === firsts[at]).length > 1
      ? firstLetters(name, 2)
      : (firsts[at] ?? "?"),
  );
}

/**
 * A person as a round chip of their letters, filled with their colour (D740 §2), ringed in it while
 * they talk; one invited and not here yet is drawn dashed and unfilled, in the colour they will have
 * where it is known; one whose connection is poor carries a weak-signal mark, one bar of three, at its
 * corner (D740 §10), a shape, not a colour. Hidden from a screen reader: the name beside it, or its
 * row's label, says who, and its row's words say the connection is poor.
 */
export function PersonChip(props: {
  readonly letters: string;
  /** Their place in the session's join order; undefined where they have none yet, drawn uncoloured. */
  readonly joinOrder: number | undefined;
  readonly isTalking?: boolean | undefined;
  /** Whether they are invited and not here yet: the dashed chip. */
  readonly isInvited?: boolean | undefined;
  /** Whether their connection is poor: the weak-signal mark. */
  readonly isLinkPoor?: boolean | undefined;
}): JSX.Element {
  return (
    <span
      className="person-chip"
      aria-hidden="true"
      data-colour={props.joinOrder === undefined ? undefined : personColourOf(props.joinOrder)}
      data-talking={props.isTalking === true ? "" : undefined}
      data-invited={props.isInvited === true ? "" : undefined}
    >
      {props.letters}
      {props.isLinkPoor === true ? <WeakSignalIcon /> : null}
    </span>
  );
}

/**
 * A person as a row: their chip, their name, and under it what more is said of them (their role,
 * what they may do, whether they are away), the way every list of a session's people draws one.
 */
export function PersonRow(props: {
  readonly chip: ReactNode;
  readonly children: ReactNode;
  readonly detail?: ReactNode;
}): JSX.Element {
  return (
    <span className="person-row">
      {props.chip}
      <span className="person-row__text">
        <span className="person-row__name">{props.children}</span>
        {props.detail === undefined ? null : (
          <span className="person-row__detail">{props.detail}</span>
        )}
      </span>
    </span>
  );
}
