// SPDX-License-Identifier: MPL-2.0

import { useRef, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { AccountRowContent, AccountWho, type AccountMenuWho } from "./account-menu.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { AccountIcon, HomeIcon, LibrariesIcon, ManageIcon, WarningIcon } from "./icons.tsx";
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
  MenuButton,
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
  /** The household signed in to, said under the wordmark (D722 §10). */
  readonly realm: string | undefined;
  /**
   * The rail's panel alone: who is signed in and to which household, said at its foot (D724 §5).
   * A phone's drawer lists the person's own rows at its foot.
   */
  readonly who?: AccountMenuWho | undefined;
  readonly drawn: NavigationDrawn;
  /** Whether the person has Admin, a row to its page (D722 §9, D725 §1). */
  readonly hasAdmin: boolean;
  /**
   * A phone's drawer alone (D722 §1, §5): opens the list of the person's libraries from its
   * Libraries row, which then stands in place of the heading over the libraries not shown.
   */
  readonly onLibrariesOpen?: (() => void) | undefined;
}

/**
 * The rail's open panel (D722 §1): the places by name, over the content, which a backdrop dims and
 * `inert` (app-shell.tsx) keeps a key and a press out of, so focus stays in the panel while it is
 * open; no `showModal`, so a phone's drawer is the same panel (navigation-tabs.tsx), stopping at
 * the tabs, which stay in reach. It opens with focus on its Menu
 * button and closes at that button, at Escape or Back, at a press on the backdrop and at any choice
 * in it, focus then back on the rail's Menu button. It is drawn once and hidden while closed, and
 * nothing slides or fades (D722 §12).
 */
export function NavigationPanel(props: NavigationPanelProps): JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useFocusFollowsOpening(props.isOpen, { inside: closeRef, opener: props.openerRef });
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
        className={
          props.who === undefined
            ? "navigation__panel"
            : "navigation__panel navigation__panel--rail"
        }
        hidden={!props.isOpen}
      >
        <div className="navigation__panel-head">
          <MenuButton ref={closeRef} isOpen onPress={props.onClose} />
          <PanelWordmark realm={props.who === undefined ? props.realm : undefined} />
        </div>
        {props.who === undefined ? (
          <PanelPlaces
            drawn={props.drawn}
            hasAdmin={props.hasAdmin}
            onLibrariesOpen={props.onLibrariesOpen}
          />
        ) : (
          <RailPanelPlaces drawn={props.drawn} hasAdmin={props.hasAdmin} who={props.who} />
        )}
      </div>
    </>
  );
}

/** The wordmark at the panel's head, the household signed in to under it. */
export function PanelWordmark(props: { readonly realm: string | undefined }): JSX.Element {
  return (
    <div className="navigation__brand">
      <img className="navigation__wordmark" {...wordmark} alt={productName} />
      {props.realm === undefined ? null : <span className="navigation__realm">{props.realm}</span>}
    </div>
  );
}

/**
 * The panel's places, in the handoff's order: Home, the favorites the rail shows and Libraries;
 * Attention while anything needs an admin, and Admin for one; and the person's own at its foot.
 * Admin is a row to its page (D722 §9); Libraries is a heading over the libraries the rail does not
 * show.
 */
function PanelPlaces(props: {
  readonly drawn: NavigationDrawn;
  /** Whether the person has Admin, a row to its page (D722 §9, D725 §1). */
  readonly hasAdmin: boolean;
  readonly onLibrariesOpen: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { drawn } = props;
  return (
    <>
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
      </ul>
      {props.onLibrariesOpen === undefined ? (
        <PanelLibraries drawn={drawn} />
      ) : (
        <PanelLibrariesRow drawn={drawn} onOpen={props.onLibrariesOpen} />
      )}
      <PanelAttention count={drawn.attentionCount} />
      {props.hasAdmin ? <PanelAdmin /> : null}
      <div className="navigation__gap" />
      <ul className="navigation__rows navigation__rows--own" aria-label={t("nav.own")}>
        {drawn.accountRows.map((row) => (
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
    </>
  );
}

/**
 * The rail's panel's places, each where the rail has it, its name now beside its icon (the owner,
 * 2026-12-15: "When I expand the rail, things jump to new places"): Home, the favorites the rail
 * shows and Libraries, over the libraries it does not, in the area that scrolls; and at its foot,
 * as at the rail's, Attention, Admin and Manage, over who is signed in.
 */
function RailPanelPlaces(props: {
  readonly drawn: NavigationDrawn;
  readonly hasAdmin: boolean;
  readonly who: AccountMenuWho;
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
        </ul>
        <PanelLibraries drawn={drawn} />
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

/**
 * The panel's Attention, a phone's drawer's too (D722 §8): how many things need the admin, in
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
        icon={<ManageIcon />}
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
 * A phone's drawer's Libraries (D722 §5): a row that opens the list of the person's libraries as a
 * sheet over the tabs, the drawer closing as at any choice. Nothing for a person who reaches fewer
 * than two libraries, who has no list.
 */
function PanelLibrariesRow(props: {
  readonly drawn: NavigationDrawn;
  readonly onOpen: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.drawn.libraries.length < 2) {
    return null;
  }
  return (
    <ul className="navigation__rows">
      <li>
        <ButtonByRole
          className="navigation__row"
          aria-haspopup="true"
          onClick={props.onOpen}
          {...{ [opensLibrariesListAttribute]: "" }}
        >
          <LibrariesIcon className="navigation__icon" />
          <span className="navigation__row-name">{t("nav.libraries")}</span>
        </ButtonByRole>
      </li>
    </ul>
  );
}

/** A heading of the panel over the places under it: Libraries. */
function PanelSection(props: {
  readonly icon: JSX.Element;
  readonly name: string;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <section className="navigation__section" aria-label={props.name}>
      <div className="navigation__divider" aria-hidden="true" />
      <p className="navigation__heading">
        {props.icon}
        <span className="navigation__row-name">{props.name}</span>
      </p>
      <ul className="navigation__under">{props.children}</ul>
    </section>
  );
}

/**
 * The panel's Libraries: the libraries the rail does not show, each its page, under the heading;
 * nothing where the rail shows them all.
 */
function PanelLibraries(props: { readonly drawn: NavigationDrawn }): JSX.Element | null {
  const { t } = useTranslation();
  const route = useRoute();
  const shown = new Set(librariesShown(props.drawn).map((library) => library.id));
  const rest = props.drawn.libraries.filter((library) => !shown.has(library.id));
  if (rest.length === 0) {
    return null;
  }
  const at = route.screen === "browse" ? route.library : undefined;
  return (
    <PanelSection icon={<LibrariesIcon className="navigation__icon" />} name={t("nav.libraries")}>
      {rest.map((library) => (
        <li key={library.id}>
          <Link
            to={{ screen: "browse", library: library.id }}
            className={
              at === library.id
                ? "navigation__row navigation__row--under navigation__row--current"
                : "navigation__row navigation__row--under"
            }
            isCurrent={at === library.id}
          >
            <span className="navigation__row-name">{library.name}</span>
          </Link>
        </li>
      ))}
    </PanelSection>
  );
}
