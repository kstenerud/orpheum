// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this device sends as the Play page works it, apart from what draws it: the cast held
 * through its end, how it ended, where its castee last stood, and its moves (D555 §5, §8). The Play
 * page over the castee (play-castee.tsx) reads it; what the cast plays and the session this tab
 * hosts are castee-film.ts's, which the bar of what plays elsewhere reads too.
 */

import type { JSX, ReactNode } from "react";

import type { WorkedSession } from "./castee-target.ts";

/** Whether the remote's own connection to the server is lost: any of its sessions reconnecting (D553 §4). */
export function isServerLostIn(sessions: readonly (WorkedSession | undefined)[]): boolean {
  return sessions.some((each) => each?.snapshot?.status === "reconnecting");
}

/**
 * The remote's row of menus (D548 §1), aria-disabled while the receiver is not reached (§9), a
 * press on any opener in it then doing nothing.
 */
export function RemoteButtons(props: {
  readonly isDisabled: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { isDisabled } = props;
  return (
    <div
      className="cast-remote__buttons"
      data-focus-container=""
      aria-disabled={isDisabled ? true : undefined}
      onClickCapture={
        isDisabled
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
            }
          : undefined
      }
    >
      {props.children}
    </div>
  );
}
