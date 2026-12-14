// SPDX-License-Identifier: MPL-2.0

import "./app-shell.css";

import { createContext, use, useState, type Context, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useBackToBannerPlace } from "./banner-back.ts";
import { useBannerHeight, useNoBannerHeight } from "./banner-height.ts";
import { DropDown } from "./drop-down.tsx";
import { openingMark } from "./focus-navigation.ts";
import { ProblemReportDialog } from "./problem-report.tsx";
import { ConfirmDialog } from "./confirm-button.tsx";
import { LibrariesIcon, MenuIcon } from "./icons.tsx";
import { isOnTelevision } from "./input-mode.ts";
import { LibraryKindGlyph } from "./library-kind.tsx";
import { AppShellMenuPlace } from "./app-shell-menu-place.tsx";
import { ListNote, ListOption } from "./list-box.tsx";
import { laurelMark } from "./laurel.ts";
import { wordmark } from "./logo.ts";
import { StatusTray } from "./status-tray.tsx";
import { Link } from "./link.tsx";
import {
  LibrariesReachedContext,
  sortedLibraries,
  useLibrariesRead,
  useLibrariesReached,
} from "./libraries-reached.ts";
import type { NavigationPartOpen } from "./navigation-behaviour.ts";
import { navigationForm, shellClassOf, type LibraryOrder } from "./navigation-places.ts";
import { NavigationRail } from "./navigation-rail.tsx";
import { NavigationTabs } from "./navigation-tabs.tsx";
import { PageHasTopBarContext } from "./page-top-bar.ts";
import { NoticeNote } from "./notice-note.tsx";
import { usePhoneWidth } from "./phone-width.ts";
import { ShellBanners } from "./shell-banners.tsx";

import { productName } from "./product-name.ts";
import { useReadsAheadOnPress } from "./read-on-press.ts";
import type { Route } from "./router.ts";
import { useRoute } from "./services.ts";
import { ShellReadContext, useShellPart } from "./shell-read.ts";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { UpdateProvider } from "./update.tsx";

/**
 * The places for watching: the way home, which stays put, and the other places beside it in the room
 * left, scrolling sideways when they need more (the owner, 2026-10-28: on a phone "the laurel logo
 * should go on the lower row ... since it belongs with the library links. That should be a single
 * component, made up of an immovable home link and a scrollable set of other links that fills the
 * row's free space").
 */
function WatchingPlaces(props: {
  readonly isHome: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <div className="app-shell__places">
      <HomeLogo isHome={props.isHome} />
      <ul className="app-shell__watching">{props.children}</ul>
    </div>
  );
}

/** The logo, the way home, underlined while home is the page (the owner, 2026-10-25). */
function HomeLogo(props: { readonly isHome: boolean }): JSX.Element {
  return (
    <p className="app-shell__title" {...openingMark}>
      {/* The logo is the way home, as on most sites, and the banner's mark of being there
          (the owner, 2026-10-25: no Home entry; the logo, underlined at home), and where focus
          starts as the app opens (openingMark). */}
      <Link to={{ screen: "home" }} className="app-shell__home" isCurrent={props.isHome}>
        {/* On a phone, the laurel alone, the favicon's mark: the wordmark beside the bar's end ran
            into it (the owner, 2026-10-28: "reduce the orpheum text to just the logo when the screen
            is small"). Two images, the stylesheet showing the one for the width, not a picture
            whose source changes: an iPhone turned upright drew the laurel in the wordmark's box,
            the rest of it empty and the places pushed under the tray (the owner, 2026-11-11;
            idiosyncrasies.md). */}
        <img
          className="app-shell__logo app-shell__logo--wordmark"
          {...wordmark}
          alt={productName}
        />
        <img className="app-shell__logo app-shell__logo--mark" src={laurelMark} alt={productName} />
      </Link>
    </p>
  );
}

