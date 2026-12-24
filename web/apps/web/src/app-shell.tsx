// SPDX-License-Identifier: MPL-2.0

import { NowPlayingBarDrawnContext } from "./now-playing-bar-drawn.ts";
import "./app-shell.css";

import { useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { ProblemReportDialog } from "./problem-report.tsx";
import { ConfirmDialog } from "./confirm-button.tsx";
import { useDeviceForm } from "./device-on-root.ts";
import { ListedPagesFrame } from "./listed-pages-frame.tsx";
import { ListedPage, ListedPageRow } from "./listed-page.tsx";
import { OwnFrame } from "./own-frame.tsx";
import { firstPageOf, useOpensFirstPage } from "./listed-pages-start.ts";
import {
  LibrariesReachedContext,
  useLibrariesRead,
  useLibrariesSorted,
} from "./libraries-reached.ts";
import { LibraryOrderMovingContext, useLibraryOrderMoving } from "./library-order-moving.ts";
import type { NavigationPartOpen } from "./navigation-behaviour.ts";
import type { NavigationProps } from "./navigation-parts.tsx";
import {
  firstAdminPage,
  isListedByAdmin,
  isAdminScreen,
  isOwnScreen,
  navigationFormOf,
  shellClassOf,
  type LibraryOrder,
  type NavigationForm,
} from "./navigation-places.ts";
import { NavigationRail } from "./navigation-rail.tsx";
import { NavigationTabs } from "./navigation-tabs.tsx";
import { NavigationTelevision } from "./navigation-television.tsx";
import { NowPlayingPlace } from "./now-playing-place-code.tsx";
import { NoticeNote } from "./notice-note.tsx";
import { usePhoneWindow } from "./phone-width.ts";
import { LinkGuestsBanners, ShellBanners } from "./shell-banners.tsx";
import { signOutQuestion } from "./sign-out-question.ts";
import { useReadsAheadOnPress } from "./read-on-press.ts";
import type { Route } from "./router.ts";
import { SwitchUser } from "./switch-user-code.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { useShellPart } from "./shell-read.ts";
import { useIsTheJoinAsked } from "./together-viewer-address.ts";
import { UpdateProvider } from "./update.tsx";

/** A place Admin leads to, and whether this person may go there. */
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
    | "needsAttention"
    | "network"
    | "update"
    | "developer"
    | "uiGallery";
  /** Who it shows to: an admin, or anyone while the admin has the pages for development turned on. */
  readonly audience: "admin" | "developer";
  /** Which list it stands in: the admin's area under Admin, or the pages for development. */
  readonly group: "admin" | "develop";
  /**
   * The screens beneath it, at which it is marked as the page shown too: Libraries under Admin
   * over a library's own page, the page creating one and a library's files.
   */
  readonly beneath?: readonly Route["screen"][];
}

/** Whether a destination is where the person is: its own screen, or one of those beneath it. */
function isAt(destination: Destination, screen: Route["screen"]): boolean {
  return destination.route.screen === screen || (destination.beneath?.includes(screen) ?? false);
}

const destinations: readonly Destination[] = [
  // What needs the admin, first in Server's list (the owner, 2026-12-16).
  {
    route: firstAdminPage,
    labelKey: "needsAttention",
    audience: "admin",
    group: "admin",
  },
  { route: { screen: "identify" }, labelKey: "identify", audience: "admin", group: "admin" },
  {
    route: { screen: "libraries" },
    labelKey: "libraries",
    audience: "admin",
    group: "admin",
    beneath: ["library", "new-library", "files"],
  },
  { route: { screen: "users" }, labelKey: "users", audience: "admin", group: "admin" },
  { route: { screen: "settings" }, labelKey: "settings", audience: "admin", group: "admin" },
  { route: { screen: "jobs" }, labelKey: "jobs", audience: "admin", group: "admin" },
  {
    route: { screen: "failed-files" },
    labelKey: "failedFiles",
    audience: "admin",
    group: "admin",
  },
  { route: { screen: "system" }, labelKey: "system", audience: "admin", group: "admin" },
  {
    route: { screen: "network" },
    labelKey: "network",
    audience: "admin",
    group: "admin",
  },
  // Always there, with its pill while an update is known (D462 §8, D722 §9).
  { route: { screen: "update" }, labelKey: "update", audience: "admin", group: "admin" },
  // This device's debug switch (R72), an admin's alone (D755 §4).
  { route: { screen: "developer" }, labelKey: "developer", audience: "admin", group: "admin" },
  {
    route: { screen: "ui-gallery" },
    labelKey: "uiGallery",
    audience: "developer",
    group: "develop",
  },
];

