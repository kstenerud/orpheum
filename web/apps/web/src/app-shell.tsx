// SPDX-License-Identifier: MPL-2.0

import "./app-shell.css";

import { createContext, useState, type Context, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ProblemReportDialog } from "./problem-report.tsx";
import { ConfirmDialog } from "./confirm-button.tsx";
import { isOnTelevision } from "./input-mode.ts";
import { ManageFrame } from "./manage-frame.tsx";
import { ManagePlace, ManageRow } from "./manage-place.tsx";
import { OwnFrame } from "./own-frame.tsx";
import { useOpensFirstManagePage } from "./manage-start.ts";
import { LibrariesReachedContext, useLibrariesRead } from "./libraries-reached.ts";
import type { NavigationPartOpen } from "./navigation-behaviour.ts";
import type { NavigationProps } from "./navigation-parts.tsx";
import {
  firstManagePage,
  isManageScreen,
  isOwnScreen,
  navigationForm,
  shellClassOf,
  type LibraryOrder,
  type NavigationForm,
} from "./navigation-places.ts";
import { NavigationRail } from "./navigation-rail.tsx";
import { NavigationTabs } from "./navigation-tabs.tsx";
import { NavigationTelevision } from "./navigation-television.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { PageHasTopBarContext } from "./page-top-bar.ts";
import { NoticeNote } from "./notice-note.tsx";
import { usePhoneWidth, usePhoneWindow } from "./phone-width.ts";
import { ShellBanners } from "./shell-banners.tsx";
import { useReadsAheadOnPress } from "./read-on-press.ts";
import type { Route } from "./router.ts";
import { useShellPart } from "./shell-read.ts";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { UpdateProvider } from "./update.tsx";

/** A place Manage leads to, and whether this person may go there. */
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
    | "uiGallery";
  /** Who it shows to: an admin, or anyone while the admin has the pages for development turned on. */
  readonly audience: "admin" | "developer";
  /** Which list it stands in: the admin's area under Manage, or the pages for development. */
  readonly group: "manage" | "develop";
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
  { route: firstManagePage, labelKey: "identify", audience: "admin", group: "manage" },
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
  // Always there, with its pill while an update is known (D462 §8, D722 §9).
  { route: { screen: "update" }, labelKey: "update", audience: "admin", group: "manage" },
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
  /** Whether the person's role may host Watch Together, which shows them its sign while it is off. */
  readonly canHostWatchTogether: boolean;
  readonly currentScreen: Route["screen"];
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
 * window at least 600 px wide, tabs at a phone's bottom, and a television's rail of icons with its
 * panel (NavigationFrame). The server refuses a place to whoever it is not for, whatever shows here.
 */
export function AppShell(props: AppShellProps): JSX.Element {
  const form = navigationForm({ isTelevision: isOnTelevision(), isPhoneWidth: usePhoneWidth() });
  return (
    <UpdateProvider isAdmin={props.isAdmin}>
      <SharesLibrariesReached>
        <NavigationFrame {...props} form={form} />
      </SharesLibrariesReached>
    </UpdateProvider>
  );
}

/** A group's places as they are drawn for the person, each a row of Manage's list. */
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
 * Whether the bar of what plays elsewhere stands on screen (D722 §6): on every page but a Play page,
 * whose player has every control, and a Watch Together guest's own page (together-join.tsx), which
 * is the session's device there already, so the bar's connection beside it would come and go in the
 * others' list of who is here as the guest moves on to the film.
 */
function hasBarOfWhatPlays(screen: Route["screen"]): boolean {
  return screen !== "play" && screen !== "together";
}

/**
 * The frame with the navigation in the form's shape (D722 §1): the rail (navigation-rail.tsx), a
 * phone's tabs (navigation-tabs.tsx) or a television's rail (navigation-television.tsx), the screen
 * beside or over it, no bar over it. While the panel or the list of libraries is open the screen is
 * inert under it, so a key and a press stay in what is open. No Play page has any. Whoever has
 * Manage, an admin or one away from home, has its frame around each of its pages (ManageScreen,
 * D722 §9); a television has no Manage, and says where an admin administers under its note of an
 * update (D722 §11).
 */