/** A place the menu leads to, and whether this person may go there. */
interface Destination {
  readonly route: Route;
  /** The key of the destination's name in the catalogue, under nav. */
  readonly labelKey:
    | "identify"
    | "libraries"
    | "users"
    | "settings"
    | "jobs"
    | "failedFiles"
    | "system"
    | "network"
    | "update"
    | "thisDevice"
    | "account"
    | "about"
    | "uiGallery";
  /**
   * Who it shows to: everyone, an admin, or anyone while the admin has the pages for development
   * turned on.
   */
  readonly audience: "everyone" | "admin" | "developer";
  /**
   * Where in the banner it is: the places for watching, always in view; or, in the one menu at the
   * banner's end, the admin's area under Manage, the pages for development, or the person's own
   * (the owner, 2026-10-11 and 2026-10-17).
   */
  readonly group: "watching" | "manage" | "develop" | "own";
  /** Its icon, which a place for watching shows in the banner in place of its name (2026-10-28). */
  readonly icon?: (props: { readonly className: string }) => JSX.Element;
  /** Whether it opens the menu of the person's libraries rather than going to its route (LibrariesMenu). */
  readonly isLibrariesMenu?: boolean;
  /**
   * The screens beneath it, at which it is marked as the page shown too: Libraries under Manage
   * over a library's own page, the page creating one and a library's files.
   */
  readonly beneath?: readonly Route["screen"][];
}

/** Whether a destination is where the person is: its own screen, or one of those beneath it. */
function isAt(destination: Destination, screen: Route["screen"]): boolean {
  return destination.route.screen === screen || (destination.beneath?.includes(screen) ?? false);
}

const destinations: readonly Destination[] = [
  {
    // A library's page (D349 §9.1), which replaces Search in the top bar, the one way to the
    // libraries since Films and Series went (D722); its own labelKey is the admin's "libraries"
    // (Manage), reused: both say "Libraries", each at its own place.
    route: { screen: "browse" },
    labelKey: "libraries",
    audience: "everyone",
    group: "watching",
    icon: LibrariesIcon,
    isLibrariesMenu: true,
  },
  { route: { screen: "identify" }, labelKey: "identify", audience: "admin", group: "manage" },
  {
    route: { screen: "libraries" },
    labelKey: "libraries",
    audience: "admin",
    group: "manage",
    beneath: ["library", "new-library", "files"],
  },
  { route: { screen: "users" }, labelKey: "users", audience: "admin", group: "manage" },
  { route: { screen: "settings" }, labelKey: "settings", audience: "admin", group: "manage" },
  { route: { screen: "jobs" }, labelKey: "jobs", audience: "admin", group: "manage" },
  {
    route: { screen: "failed-files" },
    labelKey: "failedFiles",
    audience: "admin",
    group: "manage",
  },
  { route: { screen: "system" }, labelKey: "system", audience: "admin", group: "manage" },
  {
    route: { screen: "network" },
    labelKey: "network",
    audience: "admin",
    group: "manage",
  },
  // Always there, marked while an update is known (D462 §8).
  { route: { screen: "update" }, labelKey: "update", audience: "admin", group: "manage" },
  {
    route: { screen: "ui-gallery" },
    labelKey: "uiGallery",
    audience: "developer",
    group: "develop",
  },
  { route: { screen: "this-device" }, labelKey: "thisDevice", audience: "everyone", group: "own" },
  { route: { screen: "account" }, labelKey: "account", audience: "everyone", group: "own" },
  { route: { screen: "about" }, labelKey: "about", audience: "everyone", group: "own" },
];

/**
 * The lists, where Back takes focus up to the banner's place for them first (banner-back.ts): a
 * library's page, the one list since Films and Series went (D722).
 */
const listScreens: readonly Route["screen"][] = ["browse"];

