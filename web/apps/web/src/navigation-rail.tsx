// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";

import { use, useRef, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { AccountMenu, useAccountRowsDrawn, type AccountActions } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { DropDown } from "./drop-down.tsx";
import { focusContainerAttribute } from "./focus-engine.ts";
import { openingMark } from "./focus-navigation.ts";
import { HomeIcon, LibrariesIcon, ManageIcon } from "./icons.tsx";
import { LibrariesList } from "./libraries-list.tsx";
import { sortedLibraries, useLibrariesReached, type LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { useLibraryOrderMoving, type LibraryOrderMoving } from "./library-order-moving.ts";
import { Link } from "./link.tsx";
import { useFavoritesRoom, type NavigationPartOpen } from "./navigation-behaviour.ts";
import {
  accountRows,
  currentPlace,
  navigationPlaces,
  type LibraryOrder,
  type NavigationPlace,
} from "./navigation-places.ts";
import { NavigationPanel } from "./navigation-panel.tsx";
import {
  isAtLibrary,
  librariesShown,
  MenuButton,
  type NavigationDrawn,
} from "./navigation-parts.tsx";
import { useRoute } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";
import { StatusTray } from "./status-tray.tsx";

/** What the rail is drawn for. */
export interface NavigationRailProps extends AccountActions {
  readonly isAdmin: boolean;
  readonly canHostWatchTogether: boolean;
  /** The person's order of their libraries, once their own answer has it (D722 §4). */
  readonly libraryOrder: LibraryOrder | undefined;
  /** The person signed in, once known. */
  readonly signedInAs: string | undefined;
  /** The household signed in to, which is the realm (D722 §10). */
  readonly realm: string | undefined;
  readonly showsDeveloperPages: boolean;
  /**
   * Manage's places as a list's entries, the pages for development after them: none for someone
   * with no Manage. They stand under Manage until its page takes them (D722 §9).
   */
  readonly managePlaces: readonly JSX.Element[];
  /** Writes the person's order as they changed it; a rail given none keeps no change. */
  readonly onLibraryOrderChange: ((order: LibraryOrder) => Promise<void>) | undefined;
  readonly partOpen: NavigationPartOpen;
  readonly onPartOpenChange: (part: NavigationPartOpen) => void;
}

/**
 * The navigation of a window at least 600 px wide that is no television's (D722 §1): a rail at the
 * left, each item an icon over its name, and a panel that opens over the content at its Menu
 * button. Its places are navigation-places.ts's answer, drawn; nothing here decides what is in it.
 * Until the shell's first read has answered it keeps its room, hidden and inert, as the banner did
 * (D476), so an admin's places come in one draw with the rest.
 */
export function NavigationRail(props: NavigationRailProps): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const isFirstReadWaited = use(ShellReadContext).state === "waiting";
  const areaRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLDivElement>(null);
  const librariesRef = useRef<HTMLDivElement>(null);
  const { drawn, moving } = useNavigationDrawn(props, useFavoritesRoom(areaRef));
  const isAtPanel = props.partOpen === "panel";
  const close = (): void => {
    props.onPartOpenChange(undefined);
  };
  return (
    <nav
      className={isFirstReadWaited ? "navigation navigation--waiting" : "navigation"}
      aria-label={t("nav.label")}
      inert={isFirstReadWaited}
    >
      <div className="navigation__rail" inert={isAtPanel} {...{ [focusContainerAttribute]: "" }}>
        <MenuButton
          ref={menuButtonRef}
          isOpen={false}
          onPress={() => {
            props.onPartOpenChange("panel");
          }}
        />
        <RailPlaces rail={props} drawn={drawn} areaRef={areaRef} librariesRef={librariesRef} />
      </div>
      <LibrariesList
        isOpen={props.partOpen === "libraries"}
        onClose={close}
        openerRef={librariesRef}
        libraries={drawn.libraries}
        moving={moving}
        currentLibraryId={route.screen === "browse" ? route.library : undefined}
      />
      <NavigationPanel
        isOpen={isAtPanel}
        onClose={close}
        openerRef={menuButtonRef}
        realm={props.realm}
        drawn={drawn}
        managePlaces={props.managePlaces}
      />
    </nav>
  );
}

/** The libraries the person reaches, in the order the server names them; none until they are read. */
function useLibraries(): readonly LibraryBody[] {
  const libraries = useLibrariesReached();
  return libraries.state === "loaded" ? sortedLibraries(libraries.value) : [];
}

/** A shell given no way to write the order keeps no change: the row goes back, and says so. */
function keepNoChange(): Promise<void> {
  return Promise.reject(new Error("this shell was given no way to write the order"));
}

/**
 * What the rail, the panel and the list of libraries draw: the places of the person's order as it
 * is drawn now (library-order-moving.ts), so a favorite follows a move at once. A person whose
 * answer carries no order yet has no favorites: their libraries are then reached through Libraries
 * alone.
 */
function useNavigationDrawn(
  props: NavigationRailProps,
  roomForFavorites: number,
): { readonly drawn: NavigationDrawn; readonly moving: LibraryOrderMoving } {
  const route = useRoute();
  const libraries = useLibraries();
  const hasManage = props.managePlaces.length > 0;
  const moving = useLibraryOrderMoving(
    props.libraryOrder,
    libraries.map((library) => library.id),
    props.onLibraryOrderChange ?? keepNoChange,
  );
  const places = navigationPlaces(
    "rail",
    { isAdmin: hasManage, needsAttention: false },
    { order: moving.order, roomForFavorites },
  );
  const rows = accountRows("rail", {
    isAdmin: hasManage,
    showsDeveloperPages: props.showsDeveloperPages,
    canSwitchHousehold: props.onSwitchHousehold !== undefined,
  });
  const drawn = {
    places,
    current: currentPlace(places, route),
    libraries,
    accountRows: useAccountRowsDrawn(rows, props),
  };
  return { drawn, moving };
}

/**
 * The rail's places below its Menu button, in navigation-places.ts's order: Home, the favorites
 * there is room for and Libraries in the area that is measured for them; then, at its foot, the
 * Cast and Watch Together signs until the bar for what plays elsewhere takes them (D722 §7), Manage
 * and Account.
 */
function RailPlaces(props: {
  readonly rail: NavigationRailProps;
  readonly drawn: NavigationDrawn;
  readonly areaRef: RefObject<HTMLDivElement | null>;
  readonly librariesRef: RefObject<HTMLDivElement | null>;
}): JSX.Element {
  const { rail, drawn, areaRef, librariesRef } = props;
  const isListOpen = rail.partOpen === "libraries";
  const isAt = (kind: NavigationPlace["kind"]): boolean => drawn.current?.kind === kind;
  const has = (kind: NavigationPlace["kind"]): boolean =>
    drawn.places.some((place) => place.kind === kind);
  return (
    <>
      <div ref={areaRef} className="navigation__area">
        <HomePlace isCurrent={isAt("home")} />
        <FavoritePlaces drawn={drawn} />
        <RailLibraries
          ref={librariesRef}
          libraries={drawn.libraries}
          isCurrent={isAt("libraries")}
          isListOpen={isListOpen}
          onListOpenChange={(isOpen) => {
            rail.onPartOpenChange(isOpen ? "libraries" : undefined);
          }}
        />
      </div>
      <div className="navigation__signs">
        <StatusTray isAdmin={rail.isAdmin} canHostWatchTogether={rail.canHostWatchTogether} />
      </div>
      {has("manage") ? (
        <>
          <div className="navigation__divider" aria-hidden="true" />
          <RailManage isCurrent={isAt("manage")}>{rail.managePlaces}</RailManage>
        </>
      ) : null}
      <AccountMenu
        who={{ name: rail.signedInAs, realm: rail.realm }}
        rows={drawn.accountRows}
        isCurrent={isAt("account")}
      />
    </>
  );
}

/** The class of a rail's item, marked where it is the place the person is at. */
function itemClass(isCurrent: boolean): string {
  return isCurrent ? "navigation__item navigation__item--current" : "navigation__item";
}

/** Home, where focus starts as the app opens (openingMark), as it did on the banner's logo. */
function HomePlace(props: { readonly isCurrent: boolean }): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="navigation__place" {...openingMark}>
      <Link
        to={{ screen: "home" }}
        className={itemClass(props.isCurrent)}
        isCurrent={props.isCurrent}
      >
        <HomeIcon />
        <span className="navigation__name">{t("nav.home")}</span>
      </Link>
    </span>
  );
}

