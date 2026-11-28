// SPDX-License-Identifier: MPL-2.0

import "./spinner.css";

import type { JSX } from "react";

import { WaitingIcon } from "./icons.tsx";

/**
 * The one spinner (the owner, 2026-11-28, the UI audit's duplication finding 12: "The one that has
 * an hourglass for low motion should be the component that gets reused elsewhere"): a ring a quarter
 * lit, turning once a second, a tail fading behind its quarter; asked for less motion, a pulsing
 * hourglass in its place, since a ring standing still says nothing of waiting (spinner.css). It is
 * a line of text's height and in its colour, as a button's or a pill's is, unless isOverFilm, the
 * film's wait's (film-waits.tsx): 3.5rem, white on the film's control ground. A part placing it
 * gives className; a size of its own is `--spinner-size`. It says nothing to a screen reader: what
 * waits says so itself (aria-busy, its words).
 */
export function Spinner(props: {
  readonly isOverFilm?: boolean | undefined;
  readonly className?: string | undefined;
}): JSX.Element {
  const classes = ["spinner"];
  if (props.isOverFilm === true) {
    classes.push("spinner--over-film");
  }
  if (props.className !== undefined) {
    classes.push(props.className);
  }
  return (
    <span className={classes.join(" ")} aria-hidden="true">
      <span className="spinner__ring" />
      <span className="spinner__hourglass">
        <WaitingIcon />
      </span>
    </span>
  );
}