/** What the shell is drawn for. */
export interface AppShellProps {
  readonly isAdmin: boolean;
  /** Whether the person's role may host Watch Together, which shows them its sign while it is off. */
  readonly canHostWatchTogether: boolean;
  readonly currentScreen: Route["screen"];
  readonly onSignOut: () => void;
  /** Who is signed in, and on which device, once known: said in the banner. */
  readonly signedInAs:
    { readonly name: string; readonly deviceName: string | undefined } | undefined;
  /** The realm the person signed in to the server by, when they did: shown in the banner (D297 §5). */
  readonly realm?: string | undefined;
  /**
   * Whether the menu offers the pages for development, such as the UI gallery: a server setting the
   * admin turns on (the owner, 2026-10-17: "development items behind a setting").
   */
  readonly showsDeveloperPages?: boolean;
  /**
   * Goes to the discovery's list of households, offered in the menu while a discovery's loader runs
   * the page (D308 §8); undefined, and the menu offers none.
   */
  readonly onSwitchHousehold?: (() => void) | undefined;
  /**
   * For an admin who does not administer here, away from home (D297 §6): the server's home address,
   * where they do, or "" when it has none ready; undefined for anyone else. Under Manage the menu
   * then says so, in place of places it cannot offer.
   */
  readonly administersFromHomeAt?: string | undefined;
  /** The person's order of their libraries and their favorites among them (D722 §4), once known. */
  readonly libraryOrder?: LibraryOrder | undefined;
  /** Writes the person's order as they changed it; a shell given none keeps no change. */
  readonly onLibraryOrderChange?: ((order: LibraryOrder) => Promise<void>) | undefined;
  readonly children: ReactNode;
}

/**
 * The frame every screen renders in: the navigation, and one main landmark holding the screen. The
 * navigation's form follows the window's width and the device (D722 §1): a rail at the left of a
 * window at least 600 px wide and tabs at a phone's bottom (RailFrame); a television's keeps the
 * banner (BannerFrame). The server refuses a place to whoever it is not for, whatever shows here.
 */
export function AppShell(props: AppShellProps): JSX.Element {
  const form = navigationForm({ isTelevision: isOnTelevision(), isPhoneWidth: usePhoneWidth() });
  return (
    <UpdateProvider isAdmin={props.isAdmin}>
      <SharesLibrariesReached>
        {form === "television" ? <BannerFrame {...props} /> : <RailFrame {...props} form={form} />}
      </SharesLibrariesReached>
    </UpdateProvider>
  );
}

/** The shell's places as they are drawn for the person: a group's, and whether they are in one. */
function placesOf(shell: AppShellProps): {
  readonly links: (group: Destination["group"]) => JSX.Element[];
  readonly isIn: (group: Destination["group"]) => boolean;
} {
  const inGroup = (group: Destination["group"]): readonly Destination[] =>
    destinations.filter(
      (destination) => destination.group === group && isShownTo(destination.audience, shell),
    );
  return {
    links: (group) =>
      inGroup(group).map((destination) => (
        <Place
          key={`${destination.group}-${destination.labelKey}`}
          destination={destination}
          isCurrent={isAt(destination, shell.currentScreen)}
          isInMenu={group !== "watching"}
        />
      )),
    isIn: (group) => inGroup(group).some((destination) => isAt(destination, shell.currentScreen)),
  };
}

/**
 * The frame with the rail (navigation-rail.tsx) or a phone's tabs (navigation-tabs.tsx, D722 §1):
 * the screen beside or over it, no bar over it. While the panel or the list of libraries is open
 * the screen is inert under it, so a key and a press stay in what is open. No Play page has either.
 * Manage's places and the pages for development stand under the rail's Manage for whoever has it,
 * an admin or one away from home, who is told there where they administer.
 */
function RailFrame(props: AppShellProps & { readonly form: "rail" | "tabs" }): JSX.Element {
  const [partOpen, setPartOpen] = useState<NavigationPartOpen>(undefined);
  const own = useOwnDialogs(props.onSignOut);
  useNoBannerHeight();
  const { links } = placesOf(props);
  const hasRail = props.currentScreen !== "play";
  const Navigation = props.form === "rail" ? NavigationRail : NavigationTabs;
  const hasManage = props.isAdmin || props.administersFromHomeAt !== undefined;
  return (
    <div className={hasRail ? shellClassOf[props.form] : "app-shell"}>
      {hasRail ? (
        <Navigation
          isAdmin={props.isAdmin}
          canHostWatchTogether={props.canHostWatchTogether}
          libraryOrder={props.libraryOrder}
          signedInAs={props.signedInAs?.name}
          realm={props.realm}
          showsDeveloperPages={props.showsDeveloperPages === true}
          managePlaces={
            hasManage ? [...managePlaces(props, links("manage")), ...links("develop")] : []
          }
          onLibraryOrderChange={props.onLibraryOrderChange}
          partOpen={partOpen}
          onPartOpenChange={setPartOpen}
          onSignOutAsked={own.onSignOutAsked}
          onReportProblem={own.onReportProblem}
          onSwitchHousehold={props.onSwitchHousehold}
        />
      ) : null}
      <ShellMain isAdmin={props.isAdmin} isInert={hasRail && partOpen !== undefined}>
        <CanStartTogetherContext value={props.canHostWatchTogether}>
          <PageHasTopBarContext value={false}>{props.children}</PageHasTopBarContext>
        </CanStartTogetherContext>
      </ShellMain>
      {own.dialogs}
    </div>
  );
}