/**
 * The person's favorites the rail has room for, each a place of its own: its kind's icon over its
 * name, the whole name in its tooltip, for two libraries of a kind differ by name alone.
 */
function FavoritePlaces(props: { readonly drawn: NavigationDrawn }): JSX.Element {
  return (
    <>
      {librariesShown(props.drawn).map((library) => {
        const isCurrent = isAtLibrary(props.drawn, library);
        return (
          <Link
            key={library.id}
            to={{ screen: "browse", library: library.id }}
            className={itemClass(isCurrent)}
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

/** What a rail's item shows: its icon over its name. */
function ItemContent(props: { readonly icon: JSX.Element; readonly name: string }): JSX.Element {
  return (
    <>
      {props.icon}
      <span className="navigation__name">{props.name}</span>
    </>
  );
}

/**
 * The rail's Libraries: it opens the list of the person's libraries beside the rail
 * (libraries-list.tsx, D722 §5), and closes it again. It is always there, and marked while the
 * person is in a library the rail does not show. With one library it goes straight to its page, no
 * list of one; with none, or before they are read, to the libraries' page.
 */
function RailLibraries({
  ref,
  libraries,
  isCurrent,
  isListOpen,
  onListOpenChange,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly libraries: readonly LibraryBody[];
  readonly isCurrent: boolean;
  readonly isListOpen: boolean;
  readonly onListOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const content = (
    <ItemContent icon={<LibrariesIcon className="navigation__icon" />} name={t("nav.libraries")} />
  );
  const [only] = libraries;
  if (libraries.length < 2) {
    return (
      <Link
        to={only === undefined ? { screen: "browse" } : { screen: "browse", library: only.id }}
        className={itemClass(isCurrent)}
        isCurrent={isCurrent}
      >
        {content}
      </Link>
    );
  }
  return (
    <ButtonByRole
      ref={ref}
      className={itemClass(isCurrent)}
      aria-expanded={isListOpen}
      aria-haspopup="true"
      onClick={() => {
        onListOpenChange(!isListOpen);
      }}
    >
      {content}
    </ButtonByRole>
  );
}

/**
 * The rail's Manage, an admin's: its places in a list opened beside the rail, until Manage is a
 * page of its own with that list beside the page chosen (D722 §9). Marked on any of its pages.
 */
function RailManage(props: {
  readonly isCurrent: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const name = t("nav.manage");
  return (
    <DropDown
      label={name}
      opener={<ItemContent icon={<ManageIcon />} name={name} />}
      openerClassName={itemClass(props.isCurrent)}
      openerNaming={{}}
      isFromItsTop
      isBesideOpener
    >
      {props.children}
    </DropDown>
  );
}
