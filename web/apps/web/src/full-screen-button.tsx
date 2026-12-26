// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useFullScreenToggle, useIsFullScreenButtonLeaving } from "./full-screen.ts";
import { IconButton } from "./icon-button.tsx";
import { FullScreenIcon, LeaveFullScreenIcon } from "./player-icons.tsx";

/**
 * The player bar's full screen, a control a remote moves to and presses like its others
 * (player-controls.tsx): out of full screen it puts the player's stage full screen, from the press
 * the Fullscreen API needs, filling the window where the browser refuses; in full screen it leaves,
 * as the page's own asking, so a cast's receiver keeps its cast (toggleFullScreen); in a window that
 * already fills the screen it moves between the stage filling it and the page's layout (D862 §2). A Fire TV whose player opened out of full screen, its request made with no press, offered no
 * way into it (the owner, 2026-10-27). The stage is the one inStageRef holds or is in, as the bar
 * and the pad under the film lie outside it (D407 §9); with none given, the one the button is in.
 */
export function FullScreenButton(props: {
  readonly inStageRef?: RefObject<HTMLElement | null> | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const buttonRef = useRef<HTMLDivElement>(null);
  const isFullScreen = useIsFullScreenButtonLeaving();
  const toggle = useFullScreenToggle(props.inStageRef, buttonRef);
  return (
    <IconButton
      ref={buttonRef}
      isOverVideo
      label={isFullScreen ? t("playerControls.leaveFullScreen") : t("playerControls.fullScreen")}
      icon={isFullScreen ? <LeaveFullScreenIcon /> : <FullScreenIcon />}
      onClick={toggle}
    />
  );
}

/** Whether the film shows full screen, for the views that drew it from here (full-screen.ts). */
