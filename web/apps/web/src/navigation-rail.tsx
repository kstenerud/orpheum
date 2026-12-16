// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";

import { use, useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { focusContainerAttribute, sideAttribute } from "./focus-engine.ts";
import { LibrariesList } from "./libraries-list.tsx";
import {
  keepingFocusedItemWhole,
  useFavoritesRoom,
  type NavigationPartOpen,
} from "./navigation-behaviour.ts";
import { NavigationPanel } from "./navigation-panel.tsx";
import {
  MenuButton,
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { RailPlaces } from "./navigation-place-items.tsx";
import { useRoute } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";

/**
 * The navigation of a window at least 600 px wide that is no television's (D722 §1): a rail at the
 * left, each item an icon over its name (navigation-place-items.tsx), and a panel that opens over the content at its Menu
 * button. Its places are navigation-places.ts's answer, drawn; nothing here decides what is in it.
 * Until the shell's first read has answered it keeps its room, hidden and inert, as the banner did
 * (D476), so an admin's places come in one draw with the rest.
 */
export function NavigationRail(props: NavigationProps): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const isFirstReadWaited = use(ShellReadContext).state === "waiting";
  const areaRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLDivElement>(null);
  const librariesRef = useRef<HTMLDivElement>(null);
  const { drawn, order } = useNavigationDrawn("rail", props, useFavoritesRoom(areaRef));
  const isAtPanel = props.partOpen === "panel";
  // A part closes only itself: the panel's Libraries row opens the list as it closes the panel.
  const closes = (part: NavigationPartOpen) => (): void => {
    props.onPartOpenChange((now) => (now === part ? undefined : now));
  };
  return (
    <nav
      className={isFirstReadWaited ? "navigation navigation--waiting" : "navigation"}
      aria-label={t("nav.label")}
      inert={isFirstReadWaited}
    >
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
        isOpen={isAtPanel}
        onClose={closes("panel")}
        openerRef={menuButtonRef}
        who={{ name: props.signedInAs, realm: props.realm }}
        drawn={drawn}
        hasAdmin={props.hasAdmin}
        onLibrariesOpen={() => {
          props.onPartOpenChange("libraries");
        }}
      />
      <LibrariesList
        isOpen={props.partOpen === "libraries"}
        onClose={closes("libraries")}
        openerRef={librariesRef}
        libraries={drawn.libraries}
        order={order}
        currentLibraryId={route.screen === "browse" ? route.library : undefined}
      />
    </nav>
  );
}

/**
 * The rail itself: its Menu button, which opens the panel, over its places. Inert while the panel
 * is open over it, so focus stays in the panel.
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
      inert={navigation.partOpen === "panel"}
      ref={keepingFocusedItemWhole}
      {...{ [focusContainerAttribute]: "", [sideAttribute]: "left" }}
    >
      <MenuButton
        ref={menuButtonRef}
        isOpen={false}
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
