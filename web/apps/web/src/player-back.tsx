// SPDX-License-Identifier: MPL-2.0

/*
 * The player's one way out (R41, D753 §2): one ←, in place of the trail and the name held upright as
 * the way up. From a film playing alone on this device (an episode in a queue counts as alone, the
 * owner, 2026-12-19) it asks the browser for picture-in-picture, the film playing on in its window;
 * where the browser has none, or refuses, and with company, it leaves the player for the page above,
 * as the browser's own Back does (D367): a film alone stops there with its place kept for Resume, and
 * a session's goes on. A television has no picture-in-picture: its ← and Back leave alike. In full
 * screen the same ←, over the film (R51): Esc and the exit icon leave full screen, ← the player.
 */

import "./player-back.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { beforeArrivalMark } from "./focus-navigation.ts";
import { overlayUpClass } from "./overlay-up.ts";
import { useBackPress } from "./player-back-press.ts";
import { BackIcon } from "./player-icons.tsx";
import { routeHref } from "./router.ts";
import type { Crumb } from "./upward.ts";

/**
 * The player's ←, up to parent, the page of what plays (home where none is known): the video videoOf
 * reads as it is pressed goes into picture-in-picture where it plays alone here and the browser has
 * it, else the player is left (useBackPress). Over the film (isOverTheFilm), the same ← at the
 * overlay's top-left with the parent's name after it (R51, R58), the mark by which Up next's offer
 * hears a press on it to put itself away (up-next-offer.ts).
 */
export function BackArrow(props: {
  readonly parent: Crumb | undefined;
  readonly videoOf: () => HTMLVideoElement | null;
  readonly isOverTheFilm?: boolean | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { to, press } = useBackPress(props.parent, props.videoOf);
  const isOver = props.isOverTheFilm === true;
  return (
    <a
      href={routeHref(to)}
      className={isOver ? `player-back ${overlayUpClass}` : "player-back"}
      aria-label={t("trail.back", { name: props.parent?.label ?? t("trail.home") })}
      onClick={press}
      {...(isOver ? {} : beforeArrivalMark)}
    >
      <BackIcon />
      {isOver && props.parent !== undefined ? (
        <span className="player-overlay__title" aria-hidden>
          {props.parent.label}
        </span>
      ) : null}
    </a>
  );
}
