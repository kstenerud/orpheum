// SPDX-License-Identifier: MPL-2.0

import "./manage-frame.css";

import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { isListedByManage } from "./navigation-places.ts";
import { useRoute } from "./services.ts";
import { UpToParent } from "./up-link.tsx";

/** What Manage's frame is drawn with. */
interface ManageFrameTold {
  /** The list's rows (manage-place.tsx), or what stands in their place. */
  readonly places: readonly JSX.Element[];
  /** Whether the window is a phone's, upright or on its side, with no room for the list beside a page. */
  readonly isListAlone: boolean;
  /** Its name where it is not Manage's own: the person's own pages' (own-frame.tsx). */
  readonly name?: string;
  /** The page shown: one of Manage's, or nothing at Manage's own address. */
  readonly children: ReactNode;
}

/**
 * Manage (D722 §9), around each of an admin's pages. In a window with room, its name, then the list
 * of its pages at the left with the page chosen beside it, unchanged. On a phone, upright or on its
 * side, the list alone at Manage's own address, and each page whole with "‹ Manage" above its
 * heading where the list names it; a page beneath one keeps its own trail, which leads up to that.
 */
export function ManageFrame(props: ManageFrameTold): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const name = props.name ?? t("nav.manage");
  if (!props.isListAlone) {
    return (
      <div className="manage manage--beside">
        <p className="manage__name">{name}</p>
        <div className="manage__columns">
          <ManageList name={name} places={props.places} />
          <div className="manage__page">{props.children}</div>
        </div>
      </div>
    );
  }
  if (route.screen === "manage") {
    return (
      <div className="manage manage--alone">
        <h1 className="manage__name">{name}</h1>
        <ManageList name={name} places={props.places} />
      </div>
    );
  }
  return (
    <>
      {isListedByManage(route) ? (
        <UpToParent
          parent={{
            label: name,
            to: { screen: "manage" },
            isIt: (behind) => behind.screen === "manage",
          }}
        />
      ) : null}
      {props.children}
    </>
  );
}

/** Manage's list: its pages in order, a landmark by Manage's name. */
function ManageList(props: {
  readonly name: string;
  readonly places: readonly JSX.Element[];
}): JSX.Element {
  return (
    <nav className="manage__list" aria-label={props.name}>
      <ul className="manage__rows">{props.places}</ul>
    </nav>
  );
}
