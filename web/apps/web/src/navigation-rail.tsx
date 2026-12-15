// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";

import { use, useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { focusContainerAttribute } from "./focus-engine.ts";
import { openingMark } from "./focus-navigation.ts";
import { AccountIcon, HomeIcon, LibrariesIcon, ManageIcon, WarningIcon } from "./icons.tsx";
import { LibrariesList } from "./libraries-list.tsx";
import type { LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { AccountCircle } from "./account-menu.tsx";
import { Link } from "./link.tsx";
import {
  keepingFocusedItemWhole,
  useFavoritesRoom,
  type NavigationPartOpen,
} from "./navigation-behaviour.ts";
import type { NavigationPlace } from "./navigation-places.ts";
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
 * The navigation of a window at least 600 px wide that is no television's (D722 §1): a rail at the
 * left, each item an icon over its name, and a panel that opens over the content at its Menu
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
  const { drawn, moving } = useNavigationDrawn("rail", props, useFavoritesRoom(areaRef));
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
      <div
        className="navigation__rail"
        inert={isAtPanel}
        ref={keepingFocusedItemWhole}
        {...{ [focusContainerAttribute]: "" }}
      >
        <MenuButton
          ref={menuButtonRef}
          isOpen={false}
          onPress={() => {
            props.onPartOpenChange("panel");
          }}
        />
        <RailPlaces rail={props} drawn={drawn} areaRef={areaRef} librariesRef={librariesRef} />
      </div>
      {/* The panel before the list: each moves focus as it opens or closes, and when the panel's
          Libraries opens the list, the list's move, the later, is the one that stays. */}
      <NavigationPanel
        isOpen={isAtPanel}
        onClose={closes("panel")}
        openerRef={menuButtonRef}
        realm={props.realm}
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
        moving={moving}
        currentLibraryId={route.screen === "browse" ? route.library : undefined}
      />
    </nav>
  );
}

/**
 * The rail's places below its Menu button, in navigation-places.ts's order: Home, the favorites
 * there is room for and Libraries in the area that is measured for them; then, at its foot,
 * Attention while anything needs an admin, Admin and Manage.
 */
function RailPlaces(props: {
  readonly rail: NavigationProps;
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
      {has("attention") ? (
        <RailAttention count={drawn.attentionCount} isCurrent={isAt("attention")} />
      ) : null}
      {has("admin") ? (
        <>
          <div className="navigation__divider" aria-hidden="true" />
          <RailAdmin isCurrent={isAt("admin")} />
        </>
      ) : null}
      <RailManage isCurrent={isAt("manage")} />
      {rail.signedInAs === undefined ? null : <RailWho name={rail.signedInAs} />}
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
 * The rail's Attention, an admin's, there only while something needs them (D722 §8): the warning's
 * icon over the word, in the warning's colour, its name saying how many things. It leads straight
 * to what needs attention.
 */
function RailAttention(props: {
  readonly count: number;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link
      to={{ screen: "needs-attention" }}
      className={`${itemClass(props.isCurrent)} navigation__item--attention`}
      isCurrent={props.isCurrent}
      label={attentionSaid(t, props.count)}
    >
      <ItemContent icon={<WarningIcon />} name={t("nav.attention")} />
    </Link>
  );
}

/**
 * The rail's Admin, an admin's: a link to Admin's address, which lists its pages beside the one
 * chosen (D722 §9, D725 §1). Marked on any of them.
 */
function RailAdmin(props: { readonly isCurrent: boolean }): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link
      to={{ screen: "admin" }}
      className={itemClass(props.isCurrent)}
      isCurrent={props.isCurrent}
    >
      <ItemContent icon={<ManageIcon />} name={t("nav.admin")} />
    </Link>
  );
}

/**
 * Who is signed in, at the rail's foot as at the open panel's (D726 §1): the person's circle alone,
 * a link to Switch user or sign out, which names itself with the person's name to a screen reader
 * and a hover.
 */
function RailWho(props: { readonly name: string }): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <div className="navigation__divider" aria-hidden="true" />
      <Link
        to={{ screen: "switch-user" }}
        className="navigation__item navigation__item--who"
        label={t("nav.whoLeadsTo", { name: props.name })}
      >
        <AccountCircle name={props.name} />
      </Link>
    </>
  );
}

/**
 * The rail's Manage, the person's own pages: a link to Manage's address, which opens in their
 * frame at the first of them (own-frame.tsx, D725 §1). Marked on any of them.
 */
function RailManage(props: { readonly isCurrent: boolean }): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link
      to={{ screen: "manage" }}
      className={itemClass(props.isCurrent)}
      isCurrent={props.isCurrent}
    >
      <ItemContent icon={<AccountIcon />} name={t("nav.manage")} />
    </Link>
  );
}