function NavigationFrame(props: AppShellProps & { readonly form: NavigationForm }): JSX.Element {
  const [partOpen, setPartOpen] = useState<NavigationPartOpen>(undefined);
  const own = useOwnDialogs(props.onSignOut);
  const hasNavigation = props.currentScreen !== "play";
  const hasManage = props.isAdmin || props.administersFromHomeAt !== undefined;
  const navigation: NavigationProps = {
    isAdmin: props.isAdmin,
    libraryOrder: props.libraryOrder,
    signedInAs: props.signedInAs?.name,
    realm: props.realm,
    showsDeveloperPages: props.showsDeveloperPages === true,
    hasManage: hasManage && props.form !== "television",
    onLibraryOrderChange: props.onLibraryOrderChange,
    partOpen,
    onPartOpenChange: setPartOpen,
    onSignOutAsked: own.onSignOutAsked,
    onReportProblem: own.onReportProblem,
    onSwitchHousehold: props.onSwitchHousehold,
  };
  return (
    <div className={hasNavigation ? shellClassOf[props.form] : "app-shell"}>
      {hasNavigation ? (
        <NavigationOf
          form={props.form}
          navigation={navigation}
          administersFromHomeAt={props.administersFromHomeAt}
        />
      ) : null}
      <ShellMain isAdmin={props.isAdmin} isInert={hasNavigation && partOpen !== undefined}>
        <CanStartTogetherContext value={props.canHostWatchTogether}>
          <PageHasTopBarContext value={false}>
            <ManageScreen {...props} hasManage={hasManage} navigation={navigation} />
          </PageHasTopBarContext>
        </CanStartTogetherContext>
      </ShellMain>
      {hasBarOfWhatPlays(props.currentScreen) && props.form !== "television" ? (
        <NowPlayingPlace form={props.form} />
      ) : null}
      {own.dialogs}
    </div>
  );
}

/**
 * The screen, in Manage's frame where it is one of Manage's pages and the person has Manage (D722
 * §9): the list of its pages, the pages for development and the admin's account at the discovery at
 * its end, or for an admin away from home where they administer instead. A phone, upright or on its
 * side, has the list alone at Manage's own address; a window with room opens the first page there,
 * as does anyone the frame is not drawn for, a television or someone with no Manage, whom the
 * server answers.
 */
function ManageScreen(
  props: AppShellProps & {
    readonly form: NavigationForm;
    readonly hasManage: boolean;
    readonly navigation: NavigationProps;
  },
): JSX.Element {
  const isListAlone = usePhoneWindow();
  const isFramed =
    props.hasManage &&
    props.form !== "television" &&
    isManageScreen(props.currentScreen, props.hasManage);
  const hasListToShow = isFramed && (isListAlone || !props.isAdmin);
  useOpensFirstManagePage(props.currentScreen === "manage" && !hasListToShow);
  if (props.form === "rail" && isOwnScreen(props.currentScreen, props.hasManage)) {
    return (
      <OwnFrame
        navigation={props.navigation}
        hasManage={props.hasManage}
        currentScreen={props.currentScreen}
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
    <ManageFrame
      places={[...managePlaces(props, links("manage")), ...links("develop")]}
      isListAlone={isListAlone}
    >
      {props.children}
    </ManageFrame>
  );
}

/** The navigation in its form's shape; a television's with where an admin administers from. */
function NavigationOf(props: {
  readonly form: NavigationForm;
  readonly navigation: NavigationProps;
  readonly administersFromHomeAt: string | undefined;
}): JSX.Element {
  switch (props.form) {
    case "rail":
      return <NavigationRail {...props.navigation} />;
    case "tabs":
      return <NavigationTabs {...props.navigation} />;
    case "television":
      return (
        <NavigationTelevision
          {...props.navigation}
          updateNote={<AdministerFromHome address={props.administersFromHomeAt ?? ""} />}
        />
      );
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
 * Whether a screen renders in the shell, beside its navigation and in its one main landmark: a screen that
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
 * The admin's way to their account at the discovery, in Manage's list, opened in a tab of its own:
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
  return <ManageRow does={{ outside: accountAt }} name={t("nav.adminAccount")} />;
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

/** One of Manage's places, a row of its list, by its name (manage-place.tsx). */
function MenuPlace(props: {
  readonly destination: Destination;
  readonly isCurrent: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { destination } = props;
  return (
    <ManagePlace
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
      question={t("nav.signOutAsked")}
      consequence={t("nav.signOutConsequence")}
      confirmLabel={t("nav.signOut")}
      isHarmless
      onConfirm={props.onSignOut}
      onClose={props.onCancel}
    />
  );
}
