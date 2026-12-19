// SPDX-License-Identifier: MPL-2.0

/*
 * The player's one way out (R41, D753 §2): one ←, in place of the trail and the name held upright as
 * the way up. From a film playing alone on this device (an episode in a queue counts as alone, the
 * owner, 2026-12-19) it asks the browser for picture-in-picture, the film playing on in its window;
 * where the browser has none, or refuses, and with company, it leaves the player for the page above,
 * as the browser's own Back does (D367): a film alone stops there with its place kept for Resume, and
 * a session's goes on. A television has no picture-in-picture: its ← and Back leave alike.
 */

import "./player-back.css";

import type { JSX, MouseEvent } from "react";
import { useTranslation } from "react-i18next";

import { beforeArrivalMark } from "./focus-navigation.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useBackTarget } from "./input-told.ts";
import { BackIcon } from "./player-icons.tsx";
import { routeHref } from "./router.ts";
import { useServices } from "./services.ts";
import { useSessionOutput } from "./session-store.ts";
import { useCompany } from "./together-membership.ts";
import type { Crumb } from "./upward.ts";

/** Whether the browser can put video in picture-in-picture now: none on a television, nor in Firefox. */
function hasPictureInPicture(video: HTMLVideoElement | null): video is HTMLVideoElement {
  return video !== null && !isOnTelevision() && document.pictureInPictureEnabled;
}

/**
 * The player's ←, up to parent, the page of what plays (home where none is known): video goes into
 * picture-in-picture where it plays alone here and the browser has it, else the player is left.
 */
export function BackArrow(props: {
  readonly parent: Crumb | undefined;
  readonly video: HTMLVideoElement | null;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const company = useCompany();
  const output = useSessionOutput();
  const isAlone = company.kind === "alone" && output.where.kind === "here";
  const to = props.parent?.to ?? { screen: "home" as const };
  useBackTarget(to);
  const leave = (): void => {
    navigation.up(to, props.parent?.isIt ?? ((route) => route.screen === "home"));
  };
  const press = (event: MouseEvent<HTMLAnchorElement>): void => {
    const isPlain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (!isPlain) {
      return;
    }
    event.preventDefault();
    const { video } = props;
    if (!isAlone || !hasPictureInPicture(video)) {
      leave();
      return;
    }
    // Asked in the press, as the browser wants; refused, the film is left as where there is none.
    video.requestPictureInPicture().catch(leave);
  };
  return (
    <a
      href={routeHref(to)}
      className="player-back"
      aria-label={t("trail.back", { name: props.parent?.label ?? t("trail.home") })}
      onClick={press}
      {...beforeArrivalMark}
    >
      <BackIcon />
    </a>
  );
}
