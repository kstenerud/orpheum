// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { pageUpdateWatch, useReloadsWhenSafe, type UpdateWatch } from "./app-update.ts";
import { useIsFilmShowing } from "./film-showing.ts";
import type { Route } from "./router.ts";

/**
 * Reloads an out-of-date page at the first safe moment (the owner's choice, 2026-10-08): at once
 * where nothing plays, and as its person leaves the player where a film does, saying meanwhile that
 * it will. A Watch Together guest's page plays only while a film shows on it: black, before joining,
 * or once the session is over, it reloads at once, and comes back into its session (film-showing.ts).
 */
export function ReloadWhenOutdated(props: {
  readonly route: Route;
  readonly reload?: () => void;
  readonly watch?: UpdateWatch;
}): JSX.Element | null {
  const { t } = useTranslation();
  const isGuestFilmShowing = useIsFilmShowing();
  const isPlayingScreen =
    props.route.screen === "play" || (props.route.screen === "together" && isGuestFilmShowing);
  const isOutdated = useReloadsWhenSafe({
    watch: props.watch ?? pageUpdateWatch,
    isPlayingScreen,
    reload: props.reload,
  });
  return isOutdated && isPlayingScreen ? (
    <output className="reload-when-outdated">{t("shell.updateAfterFilm")}</output>
  ) : null;
}