/** What the shell is drawn for. */
export interface AppShellProps {
  readonly isAdmin: boolean;
  readonly currentScreen: Route["screen"];
  /**
   * Whether the screen stands alone, with no navigation and no bar of what plays: a guest's page
   * while it asks them to answer their link (useIsTheJoinAsked).
   */
  readonly isAlone?: boolean | undefined;
  readonly onSignOut: () => void;
  /** Who is signed in, and on which device, once known: said in the navigation. */
  readonly signedInAs:
    { readonly name: string; readonly deviceName: string | undefined } | undefined;
  /** The realm the person signed in to the server by, when they did: shown in the navigation (D297 §5). */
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
   * where they do, or "" when it has none ready; undefined for anyone else. Under Admin the menu
   * then says so, in place of places it cannot offer.
   */
  readonly administersFromHomeAt?: string | undefined;
  /** The person's order of their libraries and their favorites among them (D722 §4), once known. */
  readonly libraryOrder?: LibraryOrder | undefined;
  /** Writes the person's order as they changed it; a shell given none keeps no change. */
  readonly onLibraryOrderChange?: ((order: LibraryOrder) => Promise<void>) | undefined;
  readonly children: ReactNode;
}

/** A shell given no way to write the order keeps no change: the row goes back, and says so. */
function keepNoChange(): Promise<void> {
  return Promise.reject(new Error("this shell was given no way to write the order"));
}

/**
 * The frame every screen renders in: the navigation, and one main landmark holding the screen. The
 * navigation's form follows the window's width and the device (D722 §1): a rail at the left of a
 * window at least 600 px wide, tabs at a phone's bottom, and a television's rail of icons with its
 * panel (NavigationFrame). The server refuses a place to whoever it is not for, whatever shows here.
 */
export function AppShell(props: AppShellProps): JSX.Element {
  const form = navigationFormOf[useDeviceForm()];
  return (
    <UpdateProvider isAdmin={props.isAdmin}>
      <SharesLibrariesReached>
        <NavigationFrame {...props} form={form} />
      </SharesLibrariesReached>
    </UpdateProvider>
  );
}

/**
 * A guest by link's frame, signed in to nothing (D246 §3): the shell's, so their Play page stands
 * where everyone's does and fills the space above the bar as theirs does (D816, D774 §9), but with no
 * navigation, of the banners only the local network's (LinkGuestsBanners), nothing of an account, and the bar with no last played, a guest by link
 * having no history of their own; never a bar on a television, whose player's overlay holds the pill,
 * the place drawing the sheet it opens; none while the page asks them to answer their link
 * (useIsTheJoinAsked). Inside their session and its cast, so the bar's sheet works them as a
 * signed-in guest's does, and its back arrow leaves as the pop-up's Leave does (P17, D752 §4).
 */
function LinkGuestsShell(props: { readonly children: ReactNode }): JSX.Element {
  const form = navigationFormOf[useDeviceForm()];
  const isTheJoinAsked = useIsTheJoinAsked();
  return (
    <div className="app-shell">
      <ShellMain banners={<LinkGuestsBanners />} under={undefined}>
        {props.children}
      </ShellMain>
      {isTheJoinAsked ? null : (
        <NowPlayingPlace form={form} hasFilm={false} isBarDrawn={form !== "television"} />
      )}
    </div>
  );
}

/**
 * The frame a guest by link's page is drawn in, the app's (linkGuestsFrame): the shell, with none of
 * the app (D816), and the tab's notice the join, a page of its own, sets beside it (D758).
 */
export interface LinkGuestsFrame {
  readonly shell: (props: { readonly children: ReactNode }) => JSX.Element;
  readonly notice: () => JSX.Element | null;
}

/**
 * A guest by link's frame as the app hands it to their page (GuestsWayIn): the shell, and the tab's
 * notice their join, a page of its own, sets beside it (D758). Handed in, not imported there, so
 * neither leaves the client's entry for that page's chunk, which every page would then load apart.
 */
