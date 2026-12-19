// SPDX-License-Identifier: MPL-2.0

import type { ComponentProps, JSX, ReactNode, RefObject } from "react";

import type { PlayerSource } from "./playback-target.ts";
import { PlayerHandOver } from "./player-hand-over-code.tsx";
import { PadMenus, PadTimeline, RemotePad } from "./remote-pad.tsx";

/** The pad's own props beside its target and whether it takes a press (RemotePad). */
type PadOf = Omit<ComponentProps<typeof RemotePad>, "source" | "isDisabled">;

/**
 * The phone's player, one fixed layout with a mouse or a finger (R42): what the page draws above
 * (above: a remote's top and its picture of the screen's place; the local player's picture is the
 * page's own, just before it), then the timeline, the pad (R43, RemotePad), the chip row (PadMenus)
 * and what the page draws after it (children). While a screen is asked to take the film, the
 * hand-over's card is in the pad's place, the picture playing on above it (R44). One layout for the local player held upright or as
 * narrow as a phone (PageControls) and the sender's remote (play-castee.tsx): only target, the pad's,
 * tells them apart. isDisabled has the timeline and the pad take no press; rootRef is its root,
 * the player's own controls (data-player-controls), and a focus container where isFocusContainer.
 */
export function PhonePlayer(props: {
  readonly className: string;
  readonly rootRef: RefObject<HTMLDivElement | null>;
  readonly isFocusContainer: boolean;
  readonly above?: ReactNode;
  readonly target: PlayerSource;
  readonly isDisabled: boolean;
  /** Whether the timeline's arrows seek as the player's do (PadTimeline). */
  readonly hasArrowsAsCommands: boolean;
  readonly pad: PadOf;
  readonly chips: ReactNode;
  /** The stage ⤢ puts full screen; none on a remote, casting never full screen. */
  readonly fullScreenOf?: RefObject<HTMLElement | null> | undefined;
  readonly children?: ReactNode;
}): JSX.Element {
  const { rootRef, className, isFocusContainer, above, target, isDisabled } = props;
  const { hasArrowsAsCommands, pad, chips, fullScreenOf, children } = props;
  return (
    <div
      ref={rootRef}
      className={`phone-player ${className}`}
      data-player-controls=""
      {...(isFocusContainer ? { "data-focus-container": "" } : {})}
    >
      {above}
      <PadTimeline
        source={target}
        isDisabled={isDisabled}
        hasArrowsAsCommands={hasArrowsAsCommands}
      />
      <PlayerHandOver
        shows="waiting"
        otherwise={<RemotePad source={target} isDisabled={isDisabled} {...pad} />}
      />
      <PadMenus menus={chips} fullScreenOf={fullScreenOf} />
      {children}
    </div>
  );
}
