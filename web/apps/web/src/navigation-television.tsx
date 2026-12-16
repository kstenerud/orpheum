// SPDX-License-Identifier: MPL-2.0

import "./navigation-rail.css";
import "./navigation-television.css";

import { use, useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { focusContainerAttribute, sideAttribute } from "./focus-engine.ts";
import { holdsArrowsAttribute } from "./focus-own-arrows.ts";
import { LibrariesList } from "./libraries-list.tsx";
import type { LibraryOrder } from "./navigation-places.ts";
import { useFavoritesRoom } from "./navigation-behaviour.ts";
import { PanelPlaces, PanelWordmark } from "./navigation-panel.tsx";
import {
  type NavigationDrawn,
  useNavigationDrawn,
  type NavigationProps,
} from "./navigation-parts.tsx";
import { RailPlaces } from "./navigation-place-items.tsx";
import { useTelevisionNavigation } from "./navigation-television-input.ts";
import { useRoute, useServices } from "./services.ts";
import { ShellReadContext } from "./shell-read.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";

/**
 * A television's navigation (D722 §11): a desktop's rail and panel (navigation-place-items.tsx,
 * navigation-panel.tsx; the owner, 2026-12-16), the rail's items icons alone, each named for a
 * screen reader and a pointer's hover, and the panel naming them opening over the content as focus
 * reaches the rail, on the place the person is at. A remote never presses a rail's item, the panel
 * taking focus first; a pointer's press goes to the place, and on Libraries opens the list. Both are shares of the width
 * (navigation-television.css). Right closes the panel, as a choice in it does; Back in a top-level
 * page opens it, and Back with it open asks "Leave Orpheum?" (navigation-television-input.ts). Its
 * Libraries opens the list of the person's libraries beside the rail, which closes back to the
 * panel. Its places are navigation-places.ts's answer, drawn. Until the
 * shell's first read has answered it keeps its room, hidden and inert (D476).
 */
export function NavigationTelevision(props: NavigationProps): JSX.Element {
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
      {/* Inert while anything is open over the page, so focus stays in what is open. */}
      <div
        ref={railRef}
        className="navigation__rail"
        inert={partOpen !== undefined}
        {...{ [focusContainerAttribute]: "", [sideAttribute]: "left" }}
      >
        <RailPlaces form="television" drawn={drawn} navigation={props} areaRef={areaRef} />
      </div>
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
  readonly navigation: NavigationProps;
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

/**
 * The panel, drawn once and hidden while closed (D722 §11): the wordmark, a link to About, and the
 * places and foot every panel has (PanelPlaces). It keeps every arrow pressed in it, the page under
 * it being out of a key's reach (holdsArrowsAttribute).
 */
function TelevisionPanel({
  ref,
  librariesRowRef,
  navigation,
  drawn,
}: {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly librariesRowRef: RefObject<HTMLDivElement | null>;
  readonly navigation: NavigationProps;
  readonly drawn: NavigationDrawn;
}): JSX.Element {
  const aboutRef = useRef<HTMLAnchorElement>(null);
  return (
    <div
      ref={ref}
      className="navigation__panel"
      hidden={navigation.partOpen !== "panel"}
      {...{ [focusContainerAttribute]: "", [holdsArrowsAttribute]: "" }}
    >
      <div className="navigation__panel-head">
        <PanelWordmark aboutRef={aboutRef} />
      </div>
      <PanelPlaces
        drawn={drawn}
        hasAdmin={navigation.hasAdmin}
        who={{ name: navigation.signedInAs, realm: navigation.realm }}
        onLibrariesOpen={() => {
          navigation.onPartOpenChange("libraries");
        }}
        librariesRowRef={librariesRowRef}
      />
    </div>
  );
}
