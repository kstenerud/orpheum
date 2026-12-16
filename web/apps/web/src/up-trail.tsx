// SPDX-License-Identifier: MPL-2.0

import "./up-trail.css";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { beforeArrivalMark } from "./focus-navigation.ts";
import { useBackTarget } from "./input-told.ts";
import { routeHref } from "./router.ts";
import { useServices } from "./services.ts";
import { isOnTelevision } from "./input-mode.ts";
import { UpLink, UpToParent } from "./up-link.tsx";
import { parentOf, type Crumb, type LibraryContext, type Upward } from "./upward.ts";

/**
 * Where the page is and the way up (D367 §8): on a computer or a phone a trail, "Series › Show
 * › S1E1 Pilot", each ancestor a link up to it, the one before the last the parent; on a television
 * one "‹ Show", one stop for focus. A top page has none. A remote's Back with nothing of the
 * app behind goes to the parent too (D367 §5), as does a television's Back at the base laid under a
 * page it opened on.
 */
export function UpTrail(props: { readonly upward: Upward }): JSX.Element | null {
  const parent = parentOf(props.upward);
  return parent === undefined ? null : <ShownTrail upward={props.upward} parent={parent} />;
}

/** The trail of a page that has a parent; each form of it sets where Back goes for itself. */
function ShownTrail(props: { readonly upward: Upward; readonly parent: Crumb }): JSX.Element {
  return isOnTelevision() ? <UpToParent parent={props.parent} /> : <CrumbTrail {...props} />;
}

/** The trail as a computer and a phone draw it: every ancestor a link, then the page itself. */
function CrumbTrail(props: { readonly upward: Upward; readonly parent: Crumb }): JSX.Element {
  const { t } = useTranslation();
  const { upward } = props;
  useBackTarget(props.parent.to);
  return (
    <nav className="up-trail" aria-label={t("trail.label")} {...beforeArrivalMark}>
      <ol className="up-trail__crumbs">
        {upward.crumbs.map((crumb) => (
          <li key={routeHref(crumb.to)}>
            <UpLink crumb={crumb}>{crumb.label}</UpLink>
          </li>
        ))}
        <li aria-current="page">{upward.here}</li>
      </ol>
    </nav>
  );
}

/** What a page needs to name its crumbs and find them behind it in the app's history. */
export function useLibraryContext(): LibraryContext {
  const { t } = useTranslation();
  const { navigation } = useServices();
  return { t, behind: navigation.behind() };
}
