// SPDX-License-Identifier: MPL-2.0

import { useRef, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import {
  AccountRowContent,
  AccountWho,
  type AccountMenuWho,
  type AccountRowDrawn,
} from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { AccountIcon, HomeIcon, LibrariesIcon, ServerIcon, WarningIcon } from "./icons.tsx";
import { useCommands } from "./input-told.ts";
import { opensLibrariesListAttribute } from "./libraries-list-input.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { Link } from "./link.tsx";
import { wordmark } from "./logo.ts";
import {
  useCurrentRowShown,
  useFocusFollowsOpening,
  usePressCloses,
} from "./navigation-behaviour.ts";
import {
  attentionSaid,
  isAtLibrary,
  librariesShown,
  type NavigationDrawn,
} from "./navigation-parts.tsx";
import { isAdminScreen } from "./navigation-places.ts";
import { productName } from "./product-name.ts";
import type { Route } from "./router.ts";
import { useRoute } from "./services.ts";

/** What the open panel is told. */
interface NavigationPanelProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  /** The rail's Menu button, where focus returns as the panel closes. */
  readonly openerRef: RefObject<HTMLElement | null>;
  /** Who is signed in and to which household, said at its foot (D724 §5). */
  readonly who: AccountMenuWho;
  readonly drawn: NavigationDrawn;
  /** Whether the person has Admin, a row to its page (D722 §9, D725 §1). */
  readonly hasAdmin: boolean;
  /**
   * A phone's alone: the person's own rows its Manage cannot lead to there, drawn after Manage,
   * since a phone frames no list of own pages (app-shell.tsx).
   */
  readonly ownRows?: readonly AccountRowDrawn[] | undefined;
  /** Opens the list of the person's libraries, from its Libraries row (D725 §4). */
  readonly onLibrariesOpen: () => void;
}

/**
 * The rail's open panel (D722 §1), a phone's too, opened at its More (the owner, 2026-12-15: "The
 * phone view should show the same rail widget as the desktop"): the places by name, over the
 * content, which a backdrop dims and `inert` (app-shell.tsx) keeps a key and a press out of, so
 * focus stays in the panel while it is open; no `showModal`, so on a phone it stops at the tabs,
 * which stay in reach (navigation-tabs.tsx). It has no button of its own to close it (the owner, 2026-12-15:
 * "On the wide rail, remove '<<'"): it opens with focus on its first control, the wordmark, a link
 * to the About page, and closes at Escape or Back, at a press on the backdrop and at any choice in
 * it, the wordmark among them, focus then back on what opened it. It is drawn once and hidden while
 * closed, and nothing slides or fades (D722 §12).
 */