/**
 * The frame with the banner, a television's until it has its own form (D722 §1): the product's
 * name and the menu over the screen. The places for watching are always in view;
 * everything else is in one menu behind a menu icon at the banner's end (the owner, 2026-10-11:
 * "consolidate all the extra functionality into a single pull-down menu on the right"): who is
 * signed in, the admin's destinations under Manage, shown to an admin only, the person's own
 * places, Device tests among them while the admin offers them, and Sign out. Watch Together and
 * Cast are no places here: their signs in the status tray are their entry points (D364 §12). The
 * banner's places, signs and menu draw once the shell's first read has answered (BannerNav).
 */
function BannerFrame(props: AppShellProps): JSX.Element {
  const { t } = useTranslation();
  const { links, isIn } = placesOf(props);
  const bannerRef = useBannerHeight();
  useBackToBannerPlace(bannerRef, listScreens.includes(props.currentScreen));
  return (
    <div className="app-shell">
      <header
        ref={bannerRef}
        className="app-shell__banner"
        data-focus-container=""
        data-focus-covers-top=""
      >
        <BannerNav>
          <WatchingPlaces isHome={props.currentScreen === "home"}>
            {links("watching")}
          </WatchingPlaces>
          <BannerEnd shell={props} isMenuCurrent={isIn("manage") || isIn("develop") || isIn("own")}>
            <MenuSection heading={t("nav.manage")} places={managePlaces(props, links("manage"))} />
            <MenuSection heading={t("nav.develop")} places={links("develop")} />
            {links("own")}
          </BannerEnd>
        </BannerNav>
      </header>
      <ShellMain isAdmin={props.isAdmin} isInert={false}>
        {/* The sign over the film offers a session to start only to these, as the tray does (D440 §6). */}
        <CanStartTogetherContext value={props.canHostWatchTogether}>
          {props.children}
        </CanStartTogetherContext>
      </ShellMain>
    </div>
  );
}

/**
 * What the rows of the person's own ask that is no page, and the dialogs that answer: Sign out's
 * question first (SignOutAsked), and the problem report (D524 §2). One answer for the banner's menu
 * and the rail's Account menu and panel.
 */
function useOwnDialogs(onSignOut: () => void): {
  readonly onSignOutAsked: () => void;
  readonly onReportProblem: () => void;
  readonly dialogs: JSX.Element;
} {
  const [isSignOutAsked, setIsSignOutAsked] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  return {
    onSignOutAsked: () => {
      setIsSignOutAsked(true);
    },
    onReportProblem: () => {
      setIsReporting(true);
    },
    dialogs: (
      <>
        {isSignOutAsked ? (
          <SignOutAsked
            onSignOut={onSignOut}
            onCancel={() => {
              setIsSignOutAsked(false);
            }}
          />
        ) : null}
        {isReporting ? (
          <ProblemReportDialog
            onClose={() => {
              setIsReporting(false);
            }}
          />
        ) : null}
      </>
    ),
  };
}

/**
 * The banner's places, signs and menu, drawn once the shell's first read has answered, all in one
 * draw from it (D476): who is signed in, whether they administer here and the admin's signs come in
 * that answer, and drawn before it, the admin's places and signs came a moment after the rest (the
 * owner, 2026-11-13: "It shouldn't be necessary to render the admin things separately"). Meanwhile
 * they keep their room, hidden and inert, and the screen below draws and reads as it would.
 */
function BannerNav(props: { readonly children: ReactNode }): JSX.Element {
  const { t } = useTranslation();
  const isFirstReadWaited = use(ShellReadContext).state === "waiting";
  return (
    <nav
      className={isFirstReadWaited ? "app-shell__nav app-shell__nav--waiting" : "app-shell__nav"}
      aria-label={t("nav.label")}
      inert={isFirstReadWaited}
    >
      {props.children}
    </nav>
  );
}

