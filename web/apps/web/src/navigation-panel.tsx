// SPDX-License-Identifier: MPL-2.0

import { useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { Link } from "./link.tsx";
import { wordmark } from "./logo.ts";
import { useRailPanel } from "./navigation-behaviour.ts";
import type { NavigationDrawn, NavigationProps } from "./navigation-parts-hooks.ts";
import { PanelPlaces } from "./navigation-place-items.tsx";
import { productName } from "./product-name.ts";

/** What the open panel is told. */
interface NavigationPanelProps {
  /** What the navigation is told: the panel shows while its open part is the panel. */
  readonly navigation: NavigationProps;
  readonly onClose: () => void;
  /** The places of the rail the panel opens over. */
  readonly drawn: NavigationDrawn;
  /** The panel's element, for one who measures it (a phone's tabs, usePanelFavoritesRoom). */
  readonly panelRef?: RefObject<HTMLDivElement | null> | undefined;
  /** Opens the list of the person's libraries, from its Libraries row (D725 §4). */
  readonly onLibrariesOpen: () => void;
  /** Its Libraries row, where focus returns as the list opened at it closes. */
  readonly librariesRowRef?: RefObject<HTMLDivElement | null> | undefined;
}

/**
 * The rail's open panel (D722 §1), a phone's too, opened at its More (the owner, 2026-12-15: "The
 * phone view should show the same rail widget as the desktop"): the places by name, over the
 * content, which a backdrop dims and `inert` (app-shell.tsx) keeps a key and a press out of, so
 * focus stays in the panel while it is open; no `showModal`, so on a phone it stops at the tabs,
 * which stay in reach (navigation-tabs.tsx). It has no button of its own to close it (the owner, 2026-12-15:
 * "On the wide rail, remove '<<'"). It opens and closes as a television's does (the owner,
 * 2026-12-16): with focus on the row of the place the person is at; and it closes at Escape or
 * Back, at Right, at a press on the backdrop and at any choice in it, focus then on the page: at
 * Right on its control level with the row Right was pressed at (D775 §4), else on what last had it
 * there, or the chosen page's own (usePanelFocus). Its wordmark is a link to the
 * About page. It is drawn once and hidden while closed, and nothing slides or fades (D722 §12).
 */
export function NavigationPanel(props: NavigationPanelProps): JSX.Element {
  const ownRef = useRef<HTMLDivElement>(null);
  const panelRef = props.panelRef ?? ownRef;
  const backdropRef = useRef<HTMLDivElement>(null);
  const { partOpen } = props.navigation;
  const isOpen = partOpen === "panel";
  useRailPanel({ panel: panelRef, backdrop: backdropRef }, { partOpen, onClose: props.onClose });
  return (
    <>
      <div ref={backdropRef} className="navigation__backdrop" hidden={!isOpen} />
      <div ref={panelRef} className="navigation__panel navigation__panel--rail" hidden={!isOpen}>
        <PanelContent
          navigation={props.navigation}
          drawn={props.drawn}
          onLibrariesOpen={props.onLibrariesOpen}
          librariesRowRef={props.librariesRowRef}
        />
      </div>
    </>
  );
}

/**
 * The wordmark at a panel's head, the household signed in to under it where realm is given (the
 * television's, D722 §10). Where aboutRef is given, the wordmark is a link to the About page, named
 * for where it leads (the owner, 2026-12-15: "make the Orpheum logo tappable, bringing you to the
 * about page").
 */
function PanelWordmark(props: {
  readonly realm?: string | undefined;
  readonly aboutRef?: RefObject<HTMLAnchorElement | null>;
}): JSX.Element {
  const { t } = useTranslation();
  const { realm, aboutRef } = props;
  return (
    <div className="navigation__brand">
      {aboutRef === undefined ? (
        <img className="navigation__wordmark" {...wordmark} alt={productName} />
      ) : (
        <Link
          ref={aboutRef}
          to={{ screen: "about" }}
          className="navigation__logo"
          label={t("nav.logoToAbout", { product: productName })}
        >
          <img className="navigation__wordmark" {...wordmark} alt={""} />
        </Link>
      )}
      {realm === undefined ? null : <span className="navigation__realm">{realm}</span>}
    </div>
  );
}

/**
 * What every panel shows, a rail's, a phone's and a television's alike: the wordmark at its head, a
 * link to About, over the places and the foot (PanelPlaces).
 */
export function PanelContent(props: {
  readonly navigation: NavigationProps;
  readonly drawn: NavigationDrawn;
  readonly onLibrariesOpen: () => void;
  readonly librariesRowRef?: RefObject<HTMLDivElement | null> | undefined;
}): JSX.Element {
  const aboutRef = useRef<HTMLAnchorElement>(null);
  return (
    <>
      <div className="navigation__panel-head">
        <PanelWordmark aboutRef={aboutRef} />
      </div>
      <PanelPlaces
        navigation={props.navigation}
        drawn={props.drawn}
        onLibrariesOpen={props.onLibrariesOpen}
        librariesRowRef={props.librariesRowRef}
      />
    </>
  );
}
