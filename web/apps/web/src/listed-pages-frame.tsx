// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";
import "./listed-pages-frame.css";

import type { JSX, ReactNode } from "react";

import { listedPagesMenuMark, listedPagesPageMark } from "./listed-pages-focus.ts";
import type { Route } from "./router.ts";
import { useRoute } from "./services.ts";
import { UpToParent } from "./up-link.tsx";

/** What the frame is drawn with. */
interface ListedPagesFrameTold {
  /** The list's rows (listed-page.tsx), or what stands in their place. */
  readonly places: readonly JSX.Element[];
  /** Whether the window is a phone's, upright or on its side, with no room for the list beside a page. */
  readonly isListAlone: boolean;
  /** Its name: Admin's, or Manage's around the person's own pages (own-frame.tsx, D725 §1). */
  readonly name: string;
  /** The frame's own address, where a phone shows its list alone, and which of its pages the list names. */
  readonly list: { readonly at: "admin" | "manage"; readonly names: (route: Route) => boolean };
  /** The page shown: one of the frame's, or nothing at Admin's own address. */
  readonly children: ReactNode;
}

/**
 * The frame of Admin (D722 §9, D725 §1), around each of an admin's pages, and of Manage around the
 * person's own on a rail (own-frame.tsx). In a window with room, its name, then the list of its
 * pages at the left with the page chosen beside it, unchanged. On a phone, upright or on its side,
 * Admin's list alone at Admin's own address, and each page whole with "‹ Admin" above its heading
 * where the list names it; a page beneath one keeps its own trail, which leads up to that. Focus
 * lands on the list as the frame is entered, and a row chosen or Right moves it to the page
 * (listed-pages-focus.ts).
 */
export function ListedPagesFrame(props: ListedPagesFrameTold): JSX.Element {
  const route = useRoute();
  const { name } = props;
  if (!props.isListAlone) {
    return (
      <div className="listed-pages listed-pages--beside">
        <p className="listed-pages__name">{name}</p>
        <div className="listed-pages__columns">
          <ManageList name={name} places={props.places} />
          <div className="listed-pages__page" {...listedPagesPageMark}>
            {props.children}
          </div>
        </div>
      </div>
    );
  }
  if (route.screen === props.list.at) {
    return (
      <div className="listed-pages listed-pages--alone">
        <h1 className="listed-pages__name">{name}</h1>
        <ManageList name={name} places={props.places} />
      </div>
    );
  }
  return (
    <>
      {props.list.names(route) ? (
        <UpToParent
          parent={{
            label: name,
            to: { screen: props.list.at },
            isIt: (behind) => behind.screen === props.list.at,
          }}
        />
      ) : null}
      {props.children}
    </>
  );
}

/** The frame's list: its pages in order, a landmark by the frame's name. */
function ManageList(props: {
  readonly name: string;
  readonly places: readonly JSX.Element[];
}): JSX.Element {
  return (
    <nav className="listed-pages__list" aria-label={props.name} {...listedPagesMenuMark}>
      <ul className="listed-pages__rows">{props.places}</ul>
    </nav>
  );
}