/**
 * The libraries the person reaches, read once for the banner's Libraries menu and every screen
 * under the shell (LibrariesReachedContext); its own component, so a new answer draws its readers
 * again, not the whole shell.
 */
function SharesLibrariesReached(props: { readonly children: ReactNode }): JSX.Element {
  const libraries = useLibrariesRead();
  return <LibrariesReachedContext value={libraries}>{props.children}</LibrariesReachedContext>;
}

/**
 * Whether the shell shows a destination for audience to the person it is drawn for, who shows debug
 * tools or not.
 */
function isShownTo(audience: Destination["audience"], shell: AppShellProps): boolean {
  switch (audience) {
    case "everyone":
      return true;
    case "admin":
      return shell.isAdmin;
    case "developer":
      return shell.showsDeveloperPages === true;
  }
}

/**
 * Whether a screen renders in the shell, under its banner and in its one main landmark: a screen that
 * is also a page of its own (a Watch Together guest's, D372 §9) draws no second landmark or logo.
 */
export const InShellContext: Context<boolean> = createContext(false);

/**
 * The screen, under its banners (ShellBanners: what the browser is doing, an admin's security update
 * pending) and the tab's notice.
 */
function ShellMain(props: {
  readonly isAdmin: boolean;
  /** Whether the navigation's open panel stands over it, a key and a press kept out (D722 §1). */
  readonly isInert: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  // A press of a link to a title's or a series' page reads it as the link follows (read-on-press.ts).
  const readsAhead = useReadsAheadOnPress();
  return (
    <main
      className="app-shell__main"
      data-focus-memory=""
      inert={props.isInert}
      onClickCapture={readsAhead}
    >
      <ShellBanners isAdmin={props.isAdmin} />
      <NoticeNote />
      <InShellContext value={true}>{props.children}</InShellContext>
    </main>
  );
}

/**
 * The banner's end: the status tray (D280), then the one menu with its places, kept together so
 * the tray sits just before the menu at every width (the owner, 2026-10-11: on a narrow window it
 * had fallen into the row of places for watching).
 */
function BannerEnd(props: {
  readonly shell: AppShellProps;
  readonly isMenuCurrent: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { shell } = props;
  return (
    <div className="app-shell__end">
      {shell.realm === undefined ? null : <RealmMark realm={shell.realm} />}
      <StatusTray isAdmin={shell.isAdmin} canHostWatchTogether={shell.canHostWatchTogether} />
      <MainMenu
        signedInAs={shell.signedInAs}
        realm={shell.realm}
        isCurrent={props.isMenuCurrent}
        onSignOut={shell.onSignOut}
        onSwitchHousehold={shell.onSwitchHousehold}
      >
        {props.children}
      </MainMenu>
    </div>
  );
}

/** A titled part of the menu and the divider after it, or nothing when it has no place. */
function MenuSection(props: {
  readonly heading: string;
  readonly places: readonly JSX.Element[];
}): JSX.Element | null {
  if (props.places.length === 0) {
    return null;
  }
  return (
    <>
      <li className="app-shell__section">{props.heading}</li>
      {props.places}
      <li className="app-shell__divider" aria-hidden="true" />
    </>
  );
}

/**
 * The admin's way to their account at the discovery, last under Manage, opened in a tab of its own:
 * where the server is connected to a discovery that keeps its households' admin accounts, and
 * nothing otherwise (the owner, 2026-11-20). Where it is comes in the shell's first read alone: a
 * read that carried none offers none, and the System page still links to Network.
 */
function AdminAccountPlace(): JSX.Element | null {
  const { t } = useTranslation();
  const fromShell = useShellPart((shell) => shell.adminAccountAt);
  const accountAt = fromShell === undefined || fromShell === "waiting" ? "" : fromShell.value;
  if (accountAt === "") {
    return null;
  }
  return <ListOption outside={accountAt}>{t("nav.adminAccount")}</ListOption>;
}

/**
 * Manage's places: the admin's, their account at the discovery last, or for an admin away from home
 * where they administer instead.
 */
function managePlaces(
  shell: Pick<AppShellProps, "isAdmin" | "administersFromHomeAt">,
  places: JSX.Element[],
): JSX.Element[] {
  if (shell.administersFromHomeAt !== undefined) {
    return [<AdministerFromHome key="home" address={shell.administersFromHomeAt} />];
  }
  return shell.isAdmin ? [...places, <AdminAccountPlace key="admin-account" />] : places;
}

/**
 * Where an admin away from home administers: at home, at the server's home address when it has one
 * ready (D297 §6, D292 §6).
 */
function AdministerFromHome(props: { readonly address: string }): JSX.Element {
  const { t } = useTranslation();
  return (
    <li className="app-shell__note">
      {props.address === "" ? (
        t("nav.administerFromHome")
      ) : (
        <>
          {t("nav.administerFromHomeAt")} <a href={props.address}>{props.address}</a>
        </>
      )}
    </li>
  );
}

/** The realm the person is signed in to, in view on every screen: which server this is (D297 §5). */
function RealmMark(props: { readonly realm: string }): JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="app-shell__realm" title={t("nav.realmTitle", { realm: props.realm })}>
      {props.realm}
    </span>
  );
}

