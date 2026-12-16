// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";
import "./navigation-tabs.css";

import { use, useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { coversBottomAttribute, focusContainerAttribute } from "./focus-engine.ts";
import { openingMark } from "./focus-navigation.ts";
import { HomeIcon, LibrariesIcon } from "./icons.tsx";
import { useCommands } from "./input-told.ts";
import { LibrariesList } from "./libraries-list.tsx";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { Link } from "./link.tsx";
import {
  useLinkPressCloses,
  usePanelFavoritesRoom,
  type NavigationPartOpen,
} from "./navigation-behaviour.ts";
import { NavigationPanel } from "./navigation-panel.tsx";
import {
  isAtLibrary,
  librariesShown,
  attentionSaid,
  MenuButton,
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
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
        partOpen={partOpen}
        onPartOpenChange={onPartOpenChange}
        menuRef={menuRef}
        librariesRef={hasLibrariesTab ? librariesRef : undefined}
      />
    </nav>
  );
}

/**
 * The bar itself: the places, Libraries where the form has it (librariesRef), and last More,
 * marked while anything needs an admin (D722 §8). More and
 * Libraries each open their part and close it; a place's tab, or Back on the bar, closes whichever
 * is open. What it covers of the page's bottom no control is left focused under
 * (coversBottomAttribute).
 */
function TabsBar(props: {
  readonly drawn: NavigationDrawn;
  readonly partOpen: NavigationPartOpen;
  readonly onPartOpenChange: NavigationProps["onPartOpenChange"];
  readonly menuRef: RefObject<HTMLDivElement | null>;
  readonly librariesRef: RefObject<HTMLDivElement | null> | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { drawn, partOpen, onPartOpenChange, menuRef, librariesRef } = props;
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
      <PlaceTabs drawn={drawn} />
      {librariesRef === undefined ? null : (
        <LibrariesTab
          ref={librariesRef}
          isCurrent={drawn.current?.kind === "libraries"}
          isListOpen={partOpen === "libraries"}
          onPress={opensOrCloses("libraries")}
        />
      )}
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

/**
 * The tabs that are places, first: Home, where focus starts as the app opens (openingMark),
 * and the libraries the bar shows, each its kind's icon over its name.
 */
function PlaceTabs(props: { readonly drawn: NavigationDrawn }): JSX.Element {
  const { t } = useTranslation();
  const { drawn } = props;
  const isAtHome = drawn.current?.kind === "home";
  return (
    <>
      <span className="navigation__place" {...openingMark}>
        <Link to={{ screen: "home" }} className={tabClass(isAtHome)} isCurrent={isAtHome}>
          <HomeIcon />
          <span className="navigation__name">{t("nav.home")}</span>
        </Link>
      </span>
      {librariesShown(drawn).map((library) => {
        const isCurrent = isAtLibrary(drawn, library);
        return (
          <Link
            key={library.id}
            to={{ screen: "browse", library: library.id }}
            className={tabClass(isCurrent)}
            isCurrent={isCurrent}
            label={library.name}
          >
            <LibraryKindGlyph kind={library.kind} className="navigation__icon" />
            <span className="navigation__name">{library.name}</span>
          </Link>
        );
      })}
    </>
  );
}

/**
 * The Libraries tab, before More where not every library is a tab: it opens the list of the
 * person's libraries as a sheet over the bar (libraries-list.tsx, D722 §5), and closes it again.
 * Marked while the person is in a library the bar does not show.
 */
function LibrariesTab({
  ref,
  isCurrent,
  isListOpen,
  onPress,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly isCurrent: boolean;
  readonly isListOpen: boolean;
  readonly onPress: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ButtonByRole
      ref={ref}
      className={tabClass(isCurrent)}
      aria-expanded={isListOpen}
      aria-haspopup="true"
      onClick={onPress}
    >
      <LibrariesIcon className="navigation__icon" />
      <span className="navigation__name">{t("nav.libraries")}</span>
    </ButtonByRole>
  );
}
