// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { AccountCircle, AccountWho } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { entryAttribute } from "./focus-engine.ts";
import { openingMark } from "./focus-navigation.ts";
import { AccountIcon, HomeIcon, LibrariesIcon } from "./icons.tsx";
import { opensLibrariesListAttribute } from "./libraries-list-input.ts";
import type { LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { Link } from "./link.tsx";
import type { NavigationForm } from "./navigation-places.ts";
import {
  attentionNamed,
  AttentionBadged,
  isAtLibrary,
  librariesShown,
  ServerPlaceIcon,
  serverSaid,
  type NavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import type { Route } from "./router.ts";

/**
 * What draws the places: a form's bar, or the panel that names them, a rail's, a phone's and a
 * television's alike.
 */
export type PlacesLook = NavigationForm | "panel";

/** How a look draws a place: all that differs between a bar's item and a panel's row (placeLooks). */
interface PlaceLook {
  /** The place's class: a rail's item, a tab of a phone's bar, or a panel's row. */
  readonly itemClass: string;
  /** The place's classes where it is the place the person is at, written whole (shell.spec.ts). */
  readonly currentClass: string;
  /** The classes of You, the person's circle where an icon stands, and those where they are at it. */
  readonly whoClass: string;
  readonly whoCurrentClass: string;
  /** The class of a place's name. */
  readonly nameClass: "navigation__name" | "navigation__row-name";
  /** Whether a place shows its name; where not, the name is its label alone. */
  readonly isNamed: boolean;
  /**
   * Whether the places are rows of lists, their names beside their icons and whole, who is signed
   * in named beside their circle: a panel's. A bar's are items in a column or a row, a library's
   * name, which may be cut short under its icon, said whole to a screen reader and a pointer.
   */
  readonly isListed: boolean;
  /** Whether Home is where focus starts as the app opens (openingMark). */
  readonly isHomeOpening: boolean;
  /**
   * Whether an arrow entering the bar from the page lands on the place the person is at, as a
   * television's panel opens on it (the owner, 2026-12-16: "the same ... behavior as the tv").
   */
  readonly isCurrentEntered: boolean;
}

const itemLook = {
  itemClass: "navigation__item",
  currentClass: "navigation__item navigation__item--current",
  whoClass: "navigation__item navigation__item--who",
  whoCurrentClass: "navigation__item navigation__item--who navigation__item--current",
  nameClass: "navigation__name",
  isListed: false,
} as const;

/**
 * Each look of a place (D722 §1, §11), the one table a place's classes are written in
 * (navigation-duplications.test.ts). A television's items are icons alone, its panel naming the
 * places as soon as focus is on its rail, and its Home is no start of the app's focus, which would
 * open the panel over the page the app opens on. A panel opens with focus on the place the person
 * is at by its own hand (usePanelFocus), and marks no entry.
 */
const placeLooks: Readonly<Record<PlacesLook, PlaceLook>> = {
  rail: { ...itemLook, isNamed: true, isHomeOpening: true, isCurrentEntered: true },
  tabs: {
    ...itemLook,
    itemClass: "navigation__tab",
    currentClass: "navigation__tab navigation__tab--current",
    whoClass: "navigation__tab navigation__tab--who",
    whoCurrentClass: "navigation__tab navigation__tab--who navigation__tab--current",
    isNamed: true,
    isHomeOpening: true,
    isCurrentEntered: false,
  },
  television: { ...itemLook, isNamed: false, isHomeOpening: false, isCurrentEntered: false },
  panel: {
    itemClass: "navigation__row",
    currentClass: "navigation__row navigation__row--current",
    whoClass: "navigation__row navigation__row--who",
    whoCurrentClass: "navigation__row navigation__row--who navigation__row--current",
    nameClass: "navigation__row-name",
    isNamed: true,
    isListed: true,
    isHomeOpening: false,
    isCurrentEntered: false,
  },
};

/** The class of a look's place, marked where it is the place the person is at. */
export function placeClassOf(look: PlacesLook, isCurrent: boolean): string {
  return isCurrent ? placeLooks[look].currentClass : placeLooks[look].itemClass;
}

/** What a place shows: its icon, and its name where the look names its places. */
function ItemContent(props: {
  readonly look: PlacesLook;
  readonly icon: JSX.Element;
  readonly name: string;
}): JSX.Element {
  const look = placeLooks[props.look];
  return (
    <>
      {props.icon}
      {look.isNamed ? <span className={look.nameClass}>{props.name}</span> : null}
    </>
  );
}

/** Places that follow one another: a list of rows where the look lists them, else as they come. */
function Places(props: { readonly look: PlacesLook; readonly children: ReactNode }): ReactNode {
  return placeLooks[props.look].isListed ? (
    <ul className="navigation__rows">{props.children}</ul>
  ) : (
    props.children
  );
}

/** One place among its fellows: a row of their list where the look lists them. */
function Place(props: { readonly look: PlacesLook; readonly children: JSX.Element }): JSX.Element {
  return placeLooks[props.look].isListed ? <li>{props.children}</li> : props.children;
}

/**
 * A place that is a link. It is called what `said` says to a screen reader and a pointer's hover,
 * where its name is not all there is to say; where the look shows no name, it is called its name.
 */
function PlaceItem(props: {
  readonly look: PlacesLook;
  readonly to: Route;
  readonly icon: JSX.Element;
  readonly name: string;
  readonly said?: string | undefined;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { name } = props;
  const look = placeLooks[props.look];
  return (
    <Place look={props.look}>
      <Link
        to={props.to}
        className={placeClassOf(props.look, props.isCurrent)}
        isCurrent={props.isCurrent}
        isEntry={props.isCurrent && look.isCurrentEntered}
        label={props.said ?? (look.isNamed ? undefined : name)}
      >
        <ItemContent look={props.look} icon={props.icon} name={name} />
      </Link>
    </Place>
  );
}

/** What draws the places is told. */
interface PlacesProps {
  readonly look: PlacesLook;
  /** The places of the form the look stands in: a panel's are its rail's. */
  readonly drawn: NavigationDrawn;
  readonly navigation: NavigationProps;
}

/** What the Libraries place is told beside. */
interface LibrariesPlaceProps {
  /** The Libraries place, for whoever opens the list at it and returns focus to it. */
  readonly librariesRef?: RefObject<HTMLDivElement | null> | undefined;
  /** What a press on Libraries does where it is not the bar's own: a panel's closes the panel. */
  readonly onLibrariesPress?: (() => void) | undefined;
}

/**
 * The first places of every look, a rail's, a phone's tabs, a television's rail and a panel alike,
 * in navigation-places.ts's order: Home, the favorites the form shows, each its kind's icon and
 * called its whole name, for two libraries of a kind differ by name alone, and Libraries where the
 * form has it.
 */
export function MainPlaces(props: PlacesProps & LibrariesPlaceProps): JSX.Element {
  const { t } = useTranslation();
  const { look, drawn } = props;
  const home = (
    <PlaceItem
      look={look}
      to={{ screen: "home" }}
      icon={<HomeIcon />}
      name={t("nav.home")}
      isCurrent={drawn.current?.kind === "home"}
    />
  );
  return (
    <Places look={look}>
      {placeLooks[look].isHomeOpening ? (
        <span className="navigation__place" {...openingMark}>
          {home}
        </span>
      ) : (
        home
      )}
      {librariesShown(drawn).map((library) => (
        <PlaceItem
          key={library.id}
          look={look}
          to={{ screen: "browse", library: library.id }}
          icon={<LibraryKindGlyph kind={library.kind} className="navigation__icon" />}
          name={library.name}
          said={placeLooks[look].isListed ? undefined : library.name}
          isCurrent={isAtLibrary(drawn, library)}
        />
      ))}
      {drawn.places.some((place) => place.kind === "libraries") ? (
        <LibrariesPlace {...props} />
      ) : null}
    </Places>
  );
}

/** Where the Libraries place leads with no list to open: the one library's page, else Libraries'. */
function librariesRoute(libraries: readonly LibraryBody[]): Route {
  const [only] = libraries;
  return only === undefined ? { screen: "browse" } : { screen: "browse", library: only.id };
}

/**
 * Libraries (D722 §5, D725 §4): on a bar it opens the list of the person's libraries
 * (libraries-list.tsx), and closes it again; a panel's opens it as its caller says. Marked while
 * the person is in a library the form does not show. With one library it goes straight to its
 * page, no list of one; with none, or before they are read, to the libraries' page.
 */
function LibrariesPlace(props: PlacesProps & LibrariesPlaceProps): JSX.Element {
  const { t } = useTranslation();
  const { drawn, navigation } = props;
  const look = placeLooks[props.look];
  const name = t("nav.libraries");
  const icon = <LibrariesIcon className="navigation__icon" />;
  const isCurrent = drawn.current?.kind === "libraries";
  if (drawn.libraries.length < 2) {
    return (
      <PlaceItem
        look={props.look}
        to={librariesRoute(drawn.libraries)}
        icon={icon}
        name={name}
        isCurrent={isCurrent}
      />
    );
  }
  const said = look.isNamed ? {} : { "aria-label": name, title: name };
  const opensOrCloses = (): void => {
    navigation.onPartOpenChange((now) => (now === "libraries" ? undefined : "libraries"));
  };
  return (
    <Place look={props.look}>
      <ButtonByRole
        {...(props.librariesRef === undefined ? {} : { ref: props.librariesRef })}
        className={placeClassOf(props.look, isCurrent)}
        aria-expanded={navigation.partOpen === "libraries"}
        aria-haspopup="true"
        onClick={props.onLibrariesPress ?? opensOrCloses}
        {...said}
        {...(isCurrent && look.isCurrentEntered ? { [entryAttribute]: "" } : {})}
        {...{ [opensLibrariesListAttribute]: "" }}
      >
        <ItemContent look={props.look} icon={icon} name={name} />
      </ButtonByRole>
    </Place>
  );
}

/**
 * The foot of a rail and of a panel, a desktop's and a television's alike (the owner, 2026-12-16:
 * a television shows "the same things the other devices do"): Server for an admin, a link to its
 * address, which lists its pages (D722 §9, D725 §1), and says what needs them; and below it You
 * (YouPlace, the mockup's row A).
 */
function FootPlaces(props: PlacesProps): JSX.Element {
  const { t } = useTranslation();
  const { look, drawn } = props;
  return (
    <>
      {drawn.places.some((place) => place.kind === "admin") ? (
        <>
          <div className="navigation__divider" aria-hidden="true" />
          <Places look={look}>
            <PlaceItem
              look={look}
              to={{ screen: "admin" }}
              icon={<ServerPlaceIcon attentionCount={drawn.attentionCount} />}
              name={t("nav.admin")}
              said={serverSaid(t, drawn.attentionCount)}
              isCurrent={drawn.current?.kind === "admin"}
            />
          </Places>
        </>
      ) : null}
      <YouPlace look={look} drawn={drawn} navigation={props.navigation} />
    </>
  );
}

/**
 * You, the person's own pages (D755 §1, R82): their account, this device, Switch user or sign out
 * and the rest of You's list (accountRows), at Manage's address. Its icon is the person's circle
 * once someone is signed in; a panel's row is the circle beside the name over the household
 * (D724 §5). A phone's tab, its list holding Server, carries Server's mark while anything needs
 * the admin, and says so (D722 §8).
 */
export function YouPlace(props: PlacesProps): JSX.Element {
  const { t } = useTranslation();
  const look = placeLooks[props.look];
  const isCurrent = props.drawn.current?.kind === "manage";
  const name = t("nav.own");
  const attentionCount = props.look === "tabs" ? props.drawn.attentionCount : 0;
  const said = attentionNamed(t, name, attentionCount);
  const link = (
    <Link
      to={{ screen: "manage" }}
      className={isCurrent ? look.whoCurrentClass : look.whoClass}
      isCurrent={isCurrent}
      isEntry={isCurrent && look.isCurrentEntered}
      // Named by its words alone where an item is, not by the circle's initial beside them; a
      // panel's row is named by who is signed in, which it draws.
      label={look.isListed && said === name ? undefined : said}
    >
      <YouContent look={props.look} navigation={props.navigation} said={{ name, attentionCount }} />
    </Link>
  );
  if (look.isListed) {
    return <div className="navigation__who">{link}</div>;
  }
  return props.look === "tabs" ? (
    link
  ) : (
    <>
      <div className="navigation__divider" aria-hidden="true" />
      {link}
    </>
  );
}

/**
 * What You's link holds: a panel's who is signed in to which household, else the person's circle
 * (an icon until someone is) badged while it carries Server's mark, and its name where the look
 * names places.
 */
function YouContent(props: {
  readonly look: PlacesLook;
  readonly navigation: PlacesProps["navigation"];
  readonly said: { readonly name: string; readonly attentionCount: number };
}): JSX.Element {
  const { signedInAs: who, realm } = props.navigation;
  if (placeLooks[props.look].isListed && who !== undefined) {
    return <AccountWho name={who} realm={realm} />;
  }
  const icon = (
    <AttentionBadged attentionCount={props.said.attentionCount}>
      {who === undefined ? <AccountIcon /> : <AccountCircle name={who} />}
    </AttentionBadged>
  );
  return <ItemContent look={props.look} icon={icon} name={props.said.name} />;
}

/**
 * A rail's places, a desktop's and a television's alike: the first of them in the area that takes
 * the height the foot leaves and is measured for how many favorites fit (useFavoritesRoom), then the
 * foot.
 */
export function RailPlaces(
  props: Omit<PlacesProps, "look"> & {
    readonly form: "rail" | "television";
    readonly areaRef: RefObject<HTMLDivElement | null>;
    readonly librariesRef?: RefObject<HTMLDivElement | null> | undefined;
  },
): JSX.Element {
  const { areaRef, form, ...places } = props;
  return (
    <>
      <div ref={areaRef} className="navigation__area">
        <MainPlaces look={form} {...places} />
      </div>
      <FootPlaces look={form} drawn={props.drawn} navigation={props.navigation} />
    </>
  );
}

/**
 * A panel's places, a rail's, a phone's and a television's alike, each where the rail has it, its
 * name now beside its icon (the owner, 2026-12-15: "When I expand the rail, things jump to new
 * places"): Home, the favorites the rail shows and Libraries, in the area that scrolls; and the
 * foot. A library the rail does not show is not here either (D725 §4): Libraries leads to it.
 */
export function PanelPlaces(
  props: Omit<PlacesProps, "look"> & {
    /** Opens the list of the person's libraries, from the Libraries row (D725 §4). */
    readonly onLibrariesOpen: () => void;
    /** The Libraries row, where focus returns as the list opened at it closes. */
    readonly librariesRowRef?: RefObject<HTMLDivElement | null> | undefined;
  },
): JSX.Element {
  return (
    <>
      <div className="navigation__panel-area">
        <MainPlaces
          look="panel"
          drawn={props.drawn}
          navigation={props.navigation}
          librariesRef={props.librariesRowRef}
          onLibrariesPress={props.onLibrariesOpen}
        />
      </div>
      <FootPlaces look="panel" drawn={props.drawn} navigation={props.navigation} />
    </>
  );
}
