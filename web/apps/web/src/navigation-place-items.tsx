// SPDX-License-Identifier: MPL-2.0

import type { JSX, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { AccountCircle } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { entryAttribute } from "./focus-engine.ts";
import { openingMark } from "./focus-navigation.ts";
import { AccountIcon, HomeIcon, LibrariesIcon } from "./icons.tsx";
import { opensLibrariesListAttribute } from "./libraries-list-input.ts";
import type { LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { Link } from "./link.tsx";
import type { NavigationForm, NavigationPlace } from "./navigation-places.ts";
import {
  isAtLibrary,
  librariesShown,
  ServerPlaceIcon,
  serverSaid,
  type NavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import type { Route } from "./router.ts";
import { useRoute } from "./services.ts";

/** How a form draws the items of its bar: all that differs between the three (placeLooks). */
interface PlaceLook {
  /** The item's class: a rail's item, or a tab of a phone's bar. */
  readonly itemClass: "navigation__item" | "navigation__tab";
  /** The item's classes where it is the place the person is at, written whole (shell.spec.ts). */
  readonly currentClass: string;
  /** Whether an item shows its name under its icon; where not, the name is its label alone. */
  readonly isNamed: boolean;
  /** Whether Home is where focus starts as the app opens (openingMark). */
  readonly isHomeOpening: boolean;
  /**
   * Whether an arrow entering the bar from the page lands on the place the person is at, as a
   * television's panel opens on it (the owner, 2026-12-16: "the same ... behavior as the tv").
   */
  readonly isCurrentEntered: boolean;
}

/**
 * Each form's look of an item (D722 §1, §11). A television's items are icons alone, its panel naming
 * the places as soon as focus is on its rail, and its Home is no start of the app's focus, which
 * would open the panel over the page the app opens on.
 */
const placeLooks: Readonly<Record<NavigationForm, PlaceLook>> = {
  rail: {
    itemClass: "navigation__item",
    currentClass: "navigation__item navigation__item--current",
    isNamed: true,
    isHomeOpening: true,
    isCurrentEntered: true,
  },
  tabs: {
    itemClass: "navigation__tab",
    currentClass: "navigation__tab navigation__tab--current",
    isNamed: true,
    isHomeOpening: true,
    isCurrentEntered: false,
  },
  television: {
    itemClass: "navigation__item",
    currentClass: "navigation__item navigation__item--current",
    isNamed: false,
    isHomeOpening: false,
    isCurrentEntered: false,
  },
};

/** The class of a form's item, marked where it is the place the person is at. */
function itemClassOf(form: NavigationForm, isCurrent: boolean): string {
  const look = placeLooks[form];
  return isCurrent ? look.currentClass : look.itemClass;
}

/** What an item shows: its icon, over its name where the form names its items. */
function ItemContent(props: {
  readonly form: NavigationForm;
  readonly icon: JSX.Element;
  readonly name: string;
}): JSX.Element {
  return (
    <>
      {props.icon}
      {placeLooks[props.form].isNamed ? (
        <span className="navigation__name">{props.name}</span>
      ) : null}
    </>
  );
}

/**
 * An item of a form's bar that is a link to a place. It is called what `said` says to a screen
 * reader and a pointer's hover, where its name under its icon is not all there is to say; where the
 * form shows no name, it is called its name.
 */
function PlaceItem(props: {
  readonly form: NavigationForm;
  readonly to: Route;
  readonly icon: JSX.Element;
  readonly name: string;
  readonly said?: string | undefined;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { form, name } = props;
  return (
    <Link
      to={props.to}
      className={itemClassOf(form, props.isCurrent)}
      isCurrent={props.isCurrent}
      isEntry={props.isCurrent && placeLooks[form].isCurrentEntered}
      label={props.said ?? (placeLooks[form].isNamed ? undefined : name)}
    >
      <ItemContent form={form} icon={props.icon} name={name} />
    </Link>
  );
}

/** What a form's bar is told to draw its places. */
interface PlacesProps {
  readonly form: NavigationForm;
  readonly drawn: NavigationDrawn;
  readonly navigation: NavigationProps;
}

/**
 * The first places of every form's bar, a rail's, a phone's tabs and a television's rail alike, in
 * navigation-places.ts's order: Home, the favorites the form shows, each its kind's icon and called
 * its whole name, for two libraries of a kind differ by name alone, and Libraries where the form
 * has it.
 */
export function MainPlaces(
  props: PlacesProps & {
    /** The Libraries item, for whoever opens the list at it and returns focus to it. */
    readonly librariesRef?: RefObject<HTMLDivElement | null> | undefined;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { form, drawn } = props;
  const home = (
    <PlaceItem
      form={form}
      to={{ screen: "home" }}
      icon={<HomeIcon />}
      name={t("nav.home")}
      isCurrent={drawn.current?.kind === "home"}
    />
  );
  return (
    <>
      {placeLooks[form].isHomeOpening ? (
        <span className="navigation__place" {...openingMark}>
          {home}
        </span>
      ) : (
        home
      )}
      {librariesShown(drawn).map((library) => (
        <PlaceItem
          key={library.id}
          form={form}
          to={{ screen: "browse", library: library.id }}
          icon={<LibraryKindGlyph kind={library.kind} className="navigation__icon" />}
          name={library.name}
          said={library.name}
          isCurrent={isAtLibrary(drawn, library)}
        />
      ))}
      {drawn.places.some((place) => place.kind === "libraries") ? (
        <LibrariesPlace {...props} />
      ) : null}
    </>
  );
}

/** Where the Libraries place leads with no list to open: the one library's page, else Libraries'. */
export function librariesRoute(libraries: readonly LibraryBody[]): Route {
  const [only] = libraries;
  return only === undefined ? { screen: "browse" } : { screen: "browse", library: only.id };
}

/**
 * A bar's Libraries (D722 §5): it opens the list of the person's libraries (libraries-list.tsx), and
 * closes it again. Marked while the person is in a library the bar does not show. With one library
 * it goes straight to its page, no list of one; with none, or before they are read, to the
 * libraries' page.
 */
function LibrariesPlace(
  props: PlacesProps & { readonly librariesRef?: RefObject<HTMLDivElement | null> | undefined },
): JSX.Element {
  const { t } = useTranslation();
  const { form, drawn, navigation } = props;
  const name = t("nav.libraries");
  const icon = <LibrariesIcon className="navigation__icon" />;
  const isCurrent = drawn.current?.kind === "libraries";
  if (drawn.libraries.length < 2) {
    return (
      <PlaceItem
        form={form}
        to={librariesRoute(drawn.libraries)}
        icon={icon}
        name={name}
        isCurrent={isCurrent}
      />
    );
  }
  const said = placeLooks[form].isNamed ? {} : { "aria-label": name, title: name };
  return (
    <ButtonByRole
      {...(props.librariesRef === undefined ? {} : { ref: props.librariesRef })}
      className={itemClassOf(form, isCurrent)}
      aria-expanded={navigation.partOpen === "libraries"}
      aria-haspopup="true"
      onClick={() => {
        navigation.onPartOpenChange((now) => (now === "libraries" ? undefined : "libraries"));
      }}
      {...said}
      {...(isCurrent && placeLooks[form].isCurrentEntered ? { [entryAttribute]: "" } : {})}
      {...{ [opensLibrariesListAttribute]: "" }}
    >
      <ItemContent form={form} icon={icon} name={name} />
    </ButtonByRole>
  );
}

/**
 * The foot of a rail, a desktop's and a television's alike (the owner, 2026-12-16: a television
 * shows "the same things the other devices do"): Admin for an admin, a link to its address, which
 * lists its pages (D722 §9, D725 §1), and says what needs them; Manage, the person's own pages
 * (D725 §1); and who is signed in, the person's circle alone, a link to Switch user or sign out
 * that names itself with the person's name (D726 §1), marked while the person is at that page.
 */
function FootPlaces(props: PlacesProps): JSX.Element {
  const { t } = useTranslation();
  const { form, drawn } = props;
  const who = props.navigation.signedInAs;
  const isAt = (kind: NavigationPlace["kind"]): boolean => drawn.current?.kind === kind;
  // Switch user or sign out is no place of the bar's order, yet the person is at it, and its
  // circle says so as any item does (the owner, 2026-12-16).
  const isAtWho = useRoute().screen === "switch-user";
  return (
    <>
      {drawn.places.some((place) => place.kind === "admin") ? (
        <>
          <div className="navigation__divider" aria-hidden="true" />
          <PlaceItem
            form={form}
            to={{ screen: "admin" }}
            icon={<ServerPlaceIcon attentionCount={drawn.attentionCount} />}
            name={t("nav.admin")}
            said={serverSaid(t, drawn.attentionCount)}
            isCurrent={isAt("admin")}
          />
        </>
      ) : null}
      <PlaceItem
        form={form}
        to={{ screen: "manage" }}
        icon={<AccountIcon />}
        name={t("nav.manage")}
        isCurrent={isAt("manage")}
      />
      {who === undefined ? null : (
        <>
          <div className="navigation__divider" aria-hidden="true" />
          <Link
            to={{ screen: "switch-user" }}
            className={
              isAtWho
                ? "navigation__item navigation__item--who navigation__item--current"
                : "navigation__item navigation__item--who"
            }
            isCurrent={isAtWho}
            isEntry={isAtWho && placeLooks[form].isCurrentEntered}
            label={t("nav.whoLeadsTo", { name: who })}
          >
            <AccountCircle name={who} />
          </Link>
        </>
      )}
    </>
  );
}

/**
 * A rail's places, a desktop's and a television's alike: the first of them in the area that takes
 * the height the foot leaves and is measured for how many favorites fit (useFavoritesRoom), then the
 * foot.
 */
export function RailPlaces(
  props: PlacesProps & {
    readonly areaRef: RefObject<HTMLDivElement | null>;
    readonly librariesRef?: RefObject<HTMLDivElement | null> | undefined;
  },
): JSX.Element {
  const { areaRef, ...places } = props;
  return (
    <>
      <div ref={areaRef} className="navigation__area">
        <MainPlaces {...places} />
      </div>
      <FootPlaces form={props.form} drawn={props.drawn} navigation={props.navigation} />
    </>
  );
}
