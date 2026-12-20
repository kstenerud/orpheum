// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";
import "./navigation-tabs.css";

import { useRef, type JSX, type RefObject } from "react";

import { coversBottomAttribute, focusContainerAttribute } from "./focus-engine.ts";
import { useCommandAnswered } from "./input-told.ts";
import { useOpenParts } from "./navigation-behaviour.ts";
import { NavigationFrame, NavigationLibrariesList } from "./navigation-frame.tsx";
import {
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { MainPlaces, YouPlace } from "./navigation-place-items.tsx";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";

/**
 * The navigation of a window narrower than 600 px that is no television's, a phone held upright
 * (D722 §1, D755 §1): a bar of three tabs fixed at the bottom, Home, Libraries and You, whatever
 * the person's libraries and favorites; no drawer, You's list holding what the rail's foot has
 * (accountRows). The list of the person's libraries is a sheet over the bar, opened at the
 * Libraries tab. Its places are navigation-places.ts's answer, drawn; nothing here decides what is
 * in it. It is drawn in the frame every form's is (navigation-frame.tsx).
 */
export function NavigationTabs(props: NavigationProps): JSX.Element {
  const librariesRef = useRef<HTMLDivElement>(null);
  const shown = useNavigationDrawn("tabs", props, 0);
  const navRef = useRef<HTMLElement>(null);
  const parts = useOpenParts(navRef, props);
  return (
    <NavigationFrame ref={navRef} form="tabs">
      <CastsKeptOnEveryPage />
      <NavigationLibrariesList
        navigation={props}
        shown={shown}
        onClose={parts.closeList}
        openerRef={librariesRef}
      />
      <TabsBar drawn={shown.drawn} navigation={props} librariesRef={librariesRef} />
    </NavigationFrame>
  );
}

/**
 * The bar itself: the places every form's bar starts with (navigation-place-items.tsx), Home and
 * Libraries, then You, marked while anything needs an admin, its list holding Server (D722 §8,
 * R81). Libraries opens the list and closes it; any other tab, or Back on the bar, closes it. What
 * it covers of the page's bottom no control is left focused under (coversBottomAttribute).
 */
function TabsBar(props: {
  readonly drawn: NavigationDrawn;
  readonly navigation: NavigationProps;
  readonly librariesRef: RefObject<HTMLDivElement | null>;
}): JSX.Element {
  const { drawn, navigation } = props;
  const { partOpen, onPartOpenChange } = navigation;
  const barRef = useRef<HTMLDivElement>(null);
  useCommandAnswered(
    barRef,
    (command) => command === "back" && partOpen !== undefined,
    () => {
      onPartOpenChange(undefined);
    },
  );
  return (
    <div
      ref={barRef}
      className="navigation__tabs"
      {...{ [focusContainerAttribute]: "", [coversBottomAttribute]: "" }}
    >
      <MainPlaces
        look="tabs"
        drawn={drawn}
        navigation={navigation}
        librariesRef={props.librariesRef}
      />
      <YouPlace look="tabs" drawn={drawn} navigation={navigation} />
    </div>
  );
}