export const linkGuestsFrame: LinkGuestsFrame = { shell: LinkGuestsShell, notice: NoticeNote };

/** A group's places as they are drawn for the person, each a row of Admin's list. */
function placesOf(shell: AppShellProps): (group: Destination["group"]) => JSX.Element[] {
  return (group) =>
    destinations
      .filter(
        (destination) => destination.group === group && isShownTo(destination.audience, shell),
      )
      .map((destination) => (
        <MenuPlace
          key={`${destination.group}-${destination.labelKey}`}
          destination={destination}
          isCurrent={isAt(destination, shell.currentScreen)}
        />
      ));
}

/**
 * Whether the screen has the navigation beside it: none on a Play page, a guest's (/together), nor
 * Calibrate display, which has the whole screen (D814 C7).
 */
function hasNavigationAround(props: Pick<AppShellProps, "currentScreen" | "isAlone">): boolean {
  return (
    props.currentScreen !== "play" &&
    props.currentScreen !== "together" &&
    props.currentScreen !== "calibrate-display" &&
    props.isAlone !== true
  );
}

/**
 * Whether the bar of what plays is left out under the screen. It is drawn on every page, the Play page's and a
 * guest's own among them (D752; the revamp's slice 2), a television's too but its Play page, whose
 * overlay draws the pill in its buttons row, as full screen's does (D792, D777 §2), the place
 * drawing the sheet that pill opens, and no bar (NowPlayingPlace's isBarDrawn); never under Calibrate
 * display, which has the whole screen (D814 C7), nor a screen standing alone:
 * the page's one connection is the session's too (D759).
 */
function isBarHiddenUnder(
  props: Pick<AppShellProps, "currentScreen" | "isAlone"> & { readonly form: NavigationForm },
): boolean {
  return (
    props.isAlone === true ||
    props.currentScreen === "calibrate-display" ||
    (props.form === "television" && props.currentScreen === "play")
  );
}

/**
 * The frame with the navigation in the form's shape (D722 §1): the rail (navigation-rail.tsx), a
 * phone's tabs (navigation-tabs.tsx) or a television's rail (navigation-television.tsx), the screen
 * beside or over it, no bar over it. While the panel or the list of libraries is open the screen is
 * inert under it, so a key and a press stay in what is open. No Play page has any, nor a Watch
 * Together guest's page (/together), joined or not: a signed-in guest saw the tabs under the session
 * they had joined by its link (the owner, 2026-12-21). Whoever has
 * Admin, an admin or one away from home, has its frame around each of its pages (FramedScreen,
 * D722 §9), on a television too.
 */
function NavigationFrame(props: AppShellProps & { readonly form: NavigationForm }): JSX.Element {
  const [partOpen, setPartOpen] = useState<NavigationPartOpen>(undefined);
  const own = useOwnDialogs(props.onSignOut);
  const hasNavigation = hasNavigationAround(props);
  const hasAdmin = props.isAdmin || props.administersFromHomeAt !== undefined;
  const isBarDrawn = !isBarHiddenUnder(props);
  const moving = useLibraryOrderMoving(
    props.libraryOrder,
    useLibrariesSorted().map((library) => library.id),
    props.onLibraryOrderChange ?? keepNoChange,
  );
  const household = useHousehold(props.realm);
  const navigation: NavigationProps = {
    isAdmin: props.isAdmin,
    moving,
    signedInAs: props.signedInAs?.name,
    realm: household,
    showsDeveloperPages: props.showsDeveloperPages === true,
    hasAdmin,
    partOpen,
    onPartOpenChange: setPartOpen,
    onSignOutAsked: own.onSignOutAsked,
    onReportProblem: own.onReportProblem,
    onSwitchHousehold: props.onSwitchHousehold,
  };
  return (
    <div className={hasNavigation ? shellClassOf[props.form] : "app-shell"}>
      {/* On the Play page and a guest's too, which have no navigation: kept in it, a Google Cast
          device's connect and Cast session outlived the cast there (the owner, staging, 2026-12-22). */}
      {props.isAlone === true ? null : <CastsKeptOnEveryPage />}
      {hasNavigation ? <NavigationOf form={props.form} navigation={navigation} /> : null}
      <ShellMain
        banners={<ShellBanners isAdmin={props.isAdmin} />}
        under={hasNavigation && partOpen !== undefined ? underOf[props.form] : undefined}
      >
        <LibraryOrderMovingContext value={moving}>
          <NowPlayingBarDrawnContext value={isBarDrawn}>
            <FramedScreen {...props} hasAdmin={hasAdmin} navigation={navigation} />
          </NowPlayingBarDrawnContext>
        </LibraryOrderMovingContext>
      </ShellMain>
      {props.isAlone === true ? null : (
        <NowPlayingPlace form={props.form} hasFilm isBarDrawn={isBarDrawn} />
      )}
      {own.dialogs}
    </div>
  );
}

