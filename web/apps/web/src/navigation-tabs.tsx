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
import { useLinkPressCloses, type NavigationPartOpen } from "./navigation-behaviour.ts";
import { NavigationPanel } from "./navigation-panel.tsx";
import {
  isAtLibrary,
  librariesShown,
  MenuButton,
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { useRoute } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";
import { StatusTray } from "./status-tray.tsx";
import { useTrayDialog } from "./tray-dialog.ts";

/**
 * The navigation of a window narrower than 600 px that is no television's, a phone held upright
 * (D722 §1): a bar of tabs fixed at the bottom, Menu first, and the panel as a drawer that stops at
 * the bar, so the bar stays in reach beside it: the two are what a key and a press reach while the
 * drawer is open, the content alone inert (app-shell.tsx). Menu opens the drawer and closes it;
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
  const { drawn, moving } = useNavigationDrawn("tabs", props, 0);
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
      <NavigationPanel
        isOpen={partOpen === "panel"}
        onClose={closes("panel")}
        openerRef={menuRef}
        realm={props.realm}
        drawn={drawn}
        managePlaces={props.managePlaces}
        onLibrariesOpen={() => {
          onPartOpenChange("libraries");
        }}
      />
      <DrawerSigns
        isDrawerOpen={partOpen === "panel"}
        isAdmin={props.isAdmin}
        canHostWatchTogether={props.canHostWatchTogether}
      />
      <LibrariesList
        isOpen={partOpen === "libraries"}
        onClose={closes("libraries")}
        openerRef={hasLibrariesTab ? librariesRef : menuRef}
        libraries={drawn.libraries}
        moving={moving}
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
 * The bar itself: Menu, the places, and Libraries where the form has it (librariesRef). Menu and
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
      <MenuButton
        ref={menuRef}
        isOpen={partOpen === "panel"}
        onPress={opensOrCloses("panel")}
        className={tabClass(partOpen === "panel")}
      />
      <PlaceTabs drawn={drawn} />
      {librariesRef === undefined ? null : (
        <LibrariesTab
          ref={librariesRef}
          isCurrent={drawn.current?.kind === "libraries"}
          isListOpen={partOpen === "libraries"}
          onPress={opensOrCloses("libraries")}
        />
      )}
    </div>
  );
}

/** The class of a tab, marked where it is the place the person is at, or the drawer it has open. */
function tabClass(isCurrent: boolean): string {
  return isCurrent ? "navigation__tab navigation__tab--current" : "navigation__tab";
}

/**
 * The Cast and Watch Together signs, and an admin's warning, at the open drawer's head until the
 * bar for what plays elsewhere takes them (D722 §7). They stand over the drawer, not in it: a
 * sign's dialog is drawn beside the sign, and a press in the drawer closes it, which would take the
 * dialog with it. Hidden with the drawer, but for a dialog of theirs open then
 * (old-address-leaving.ts opens Watch Together's from a page).
 */
function DrawerSigns(props: {
  readonly isDrawerOpen: boolean;
  readonly isAdmin: boolean;
  readonly canHostWatchTogether: boolean;
}): JSX.Element {
  const hasDialogOpen = useTrayDialog() !== undefined;
  return (
    <div className="navigation__drawer-signs" hidden={!props.isDrawerOpen && !hasDialogOpen}>
      <StatusTray isAdmin={props.isAdmin} canHostWatchTogether={props.canHostWatchTogether} />
    </div>
  );
}

/**
 * The tabs that are places, after Menu: Home, where focus starts as the app opens (openingMark),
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
 * The Libraries tab, the bar's last where not every library is a tab: it opens the list of the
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
