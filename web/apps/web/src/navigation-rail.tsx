// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";

import { useRef, type JSX, type RefObject } from "react";

import { focusContainerAttribute, sideAttribute } from "./focus-engine.ts";
import { keepingFocusedItemWhole, useFavoritesRoom, useOpenParts } from "./navigation-behaviour.ts";
import { NavigationFrame, NavigationLibrariesList } from "./navigation-frame.tsx";
import { NavigationPanel } from "./navigation-panel.tsx";
import {
  MenuButton,
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { RailPlaces } from "./navigation-place-items.tsx";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";

/**
 * The navigation of a window at least 600 px wide that is no television's (D722 §1): a rail at the
 * left, each item an icon over its name (navigation-place-items.tsx), and a panel that opens over the content at its Menu
 * button. Its places are navigation-places.ts's answer, drawn; nothing here decides what is in it.
 * It is drawn in the frame every form's is (navigation-frame.tsx).
 */
export function NavigationRail(props: NavigationProps): JSX.Element {
  const areaRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLDivElement>(null);
  const librariesRef = useRef<HTMLDivElement>(null);
  const shown = useNavigationDrawn("rail", props, useFavoritesRoom(areaRef));
  const { drawn } = shown;
  const navRef = useRef<HTMLElement>(null);
  const panelLibrariesRef = useRef<HTMLDivElement>(null);
  const parts = useOpenParts(navRef, props);
  return (
    <NavigationFrame ref={navRef} form="rail">
      <CastsKeptOnEveryPage />
      <Rail
        navigation={props}
        drawn={drawn}
        areaRef={areaRef}
        menuButtonRef={menuButtonRef}
        librariesRef={librariesRef}
      />
      {/* The panel before the list: each moves focus as it opens or closes, and when the panel's
          Libraries opens the list, the list's move, the later, is the one that stays. */}
      <NavigationPanel
        navigation={props}
        onClose={parts.closePanel}
        drawn={drawn}
        onLibrariesOpen={parts.openListFromPanel}
        librariesRowRef={panelLibrariesRef}
      />
      <NavigationLibrariesList
        navigation={props}
        shown={shown}
        onClose={parts.closeList}
        openerRef={parts.isListFromPanel ? panelLibrariesRef : librariesRef}
      />
    </NavigationFrame>
  );
}

/**
 * The rail itself: its Menu button, which opens the panel, over its places. Inert while the panel
 * or the list of libraries is open over it, so focus stays in what is open, as a television's.
 */
function Rail({
  navigation,
  drawn,
  areaRef,
  menuButtonRef,
  librariesRef,
}: {
  readonly navigation: NavigationProps;
  readonly drawn: NavigationDrawn;
  readonly areaRef: RefObject<HTMLDivElement | null>;
  readonly menuButtonRef: RefObject<HTMLDivElement | null>;
  readonly librariesRef: RefObject<HTMLDivElement | null>;
}): JSX.Element {
  return (
    <div
      className="navigation__rail"
      inert={navigation.partOpen !== undefined}
      ref={keepingFocusedItemWhole}
      {...{ [focusContainerAttribute]: "", [sideAttribute]: "left" }}
    >
      <MenuButton
        ref={menuButtonRef}
        isOpen={navigation.partOpen === "panel"}
        onPress={() => {
          navigation.onPartOpenChange("panel");
        }}
      />
      <RailPlaces
        form="rail"
        drawn={drawn}
        navigation={navigation}
        areaRef={areaRef}
        librariesRef={librariesRef}
      />
    </div>
  );
}
