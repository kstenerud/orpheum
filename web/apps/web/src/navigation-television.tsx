// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";
import "./navigation-television.css";

import { use, useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { AccountRowContent } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { ConfirmDialog } from "./confirm-button.tsx";
import { focusContainerAttribute, sideAttribute } from "./focus-engine.ts";
import { holdsArrowsAttribute } from "./focus-own-arrows.ts";
import { AccountIcon, HomeIcon, LibrariesIcon } from "./icons.tsx";
import { opensLibrariesListAttribute } from "./libraries-list-input.ts";
import { LibrariesList } from "./libraries-list.tsx";
import type { LibraryBody } from "./libraries-reached.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { Link } from "./link.tsx";
import type { LibraryOrder } from "./navigation-places.ts";
import { useFavoritesRoom } from "./navigation-behaviour.ts";
import { PanelRow, PanelWordmark } from "./navigation-panel.tsx";
import {
  isAtLibrary,
  librariesShown,
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { useTelevisionNavigation } from "./navigation-television-input.ts";
import type { Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { isUpdateKnown, useUpdate } from "./update.tsx";

/** What a television's navigation is drawn for: the navigation's, and its note of an update. */
export type NavigationTelevisionProps = NavigationProps & {
  /**
   * Where an admin administers, a list's entry said under the panel's Update row while an update
   * waits (D722 §11): a television lists no Manage page, so the row is a note and no link.
   */
  readonly updateNote: JSX.Element;
};

/**
 * A television's navigation (D722 §11): a rail at the left whose items are icons alone, Home, the
 * favorites there is room for, Libraries and Account, and a panel naming them that opens over the
 * content as focus reaches the rail, on the place the person is at. Both are shares of the width
 * (navigation-television.css). Right closes the panel, as a choice in it does; Back in a top-level
 * page opens it, and Back with it open asks "Leave Orpheum?" (navigation-television-input.ts). Its
 * Libraries opens the list of the person's libraries beside the rail, which closes back to the
 * panel. No Manage page is listed. Its places are navigation-places.ts's answer, drawn. Until the
 * shell's first read has answered it keeps its room, hidden and inert (D476).
 */
export function NavigationTelevision(props: NavigationTelevisionProps): JSX.Element {
  const { t } = useTranslation();
  const isFirstReadWaited = use(ShellReadContext).state === "waiting";
  const [isLeaveAsked, setIsLeaveAsked] = useState(false);
  const { partOpen, onPartOpenChange } = props;
  const navRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const { drawn, order } = useNavigationDrawn("television", props, useFavoritesRoom(areaRef));
  useTelevisionNavigation(
    { nav: navRef, rail: railRef, open: openRef, panel: panelRef, backdrop: backdropRef },
    {
      partOpen,
      onPartOpenChange,
      isLeaveAsked,
      onLeaveAsk: () => {
        setIsLeaveAsked(true);
      },
    },
  );
  return (
    <nav
      ref={navRef}
      className={navigationClass(isFirstReadWaited)}
      aria-label={t("nav.label")}
      inert={isFirstReadWaited}
    >
      <TelevisionRail
        ref={railRef}
        areaRef={areaRef}
        drawn={drawn}
        isInert={partOpen !== undefined}
        onLibrariesOpen={() => {
          onPartOpenChange("libraries");
        }}
      />
      <TelevisionOver
        backdropRef={backdropRef}
        openRef={openRef}
        panelRef={panelRef}
        navigation={props}
        drawn={drawn}
        order={order}
      />
      {isLeaveAsked ? (
        <LeaveAsked
          onClose={() => {
            setIsLeaveAsked(false);
          }}
        />
      ) : null}
    </nav>
  );
}

/** The class of a television's navigation, which keeps its room while the shell's first read waits. */
function navigationClass(isFirstReadWaited: boolean): string {
  return isFirstReadWaited
    ? "navigation navigation--television navigation--waiting"
    : "navigation navigation--television";
}

/**
 * What opens over the page: the list of the person's libraries beside the rail, which closes back
 * to the panel it opened from; the dimmed page behind the panel; and the panel with the signs at
 * its head, in the one box its keys are heard in (navigation-television-input.ts).
 */
function TelevisionOver({
  backdropRef,
  openRef,
  panelRef,
  navigation,
  drawn,
  order,
}: {
  readonly backdropRef: RefObject<HTMLDivElement | null>;
  readonly openRef: RefObject<HTMLDivElement | null>;
  readonly panelRef: RefObject<HTMLDivElement | null>;
  readonly navigation: NavigationTelevisionProps;
  readonly drawn: NavigationDrawn;
  readonly order: LibraryOrder;
}): JSX.Element {
  const route = useRoute();
  const librariesRowRef = useRef<HTMLDivElement>(null);
  const { partOpen, onPartOpenChange } = navigation;
  return (
    <>
      <LibrariesList
        isOpen={partOpen === "libraries"}
        onClose={() => {
          onPartOpenChange((now) => (now === "libraries" ? "panel" : now));
        }}
        openerRef={librariesRowRef}
        libraries={drawn.libraries}
        order={order}
        currentLibraryId={route.screen === "browse" ? route.library : undefined}
      />
      <div ref={backdropRef} className="navigation__backdrop" hidden={partOpen !== "panel"} />
      <div ref={openRef} className="navigation__open">
        <TelevisionPanel
          ref={panelRef}
          librariesRowRef={librariesRowRef}
          navigation={navigation}
          drawn={drawn}
        />
        <CastsKeptOnEveryPage />
      </div>
    </>
  );
}

/**
 * The question Back asks with the panel open (D722 §11): the confirm, plain, for leaving loses
 * nothing, Cancel first and focused. Leaving goes back to what the browser showed before the app.
 */
function LeaveAsked(props: { readonly onClose: () => void }): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  return (
    <ConfirmDialog
      question={t("nav.leaveAsked")}
      consequence={t("nav.leaveConsequence")}
      confirmLabel={t("nav.leave")}
      isHarmless
      onConfirm={navigation.leaveApp}
      onClose={props.onClose}
    />
  );
}

/** The class of a rail's item, marked where it is the place the person is at. */
function itemClass(isCurrent: boolean): string {
  return isCurrent ? "navigation__item navigation__item--current" : "navigation__item";
}

/** Where the Libraries place leads with no list to open: the one library's page, else Libraries'. */
function librariesRoute(libraries: readonly LibraryBody[]): Route {
  const [only] = libraries;
  return only === undefined ? { screen: "browse" } : { screen: "browse", library: only.id };
}

/**
 * The rail: each place its icon alone, named for a screen reader and a pointer's hover, the panel
 * naming them as soon as focus is here. Home, the favorites the area has room for and Libraries,
 * then Account at its foot. A remote never presses one, the panel taking focus first; a pointer's
 * press goes to the place, and on Libraries opens the list. Inert while anything is open over the
 * page, so focus stays in what is open.
 */
function TelevisionRail({
  ref,
  areaRef,
  drawn,
  isInert,
  onLibrariesOpen,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly areaRef: RefObject<HTMLDivElement | null>;
  readonly drawn: NavigationDrawn;
  readonly isInert: boolean;
  readonly onLibrariesOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const isAt = (kind: "home" | "libraries" | "manage"): boolean => drawn.current?.kind === kind;
  return (
    <div
      ref={ref}
      className="navigation__rail"
      inert={isInert}
      {...{ [focusContainerAttribute]: "", [sideAttribute]: "left" }}
    >
      <div ref={areaRef} className="navigation__area">
        <Link
          to={{ screen: "home" }}
          className={itemClass(isAt("home"))}
          isCurrent={isAt("home")}
          label={t("nav.home")}
        >
          <HomeIcon />
        </Link>
        {librariesShown(drawn).map((library) => (
          <Link
            key={library.id}
            to={{ screen: "browse", library: library.id }}
            className={itemClass(isAtLibrary(drawn, library))}
            isCurrent={isAtLibrary(drawn, library)}
            label={library.name}
          >
            <LibraryKindGlyph kind={library.kind} className="navigation__icon" />
          </Link>
        ))}
        <RailLibraries
          libraries={drawn.libraries}
          isCurrent={isAt("libraries")}
          onOpen={onLibrariesOpen}
        />
      </div>
      <Link
        to={{ screen: "account" }}
        className={itemClass(isAt("manage"))}
        isCurrent={isAt("manage")}
        label={t("nav.accountMenu")}
      >
        <AccountIcon />
      </Link>
    </div>
  );
}

/** The rail's Libraries: a pointer's way to the list, or to the page where there is no list of one. */
function RailLibraries(props: {
  readonly libraries: readonly LibraryBody[];
  readonly isCurrent: boolean;
  readonly onOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const name = t("nav.libraries");
  const icon = <LibrariesIcon className="navigation__icon" />;
  if (props.libraries.length < 2) {
    return (
      <Link
        to={librariesRoute(props.libraries)}
        className={itemClass(props.isCurrent)}
        isCurrent={props.isCurrent}
        label={name}
      >
        {icon}
      </Link>
    );
  }
  return (
    <ButtonByRole
      className={itemClass(props.isCurrent)}
      aria-label={name}
      title={name}
      aria-haspopup="true"
      onClick={props.onOpen}
      {...{ [opensLibrariesListAttribute]: "" }}
    >
      {icon}
    </ButtonByRole>
  );
}

/**
 * The panel, drawn once and hidden while closed (D722 §11, the handoff's order): the wordmark and
 * the household; Home, the favorites the rail shows and Libraries; for an admin while an update
 * waits, the Update row and where they administer; and at its foot This device and Account. It
 * keeps every arrow pressed in it, the page under it being inert (holdsArrowsAttribute).
 */
function TelevisionPanel({
  ref,
  librariesRowRef,
  navigation,
  drawn,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly librariesRowRef: RefObject<HTMLDivElement | null>;
  readonly navigation: NavigationTelevisionProps;
  readonly drawn: NavigationDrawn;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <div
      ref={ref}
      className="navigation__panel"
      hidden={navigation.partOpen !== "panel"}
      {...{ [focusContainerAttribute]: "", [holdsArrowsAttribute]: "" }}
    >
      <div className="navigation__panel-head">
        <PanelWordmark realm={navigation.realm} />
      </div>
      <ul className="navigation__rows">
        <PanelRow
          to={{ screen: "home" }}
          icon={<HomeIcon />}
          name={t("nav.home")}
          isCurrent={drawn.current?.kind === "home"}
        />
        {librariesShown(drawn).map((library) => (
          <PanelRow
            key={library.id}
            to={{ screen: "browse", library: library.id }}
            icon={<LibraryKindGlyph kind={library.kind} className="navigation__icon" />}
            name={library.name}
            isCurrent={isAtLibrary(drawn, library)}
          />
        ))}
        <PanelLibraries
          ref={librariesRowRef}
          drawn={drawn}
          onOpen={() => {
            navigation.onPartOpenChange("libraries");
          }}
        />
      </ul>
      <UpdateWaiting isAdmin={navigation.isAdmin} note={navigation.updateNote} />
      <div className="navigation__gap" />
      <OwnRows drawn={drawn} />
    </div>
  );
}

/** At the panel's foot, the person's own: This device and Account, each the way to its page. */
function OwnRows(props: { readonly drawn: NavigationDrawn }): JSX.Element {
  const { t } = useTranslation();
  const { drawn } = props;
  return (
    <ul className="navigation__rows navigation__rows--own" aria-label={t("nav.own")}>
      {drawn.accountRows.map((row) =>
        "to" in row.does ? (
          <li key={row.row}>
            <Link
              to={row.does.to}
              className={ownRowClass(row.row === "account" && drawn.current?.kind === "manage")}
            >
              {/* A television's row says Account, as its tab does: Your account is Manage's word. */}
              <AccountRowContent
                drawn={row.row === "account" ? { ...row, name: t("nav.accountMenu") } : row}
              />
            </Link>
          </li>
        ) : null,
      )}
    </ul>
  );
}

/** The class of a row of the person's own, marked where it is the place the person is at. */
function ownRowClass(isCurrent: boolean): string {
  return isCurrent ? "navigation__row navigation__row--current" : "navigation__row";
}

/**
 * The panel's Libraries: it opens the list of the person's libraries beside the rail, with focus on
 * the one the person is in, and is marked while they are in a library the rail does not show. With
 * fewer than two libraries it is the way to the one's page, or to the Libraries page.
 */
function PanelLibraries({
  ref,
  drawn,
  onOpen,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly drawn: NavigationDrawn;
  readonly onOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const isCurrent = drawn.current?.kind === "libraries";
  const icon = <LibrariesIcon className="navigation__icon" />;
  if (drawn.libraries.length < 2) {
    return (
      <PanelRow
        to={librariesRoute(drawn.libraries)}
        icon={icon}
        name={t("nav.libraries")}
        isCurrent={isCurrent}
      />
    );
  }
  return (
    <li>
      <ButtonByRole
        ref={ref}
        className={ownRowClass(isCurrent)}
        aria-haspopup="true"
        onClick={onOpen}
        {...{ [opensLibrariesListAttribute]: "" }}
      >
        {icon}
        <span className="navigation__row-name">{t("nav.libraries")}</span>
      </ButtonByRole>
    </li>
  );
}

/**
 * For an admin while an update waits (D722 §11): Update, marked new, and under it where they
 * administer. A note and no link: a television lists no Manage page. Nothing otherwise.
 */
function UpdateWaiting(props: {
  readonly isAdmin: boolean;
  readonly note: JSX.Element;
}): JSX.Element | null {
  const { t } = useTranslation();
  const update = useUpdate(props.isAdmin);
  if (!props.isAdmin || !isUpdateKnown(update.state === "loaded" ? update.value : undefined)) {
    return null;
  }
  return (
    <>
      <div className="navigation__divider" aria-hidden="true" />
      <ul className="navigation__notes">
        <li className="navigation__update">
          <span className="navigation__row-name">{t("nav.update")}</span>
          <span className="navigation__new">{t("nav.updateNew")}</span>
        </li>
        {props.note}
      </ul>
    </>
  );
}
