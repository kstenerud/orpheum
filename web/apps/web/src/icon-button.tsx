// SPDX-License-Identifier: MPL-2.0

import "./icon-button.css";

import type { JSX, MouseEvent, PointerEvent, ReactNode, Ref } from "react";

import { ButtonByRole } from "./button-by-role.tsx";

/** Each mark's class, written out whole, so a search for a stylesheet's class finds it. */
const markClass = {
  running: "icon-button--running",
  applied: "icon-button--applied",
  asLastHeard: "icon-button--as-last-heard",
} as const;

/** Each size's class, written out whole as markClass's are. */
const sizeClass = {
  pad: "icon-button--pad",
  padPlay: "icon-button--pad-play",
  largerPlay: "icon-button--larger-play",
  bar: "icon-button--bar",
} as const;

/** An icon button's classes: its own, and those its look asks for. */
function classesOf(props: IconButtonProps): string {
  const classes = ["icon-button"];
  if (props.isOverVideo === true) {
    classes.push("icon-button--over-video");
  }
  if (props.isOnCard === true) {
    classes.push("icon-button--on-card");
  }
  if (props.mark !== undefined) {
    classes.push(markClass[props.mark]);
  }
  if (props.size !== undefined) {
    classes.push(sizeClass[props.size]);
  }
  return classes.join(" ");
}

/**
 * A size other than a fingertip's: the pad's buttons and its pause, drawn bare (the UI revamp's
 * components.md, --size-pad-*), the overlay's larger pause (D555 §8), and the bar's ×, drawn 36 px
 * in the muted colour, pressed over 44 (D752 §3, D766).
 */
export type IconButtonSize = keyof typeof sizeClass;

interface IconButtonProps {
  /** What the button does, in the viewer's words: its accessible name. */
  readonly label: string;
  /** The icon, an `Icon` drawing. */
  readonly icon: ReactNode;
  readonly onClick: (event: MouseEvent<HTMLDivElement>) => void;
  readonly ref?: Ref<HTMLDivElement> | undefined;
  /** Whether it is drawn over a film: round, on --color-video-control, in --color-on-video. */
  readonly isOverVideo?: boolean | undefined;
  /** Whether what it opens is open, for a button that opens a panel. */
  readonly isExpanded?: boolean | undefined;
  /**
   * Whether it is pressed, for a button that is a state kept on (a password field's Show password,
   * password-field.tsx): aria-pressed, so its name stays the same in either state.
   */
  readonly isPressed?: boolean | undefined;
  readonly isDisabled?: boolean | undefined;
  /**
   * Whether what it does cannot be done now (a stepper's − at its least, stepper.tsx): marked
   * aria-disabled and drawn faint, a press doing nothing, but kept in the focus order, where a
   * disabled button would drop a television's focus with nowhere to go (D538 §9).
   */
  readonly isUnavailable?: boolean | undefined;
  /**
   * Whether it is drawn on a card over a film (the up-next offer's), not on the film's control
   * ground: --color-video-card, hover included. Only with isOverVideo.
   */
  readonly isOnCard?: boolean | undefined;
  /**
   * What its colour says, where it says anything: "running", what it stands for is on, the status
   * blue, its icon breathing slowly (not while a film plays, nor for a person who asked for less
   * motion); "applied", a filter it opens is applied, the accent; "asLastHeard", what it stands for
   * was on as last heard, but nothing vouches for it now (the status tray's Cast sign while the live
   * connection is down, VQ477): the status blue, faint, still. Unmarked, the region's colour.
   */
  readonly mark?: keyof typeof markClass | undefined;
  /**
   * Whether only a pointer uses it (a poster row's arrows, poster-row.tsx): out of Tab's order and a
   * remote's (focus-engine.ts takes no element with a negative tabindex), and a press leaves focus
   * where it was, as what it does a keyboard or a remote already does another way.
   */
  readonly isPointerOnly?: boolean | undefined;
  /**
   * A size other than a fingertip's (IconButtonSize): the pad's, its icon bare on the page's ground
   * (no circle behind it), or the overlay's larger pause. Unsized, --size-control.
   */
  readonly size?: IconButtonSize | undefined;
  /** Where a held press repeats it (the cast remote's volume, D548 §6): its pointer's going down. */
  readonly onPointerDown?: ((event: PointerEvent<HTMLDivElement>) => void) | undefined;
}

/**
 * A button that is an icon alone, the one way to draw one (D369 §1, icon-button.test.ts): one size,
 * but the pad's and the overlay's pause (size), a fingertip's (--size-control, 2.75rem), the status tray's too (the owner, 2026-10-27: "Let's try
 * sizing them the same as the others and see how that feels"); its icon drawn by `Icon`, never a text
 * character, which a television's font may lack; its name, which a screen reader says and a test
 * finds it by, given as label. Over a film it is round, on the film's control ground.
 *
 * It is a button by role (button-by-role.tsx), never a `<button>`, wherever it is drawn: Silk on a
 * Fire TV lays the page out each time a key focuses a `<button>`, so a move onto a library's gear
 * took a third of a second where the opener beside it, by role, took a twentieth (the owner,
 * 2026-12-13; idiosyncrasies.md, "Silk lays the page out each time a key focuses a button"). So its
 * disabled is aria-disabled, out of the focus order, and no press reaches it.
 */
export function IconButton(props: IconButtonProps): JSX.Element {
  const { ref, label, icon, onClick, isExpanded } = props;
  const isPointerOnly = props.isPointerOnly === true;
  // Disabled, it takes no press and no focus, as a disabled <button> does; unavailable, no press.
  const isDisabled = props.isDisabled === true;
  const isUnpressable = isDisabled || props.isUnavailable === true;
  return (
    <ButtonByRole
      ref={ref}
      className={classesOf(props)}
      aria-label={label}
      aria-expanded={isExpanded}
      aria-pressed={props.isPressed}
      aria-disabled={isUnpressable ? true : undefined}
      tabIndex={isPointerOnly || isDisabled ? -1 : undefined}
      onMouseDown={
        isPointerOnly
          ? (event) => {
              event.preventDefault();
            }
          : undefined
      }
      onPointerDown={isUnpressable ? undefined : props.onPointerDown}
      onClick={isUnpressable ? undefined : onClick}
    >
      {icon}
    </ButtonByRole>
  );
}