/**
 * The screen in its frame: the person's own pages in You's (own-frame.tsx, D724 §4, R82);
 * an admin's in Admin's where the person has Admin (D722 §9): the list of its pages, the pages for
 * development and the admin's account at the discovery at its end, or for an admin away from home
 * where they administer instead. A phone, upright or on its side, has Admin's list alone at
 * Admin's own address; a window with room opens the first page there, as does anyone the frame is
 * not drawn for, a television or someone with no Admin, whom the server answers. Manage's own
 * address is its list alone on a phone too, whose panel has no rows for its pages (the owner,
 * 2026-12-16), and opens its first page elsewhere (D725 §1). Switch user or sign out stands in no
 * frame, the shell drawing it for the Sign out it asks (D725 §2); nor does a screen with no
 * navigation around it, Calibrate display above all, which has the whole screen (D814 C7): in You's
 * frame its list stood under the page unseen, and a remote's Left went to the list's This device,
 * never to the page's left edge (the owner, Fire TV, 2026-12-24).
 */
function FramedScreen(
  props: AppShellProps & {
    readonly form: NavigationForm;
    readonly hasAdmin: boolean;
    readonly navigation: NavigationProps;
  },
): JSX.Element {
  const { t } = useTranslation();
  const isListAlone = usePhoneWindow();
  const isFramed = useAdminFramed(props, isListAlone);
  if (!hasNavigationAround(props)) {
    return <>{props.children}</>;
  }
  if (props.currentScreen === "switch-user") {
    return (
      <LaterScreen resetKey="switch-user">
        <SwitchUser
          name={props.signedInAs?.name}
          realm={props.navigation.realm}
          onSignOutAsked={props.navigation.onSignOutAsked}
          onSwitchHousehold={props.navigation.onSwitchHousehold}
        />
      </LaterScreen>
    );
  }
  if (isOwnScreen(props.currentScreen, props.hasAdmin)) {
    return (
      <OwnFrame
        form={props.form}
        navigation={props.navigation}
        hasAdmin={props.hasAdmin}
        currentScreen={props.currentScreen}
        isListAlone={isListAlone}
      >
        {props.children}
      </OwnFrame>
    );
  }
  if (!isFramed) {
    return <>{props.children}</>;
  }
  const links = placesOf(props);
  return (
    <ListedPagesFrame
      name={t("nav.admin")}
      places={[...adminPlaces(props, links("admin")), ...links("develop")]}
      isListAlone={isListAlone}
      list={{ at: "admin", names: isListedByAdmin }}
    >
      {props.children}
    </ListedPagesFrame>
  );
}

/**
 * Whether the screen stands in Admin's frame, and opens the page a frame's own address stands for
 * by the one rule of both frames (listed-pages-start.ts's firstPageOf): Admin's list is drawn only
 * where its frame is, and is a note for an admin away from home; Manage's frame is always drawn.
 */
function useAdminFramed(
  props: AppShellProps & { readonly form: NavigationForm; readonly hasAdmin: boolean },
  isListAlone: boolean,
): boolean {
  const isFramed = props.hasAdmin && isAdminScreen(props.currentScreen, props.hasAdmin);
  const isFrameDrawn = isFramed || isOwnScreen(props.currentScreen, props.hasAdmin);
  useOpensFirstPage(
    firstPageOf(props.currentScreen, {
      isListDrawnAlone: isFrameDrawn && isListAlone,
      isListANote: isFramed && !props.isAdmin,
    }),
  );
  return isFramed;
}

