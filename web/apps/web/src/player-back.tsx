// SPDX-License-Identifier: MPL-2.0

/*
 * The player's one way out (R41, D753 §2): one ←, in place of the trail and the name held upright as
 * the way up. It leaves the player for the page above, as the browser's own Back does (D367). A film
 * playing alone on this device (an episode in a queue counts as alone, the owner, 2026-12-19) goes
 * into picture-in-picture as it leaves, where the browser has it, and plays on there, the bar showing
 * it, its press or the window's own way back to the tab showing the player again as it was
 * (picture-in-picture-kept.ts); where the browser has none, or refuses, it stops with its place kept
 * for Resume. With company a session's film goes on. A television has no picture-in-picture: its ←
 * and Back leave alike. In full screen the same ←, over the film (R51): Esc and the exit icon leave
 * full screen, ← the player.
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
 * The player's ←, up to parent, the page of what plays (home where none is known): the player is
 * left, the video videoOf reads as it is pressed going into picture-in-picture first where it plays
 * alone here and the browser has it (useBackPress). Over the film (isOverTheFilm), the same ← at the
 * overlay's top-left with the parent's name after it (R51, R58), the mark by which Up next's offer
 * hears a press on it to put itself away (up-next-offer.ts). Under the film, heading, the name of
 * what plays, after the ←, part of its press: a tap on the name goes up as one on the arrow does (the
 * owner, 2026-12-20: "the film title should be considered part of the back button").
 */
export function BackArrow(props: {
  readonly parent: Crumb | undefined;
  readonly videoOf: () => HTMLVideoElement | null;
  readonly isOverTheFilm?: boolean | undefined;
  readonly heading?: string | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { to, press } = useBackPress(props.parent, props.videoOf);
  const isOver = props.isOverTheFilm === true;
  const isTitled = !isOver && props.heading !== undefined;
  return (
    <a
      href={routeHref(to)}
      className={[
        "player-back",
        isOver ? overlayUpClass : "",
        isTitled ? "player-back--titled" : "",
      ]
        .filter((name) => name !== "")
        .join(" ")}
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
      {isTitled ? <h1 className="play__title">{props.heading}</h1> : null}
    </a>
  );
}
