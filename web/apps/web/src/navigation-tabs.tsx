// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";
import "./navigation-tabs.css";

import { use, useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { coversBottomAttribute, focusContainerAttribute } from "./focus-engine.ts";
import { useCommands } from "./input-told.ts";
import { LibrariesList } from "./libraries-list.tsx";
import {
  useLinkPressCloses,
  usePanelFavoritesRoom,
  type NavigationPartOpen,
} from "./navigation-behaviour.ts";
import { NavigationPanel } from "./navigation-panel.tsx";
import {
  attentionSaid,
  MenuButton,
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { MainPlaces } from "./navigation-place-items.tsx";
import { useRoute } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";

/**
 * The navigation of a window narrower than 600 px that is no television's, a phone held upright
 * (D722 §1): a bar of tabs fixed at the bottom, More last, at the far right (the owner, 2026-12-15: "with the
 * 'More' button on the far right instead of left"), and the rail's open panel, against the right
 * edge, stopping at the bar, so the bar stays in reach beside it: the two are what a key and a press reach while the
 * drawer is open, the content alone inert (app-shell.tsx). More opens the drawer and closes it;
 * any other tab goes to its place and closes what is open. The list of the person's libraries is a
 * sheet over the bar, opened at the Libraries tab, or from the drawer's Libraries row where every
 * library is a tab. Its places are navigation-places.ts's answer, drawn; nothing here decides what
 * is in it. Until the shell's first read has answered it keeps its room, hidden and inert (D476).
 */
export function NavigationTabs(props: NavigationProps): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const isFirstReadWaited = use(ShellReadContext).state === "waiting";
  const menuRef = useRef<HTMLDivElement>(null);
  const librariesRef = useRef<HTMLDivElement>(null);
  const { drawn, order } = useNavigationDrawn("tabs", props, 0);
  // The panel is the rail's, and lists the favorites a rail of its height would.
  const panelRef = useRef<HTMLDivElement>(null);
  const inPanel = useNavigationDrawn("rail", props, usePanelFavoritesRoom(panelRef)).drawn;
  const { partOpen, onPartOpenChange } = props;
  const hasLibrariesTab = drawn.places.some((place) => place.kind === "libraries");
  // A part closes only itself: the press that opens the other is heard by it as a press outside.
  const closes = (part: NavigationPartOpen) => (): void => {
    onPartOpenChange((now) => (now === part ? undefined : now));
  };
  return (
    <nav
      className={
        isFirstReadWaited
          ? "navigation navigation--tabs navigation--waiting"
          : "navigation navigation--tabs"
      }
      aria-label={t("nav.label")}
      inert={isFirstReadWaited}
    >
      <CastsKeptOnEveryPage />
      <NavigationPanel
        isOpen={partOpen === "panel"}
        onClose={closes("panel")}
        openerRef={menuRef}
        who={{ name: props.signedInAs, realm: props.realm }}
        drawn={inPanel}
        panelRef={panelRef}
        hasAdmin={props.hasAdmin}
        onLibrariesOpen={() => {
          onPartOpenChange("libraries");
        }}
      />
      <LibrariesList
        isOpen={partOpen === "libraries"}
        onClose={closes("libraries")}
        openerRef={hasLibrariesTab ? librariesRef : menuRef}
        libraries={drawn.libraries}
        order={order}
        currentLibraryId={route.screen === "browse" ? route.library : undefined}
      />
      <TabsBar
        drawn={drawn}
        navigation={props}
        menuRef={menuRef}
        librariesRef={hasLibrariesTab ? librariesRef : undefined}
      />
    </nav>
  );
}

/**
 * The bar itself: the places every form's bar starts with (navigation-place-items.tsx), Libraries
 * among them where the form has it, and last More, marked while anything needs an admin (D722 §8).
 * More and Libraries each open their part and close it; a place's tab, or Back on the bar, closes whichever
 * is open. What it covers of the page's bottom no control is left focused under
 * (coversBottomAttribute).
 */
function TabsBar(props: {
  readonly drawn: NavigationDrawn;
  readonly navigation: NavigationProps;
  readonly menuRef: RefObject<HTMLDivElement | null>;
  readonly librariesRef: RefObject<HTMLDivElement | null> | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { drawn, menuRef } = props;
  const { partOpen, onPartOpenChange } = props.navigation;
  const barRef = useRef<HTMLDivElement>(null);
  const opensOrCloses = (part: NavigationPartOpen) => (): void => {
    onPartOpenChange((now) => (now === part ? undefined : part));
  };
  useLinkPressCloses(barRef, () => {
    onPartOpenChange(undefined);
  });
  useCommands(barRef, (detail, event) => {
    if (detail.command === "back" && partOpen !== undefined && !event.defaultPrevented) {
      event.preventDefault();
      onPartOpenChange(undefined);
    }
  });
  return (
    <div
      ref={barRef}
      className="navigation__tabs"
      {...{ [focusContainerAttribute]: "", [coversBottomAttribute]: "" }}
    >
      <MainPlaces
        form="tabs"
        drawn={drawn}
        navigation={props.navigation}
        librariesRef={props.librariesRef}
      />
      <MenuButton
        ref={menuRef}
        isOpen={partOpen === "panel"}
        onPress={opensOrCloses("panel")}
        className={tabClass(partOpen === "panel")}
        attentionSaid={
          drawn.attentionCount > 0 ? attentionSaid(t, drawn.attentionCount) : undefined
        }
      />
    </div>
  );
}

/** The class of a tab, marked where it is the place the person is at, or the drawer it has open. */
function tabClass(isCurrent: boolean): string {
  return isCurrent ? "navigation__tab navigation__tab--current" : "navigation__tab";
}