/**
 * One place, in the banner or the menu, marked when it is the current screen: by its icon where it
 * has one, its name then its label for a screen reader and a pointer's hover; Libraries the menu of
 * the person's libraries (LibrariesMenu).
 */
function Place(props: {
  readonly destination: Destination;
  readonly isCurrent: boolean;
  /** Whether it is one of the menu's places, a choice of its list, not the banner's. */
  readonly isInMenu: boolean;
}): JSX.Element {
  if (props.isInMenu) {
    return <MenuPlace destination={props.destination} isCurrent={props.isCurrent} />;
  }
  return props.destination.isLibrariesMenu === true ? (
    <LibrariesMenu destination={props.destination} isCurrent={props.isCurrent} />
  ) : (
    <PlaceLink destination={props.destination} isCurrent={props.isCurrent} />
  );
}

/** One of the menu's places, a choice of its list, by its name (app-shell-menu-place.tsx). */
function MenuPlace(props: {
  readonly destination: Destination;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { destination } = props;
  return (
    <AppShellMenuPlace
      route={destination.route}
      name={t(`nav.${destination.labelKey}`)}
      isUpdate={destination.labelKey === "update"}
      isAdmins={destination.audience === "admin"}
      isCurrent={props.isCurrent}
    />
  );
}

/** A place as a link to its route, by its icon where it has one, else its name. */
function PlaceLink(props: {
  readonly destination: Destination;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { destination } = props;
  const name = t(`nav.${destination.labelKey}`);
  const PlaceIcon = destination.icon;
  return (
    <li aria-current={props.isCurrent ? "page" : undefined}>
      {PlaceIcon === undefined ? (
        <Link to={destination.route}>{name}</Link>
      ) : (
        <Link to={destination.route} className="app-shell__place-icon" label={name}>
          <PlaceIcon className="app-shell__place-glyph" />
        </Link>
      )}
    </li>
  );
}

/**
 * The banner's Libraries (the owner, 2026-10-28: "make the libraries icon a menu that lists the
 * libraries under it"): a drop-down of the person's libraries by name, each its page, its kind's
 * icon before its name (library-kind.tsx), and nothing gathering them all, which D722 took away;
 * the one shown marked; the shared drop-down (drop-down.tsx), so on a TV it closes as
 * any chooser does, at Back, Left or Right, and scrolls within its height. With one library the icon
 * goes straight to its page, no menu of one; with none, or before they are read, to the Libraries
 * page, as it did.
 */
function LibrariesMenu(props: {
  readonly destination: Destination;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const libraries = useLibrariesReached();
  const route = useRoute();
  const { destination, isCurrent } = props;
  const sorted = libraries.state === "loaded" ? sortedLibraries(libraries.value) : [];
  const [only] = sorted;
  if (sorted.length < 2) {
    return (
      <PlaceLink
        destination={
          only === undefined
            ? destination
            : { ...destination, route: { screen: "browse", library: only.id } }
        }
        isCurrent={isCurrent}
      />
    );
  }
  const name = t(`nav.${destination.labelKey}`);
  const shown = route.screen === "browse" ? route.library : undefined;
  return (
    <li aria-current={isCurrent ? "page" : undefined}>
      <DropDown
        label={name}
        opener={<LibrariesIcon className="app-shell__place-glyph" />}
        openerClassName="app-shell__place-icon"
        openerNaming={{ "aria-label": name, title: name }}
        isFromItsTop
      >
        {sorted.map((library) => (
          <ListOption
            key={library.id}
            to={{ screen: "browse", library: library.id }}
            isCurrent={shown === library.id}
          >
            <LibraryKindGlyph kind={library.kind} className="app-shell__library-glyph" />
            {library.name}
          </ListOption>
        ))}
      </DropDown>
    </li>
  );
}

/**
 * The one menu, behind its icon: who is signed in where, the places it is given, and Sign out. It is
 * the chooser's drop-down (drop-down.tsx) with no chevron, its icon marked as where one is while the
 * current screen is one of its places (the owner, 2026-10-28: "the menu should share code with it,
 * the only real difference being that there's no extra visual indicator that it's a dropdown").
 */
function MainMenu(props: {
  readonly signedInAs:
    { readonly name: string; readonly deviceName: string | undefined } | undefined;
  /** The realm signed in to, said here on a phone, where the banner has no room for it. */
  readonly realm: string | undefined;
  readonly isCurrent: boolean;
  readonly onSignOut: () => void;
  readonly onSwitchHousehold: (() => void) | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const label = t("nav.menu");
  const own = useOwnDialogs(props.onSignOut);
  return (
    <div
      className={props.isCurrent ? "app-shell__menu app-shell__menu--current" : "app-shell__menu"}
    >
      <DropDown
        label={label}
        opener={<MenuIcon />}
        openerClassName="app-shell__menu-button"
        openerNaming={{ "aria-label": label, title: label }}
        isFromItsTop
        isGrownFromOpener
      >
        <MenuPlaces
          signedInAs={props.signedInAs}
          realm={props.realm}
          onSignOut={own.onSignOutAsked}
          onSwitchHousehold={props.onSwitchHousehold}
          onReportProblem={own.onReportProblem}
        >
          {props.children}
        </MenuPlaces>
      </DropDown>
      {own.dialogs}
    </div>
  );
}

/**
 * The question the menu's Sign out asks first (the owner, 2026-10-30: "Selecting 'sign out' should
 * open a confirmation"): the confirm (ui.md rule 8), plain, for signing out loses nothing, in the
 * menu's place, Cancel first and focused, then Sign out, a remote's arrows reaching both; only Sign
 * out signs out, and Cancel, Escape, Back or a press outside it leaves the person signed in.
 */
function SignOutAsked(props: {
  readonly onSignOut: () => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      question={t("nav.signOutAsked")}
      consequence={t("nav.signOutConsequence")}
      confirmLabel={t("nav.signOut")}
      isHarmless
      onConfirm={props.onSignOut}
      onClose={props.onCancel}
    />
  );
}

/**
 * What the menu holds, in order: who is signed in where, its places, Report a problem for someone
 * signed in (D524 §2), and Sign out last.
 */
function MenuPlaces(
  props: Omit<Parameters<typeof MainMenu>[0], "isCurrent"> & {
    readonly onReportProblem: () => void;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { signedInAs, realm } = props;
  return (
    <>
      {signedInAs === undefined ? null : (
        <ListNote>
          <div className="app-shell__who">
            {signedInAs.deviceName === undefined
              ? t("nav.signedInAs", { name: signedInAs.name })
              : t("nav.signedInAsOn", { name: signedInAs.name, device: signedInAs.deviceName })}
            {realm === undefined ? null : (
              <span className="app-shell__who-realm">{t("nav.realmTitle", { realm })}</span>
            )}
          </div>
        </ListNote>
      )}
      {props.children}
      {signedInAs === undefined ? null : (
        <ListOption onChoose={props.onReportProblem}>{t("problemReport.open")}</ListOption>
      )}
      {props.onSwitchHousehold === undefined ? null : (
        <ListOption onChoose={props.onSwitchHousehold}>{t("nav.switchHousehold")}</ListOption>
      )}
      <ListOption onChoose={props.onSignOut}>{t("nav.signOut")}</ListOption>
    </>
  );
}