export function NavigationPanel(props: NavigationPanelProps): JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLAnchorElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useFocusFollowsOpening(props.isOpen, { inside: firstRef, opener: props.openerRef });
  useCurrentRowShown(panelRef, props.isOpen);
  useCommands(panelRef, (detail, event) => {
    if (detail.command === "back" && props.isOpen) {
      event.preventDefault();
      props.onClose();
    }
  });
  usePressCloses({ panel: panelRef, backdrop: backdropRef }, props.onClose);
  return (
    <>
      <div ref={backdropRef} className="navigation__backdrop" hidden={!props.isOpen} />
      <div
        ref={panelRef}
        className="navigation__panel navigation__panel--rail"
        hidden={!props.isOpen}
      >
        <div className="navigation__panel-head">
          <PanelWordmark aboutRef={firstRef} />
        </div>
        <RailPanelPlaces
          drawn={props.drawn}
          hasAdmin={props.hasAdmin}
          who={props.who}
          ownRows={props.ownRows ?? []}
          onLibrariesOpen={props.onLibrariesOpen}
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
export function PanelWordmark(props: {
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
 * The rail's panel's places, each where the rail has it, its name now beside its icon (the owner,
 * 2026-12-15: "When I expand the rail, things jump to new places"): Home, the favorites the rail
 * shows and Libraries, in the area that scrolls; and at its foot, as at the rail's, Attention,
 * Admin and Manage, on a phone the own rows its Manage cannot lead to there, over who is signed
 * in. A library the rail does not show is not here either (D725 §4): Libraries leads to it, opening the list of them as the rail's does, or, for a person
 * who reaches fewer than two, going where the rail's goes.
 */
function RailPanelPlaces(props: {
  readonly drawn: NavigationDrawn;
  readonly hasAdmin: boolean;
  readonly who: AccountMenuWho;
  readonly ownRows: readonly AccountRowDrawn[];
  readonly onLibrariesOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { drawn } = props;
  return (
    <>
      <div className="navigation__panel-area">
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
          <RailPanelLibraries drawn={drawn} onOpen={props.onLibrariesOpen} />
        </ul>
      </div>
      <PanelAttention count={drawn.attentionCount} />
      {props.hasAdmin ? (
        <>
          <div className="navigation__divider" aria-hidden="true" />
          <PanelAdmin />
        </>
      ) : null}
      <ul className="navigation__rows">
        <PanelRow
          to={{ screen: "manage" }}
          icon={<AccountIcon />}
          name={t("nav.manage")}
          isCurrent={drawn.current?.kind === "manage"}
        />
      </ul>
      <PanelOwnRows rows={props.ownRows} />
      {props.who.name === undefined ? null : (
        <div className="navigation__who">
          <Link to={{ screen: "switch-user" }} className="navigation__row navigation__row--who">
            <AccountWho name={props.who.name} realm={props.who.realm} />
          </Link>
        </div>
      )}
    </>
  );
}

/** A phone's own rows under the panel's Manage, which a phone frames no list of; nothing without them. */
function PanelOwnRows(props: { readonly rows: readonly AccountRowDrawn[] }): JSX.Element | null {
  const { t } = useTranslation();
  if (props.rows.length === 0) {
    return null;
  }
  return (
    <ul className="navigation__rows navigation__rows--own" aria-label={t("nav.own")}>
      {props.rows.map((row) => (
        <li key={row.row}>
          {"to" in row.does ? (
            <Link to={row.does.to} className="navigation__row">
              <AccountRowContent drawn={row} />
            </Link>
          ) : (
            <ButtonByRole className="navigation__row" onClick={row.does.onChoose}>
              <AccountRowContent drawn={row} />
            </ButtonByRole>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The panel's Attention (D722 §8): how many things need the admin, in
 * words, after the warning's icon, leading straight to them. Nothing while nothing does.
 */
function PanelAttention(props: { readonly count: number }): JSX.Element | null {
  const { t } = useTranslation();
  const route = useRoute();
  if (props.count === 0) {
    return null;
  }
  return (
    <ul className="navigation__rows">
      <PanelRow
        to={{ screen: "needs-attention" }}
        icon={<WarningIcon />}
        name={attentionSaid(t, props.count)}
        isCurrent={route.screen === "needs-attention"}
      />
    </ul>
  );
}

/**
 * The panel's Admin, for whoever has it (D722 §9, D725 §1): one row to Admin's page, which lists its
 * pages, marked at any of them.
 */
function PanelAdmin(): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  return (
    <ul className="navigation__rows">
      <PanelRow
        to={{ screen: "admin" }}
        icon={<ServerIcon />}
        name={t("nav.admin")}
        isCurrent={isAdminScreen(route.screen, true)}
      />
    </ul>
  );
}

/** A place of the panel: its icon, then its name, marked where the person is at it. */
export function PanelRow(props: {
  readonly to: Route;
  readonly icon: JSX.Element;
  readonly name: string;
  readonly isCurrent: boolean;
}): JSX.Element {
  return (
    <li>
      <Link
        to={props.to}
        className={props.isCurrent ? "navigation__row navigation__row--current" : "navigation__row"}
        isCurrent={props.isCurrent}
      >
        {props.icon}
        <span className="navigation__row-name">{props.name}</span>
      </Link>
    </li>
  );
}

/**
 * The rail's panel's Libraries (D725 §4), as the rail's: a row that opens the list of the
 * person's libraries, or, for a person who reaches fewer than two, a link to the one they reach or
 * to the page that says there is none. Marked while the person is in a library the rail does not
 * show.
 */
function RailPanelLibraries(props: {
  readonly drawn: NavigationDrawn;
  readonly onOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { drawn } = props;
  const [only] = drawn.libraries;
  const isCurrent = drawn.current?.kind === "libraries";
  if (drawn.libraries.length >= 2) {
    return <LibrariesOpenerRow isCurrent={isCurrent} onOpen={props.onOpen} />;
  }
  return (
    <PanelRow
      to={only === undefined ? { screen: "browse" } : { screen: "browse", library: only.id }}
      icon={<LibrariesIcon className="navigation__icon" />}
      name={t("nav.libraries")}
      isCurrent={isCurrent}
    />
  );
}

/**
 * The panel's Libraries where the person reaches two libraries or more (D722 §5, D725 §4): a row
 * that opens the list of them, the panel closing as at any choice. Marked while the person is in a
 * library the rail does not show, as the rail's is.
 */
function LibrariesOpenerRow(props: {
  readonly isCurrent: boolean;
  readonly onOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <li>
      <ButtonByRole
        className={props.isCurrent ? "navigation__row navigation__row--current" : "navigation__row"}
        aria-haspopup="true"
        onClick={props.onOpen}
        {...{ [opensLibrariesListAttribute]: "" }}
      >
        <LibrariesIcon className="navigation__icon" />
        <span className="navigation__row-name">{t("nav.libraries")}</span>
      </ButtonByRole>
    </li>
  );
}