/** The navigation in its form's shape. */
function NavigationOf(props: {
  readonly form: NavigationForm;
  readonly navigation: NavigationProps;
}): JSX.Element {
  switch (props.form) {
    case "rail":
      return <NavigationRail {...props.navigation} />;
    case "tabs":
      return <NavigationTabs {...props.navigation} />;
    case "television":
      return <NavigationTelevision {...props.navigation} />;
  }
}

/**
 * What the rows of the person's own ask that is no page, and the dialogs that answer: Sign out's
 * question first (SignOutAsked), and the problem report (D524 §2). One answer for a phone's drawer
 * and the list of the person's own pages (own-frame.tsx).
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
 * The libraries the person reaches, read once for the navigation and every screen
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
    case "admin":
      return shell.isAdmin;
    case "developer":
      return shell.showsDeveloperPages === true;
  }
}

/**
 * How the screen stands under the navigation's open panel: inert, or on a television hidden from
 * what reads the page aloud and no more. Making a page inert restyles every element of it, which
 * was near half of what opening the panel cost on a page of posters and more on a television's
 * slow processor (the owner, 2026-12-16: "a longer delay when moving left opens the expanded
 * rail"); and a television needs none of it, its panel holding the arrows and its backdrop taking
 * a press (navigation-television.tsx).
 */
type UnderThePanel = "inert" | "hidden";

const underOf: Readonly<Record<NavigationForm, UnderThePanel>> = {
  rail: "inert",
  tabs: "inert",
  television: "hidden",
};

/**
 * The screen, under its banners (ShellBanners: what the browser is doing, an admin's security update
 * pending) and the tab's notice.
 */
function ShellMain(props: {
  readonly banners: ReactNode;
  /** How it stands under the navigation's open panel, a key and a press kept out (D722 §1). */
  readonly under: UnderThePanel | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  // A press of a link to a title's or a series' page reads it as the link follows (read-on-press.ts).
  const readsAhead = useReadsAheadOnPress();
  return (
    <main
      className="app-shell__main"
      inert={props.under === "inert"}
      aria-hidden={props.under === "hidden" ? true : undefined}
      onClickCapture={readsAhead}
    >
      {props.banners}
      <NoticeNote />
      {props.children}
    </main>
  );
}

/**
 * The household said beside who is signed in: the realm the person signed in by, else the one the
 * server says it is found by in the shell's first read, so a page reached by a link or a kept
 * session says it too (the owner, 2026-12-16).
 */
function useHousehold(signedInBy: string | undefined): string | undefined {
  const fromShell = useShellPart((shell) => shell.household);
  if (signedInBy !== undefined) {
    return signedInBy;
  }
  return fromShell === undefined || fromShell === "waiting" ? undefined : fromShell.value;
}

/**
 * The admin's way to their account at the discovery, in Admin's list, opened in a tab of its own:
 * where the server is connected to a discovery that keeps its households' admin accounts, and
 * nothing otherwise (the owner, 2026-11-20). Where it is comes in the shell's first read alone: a
 * read that carried none offers none, and the System page still links to Network.
 */
function AdminAccountPlace(): JSX.Element | null {
  const { t } = useTranslation();
  const fromShell = useShellPart((shell) => shell.adminAccountOrigin);
  const accountOrigin = fromShell === undefined || fromShell === "waiting" ? "" : fromShell.value;
  if (accountOrigin === "") {
    return null;
  }
  return <ListedPageRow does={{ outside: accountOrigin }} name={t("nav.adminAccount")} />;
}

/**
 * Admin's places: the admin's, their account at the discovery last, or for an admin away from home
 * where they administer instead.
 */
function adminPlaces(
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

/** One of Admin's places, a row of its list, by its name (listed-page.tsx). */
function MenuPlace(props: {
  readonly destination: Destination;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { destination } = props;
  return (
    <ListedPage
      route={destination.route}
      name={t(`nav.${destination.labelKey}`)}
      isAdmins={destination.audience === "admin"}
      isCurrent={props.isCurrent}
    />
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
      {...signOutQuestion(t)}
      confirmLabel={t("nav.signOut")}
      onConfirm={props.onSignOut}
      onClose={props.onCancel}
    />
  );
}
