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

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { beforeArrivalMark } from "./focus-navigation.ts";
import { useBackPress } from "./player-back-press.ts";
import { BackIcon } from "./player-icons.tsx";
import { routeHref } from "./router.ts";
import type { Crumb } from "./upward.ts";

/**
 * The player's ←, up to parent, the page of what plays (home where none is known): video goes into
 * picture-in-picture where it plays alone here and the browser has it, else the player is left
 * (useBackPress).
 */
export function BackArrow(props: {
  readonly parent: Crumb | undefined;
  readonly video: HTMLVideoElement | null;
}): JSX.Element {
  const { t } = useTranslation();
  const { to, press } = useBackPress(props.parent, props.video);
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
