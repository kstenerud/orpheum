// SPDX-License-Identifier: MPL-2.0

import "./up-trail.css";

import type { JSX, MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { beforeArrivalMark } from "./focus-navigation.ts";
import { useBackTarget } from "./input-told.ts";
import { routeHref } from "./router.ts";
import { useServices } from "./services.ts";
import type { Crumb } from "./upward.ts";

/**
 * A link up to an ancestor of the page (D367 §7, research R5): back to the nearest entry behind that
 * shows it, else it in place of the page; never a new entry, so Back after it never returns down.
 */
export function UpLink(props: {
  readonly crumb: Crumb;
  readonly className?: string;
  readonly children: ReactNode;
}): JSX.Element {
  const { navigation } = useServices();
  const { crumb } = props;
  const follow = (event: MouseEvent<HTMLAnchorElement>): void => {
    const isPlain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (isPlain) {
      event.preventDefault();
      navigation.up(crumb.to, crumb.isIt);
    }
  };
  return (
    <a href={routeHref(crumb.to)} className={props.className} onClick={follow}>
      {props.children}
    </a>
  );
}

/**
 * The one link up to a page's parent, "‹ Show": a television's whole trail, and on a phone the way
 * from a page of a frame's back to its list (listed-pages-frame.tsx, D722 §9). A remote's Back with
 * nothing of the app behind goes where it leads, wherever it is drawn (D735 §3).
 */
export function UpToParent(props: { readonly parent: Crumb }): JSX.Element {
  const { t } = useTranslation();
  useBackTarget(props.parent.to);
  return (
    <nav className="up-trail" aria-label={t("trail.label")} {...beforeArrivalMark}>
      <UpLink crumb={props.parent} className="up-trail__up">
        {t("trail.up", { name: props.parent.label })}
      </UpLink>
    </nav>
  );
}
