// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";
import { useCallback, useMemo, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ReloadWhenOutdated } from "./reload-when-outdated.tsx";
import { AppShell } from "./app-shell.tsx";
import { NoticeNote } from "./notice-note.tsx";
import { NameThisScreen } from "./name-this-screen-code.tsx";
import { useLibraryOrderWrite } from "./library-order-moving.ts";
import { navigationFormOf, type LibraryOrder } from "./navigation-places.ts";
import { useDeviceForm } from "./device-on-root.ts";
import { NowPlayingPlace } from "./now-playing-place-code.tsx";
import { browserStorage, tabStorage } from "./browser-storage.ts";
import { Home } from "./home.tsx";
import { IsGuestContext } from "./play-guest.ts";
import { InputLayer } from "./input-layer.tsx";
import { LiveProvider } from "./live.tsx";
import { useEpisodesReachedLetGoOnGoing } from "./episode-reached.ts";
import { useLeavesFullScreen } from "./film-fullscreen.ts";
import { OpenedAsContext } from "./around-file.ts";
import {
  About,
  Privacy,
  PrivacyPage,
  Account,
  CastingLeft,
  CastReady,
  CreateLibraryPage,
  Welcome,
  CreditedPerson,
  Files,
  HowToUpdate,
  Identify,
  Jobs,
  FailedFiles,
  Libraries,
  LibraryBrowse,
  LibraryPage,
  NeedsAttention,
  Play,
  Register,
  Series,
  Settings,
  SignIn,
  SoundTiming,
  CalibrateDisplay,
  System,
  Network,
  ThisDevice,
  YourLibraries,
  Title,
  TogetherLeft,
  GuestsWayIn,
  UiGallery,
  UserPage,
  Users,
  useLoadsAhead,
  type LoadedAhead,
  usePreloadsSignIn,
} from "./later-screens.tsx";
import {
  DebugDrawer,
  DebugSwitchContext,
  DebugToolsContext,
  debugPanelClass,
  useDebugSwitch,
} from "./debug-tools.tsx";
import { usePanel } from "./for-testers-panel.ts";
import { Developer } from "./developer.tsx";
import { chipsOf } from "./list-filters.ts";
import { BackgroundChangesContext } from "./polling.ts";
import type { Route } from "./router.ts";
import { InterestSaidEveryContext } from "./page-interest.ts";
import { useDataCapsSettledWithTheCore } from "./data-cap-core.ts";
import { usePathMoveCount, useRoute, useServices, useToken } from "./services.ts";
import { useHasBackMySessions } from "./together-mine.ts";
import { useMembership } from "./together-membership.ts";
import { GuestHeld } from "./together-guest-held.tsx";
import { forgetMembership, type Membership } from "./together-storage.ts";
import { useIsTheJoinAsked } from "./together-viewer-address.ts";
import { SessionVoiceProvider } from "./together-voice.tsx";
import { Remembered, useRemembered } from "./remembered.ts";
import { ShellReadContext, useShellPart, type ShellRead } from "./shell-read.ts";
import { WithKeptPage } from "./kept-page.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { StatusNote } from "./status-note.tsx";
import { MeContext, useShellMeRead, type Me } from "./signed-in-me.ts";
import {
  useClientSettingsRead,
  useReadyAheadOfTheServer,
  useServersPoller,
} from "./client-settings-read.ts";
import { useSignOut } from "./sign-out.ts";
import { forgetTheSession } from "./session-forgetting.ts";
import { rememberAnswer, type Resource } from "./use-resource.ts";
import { IsAdminContext } from "./is-admin.ts";

/**
 * The client: sign-in until there is a session, then the shell and the route's screen, every one
 * driven by a remote, a keyboard or a controller through the input layer (input-layer.tsx). A
 * registration invitation is its own page, signed in or not (D218 §2); so is a Watch Together
 * viewer's, who sees only the host's playback, never the app around it (D246 §3).
 */
export function App(): JSX.Element {
  const route = useRoute();
  useEpisodesReachedLetGoOnGoing();
  return (
    <InputLayer>
      <RoutedApp route={route} />
      <ReloadWhenOutdated route={route} />
    </InputLayer>
  );
}

/** The screen route names, signed in or not. */
function RoutedApp(props: { readonly route: ReturnType<typeof useRoute> }): JSX.Element {
  const token = useToken();
  useTheSessionForgottenAsItChanges(token);
  const isLeavingForTheDiscovery = useIsLeavingForTheDiscovery(token);
  usePreloadsSignIn(token === undefined);
  const viewing = useMembership(browserStorage, "viewer");
  if (props.route.screen === "register") {
    return (
      <LaterScreen resetKey={props.route.screen}>
        <Register />
      </LaterScreen>
    );
  }
  if (isLinkGuestsPage(props.route, token, viewing)) {
    // A guest by link alone sees none of the app (D246 §3): a page of its own, no debug tools, around
    // their Play page too (D740's slice 8), kept as they go between the two. A signed-in guest's is a
    // screen in the shell (D372 §9; Screen).
    return (
      <LaterScreen resetKey="together">
        <LiveProvider>
          <div className="now-playing-frame">
            {/* The bar inside the page, with the guest by link it holds, so its ‹ leaves as the
                pop-up's Leave does (P17). */}
            <GuestsWayIn bar={<LinkGuestsBar />} />
            {/* What failed that should have worked is said here as in the shell (D758). */}
            <NoticeNote />
          </div>
        </LiveProvider>
      </LaterScreen>
    );
  }
  if (props.route.screen === "privacy" && token === undefined) {
    // Readable by anyone, a reviewer with no server among them (trakt.md): a page of its own.
    return (
      <LaterScreen resetKey={props.route.screen}>
        <PrivacyPage />
      </LaterScreen>
    );
  }
  if (token !== undefined) {
    return <SignedIn />;
  }
  return isLeavingForTheDiscovery ? (
    <LeavingForSignIn />
  ) : (
    <LaterScreen resetKey={props.route.screen}>
      <SignIn />
    </LaterScreen>
  );
}

/**
 * The bar on a guest by link's page as on every page in the shell (D752; the revamp's slice 2), with
 * no last played, a guest by link having no history of their own; never on a television.
 */
function LinkGuestsBar(): JSX.Element | null {
  const form = navigationFormOf[useDeviceForm()];
  // None while the page asks them to answer their link (useIsTheJoinAsked).
  const isTheJoinAsked = useIsTheJoinAsked();
  // A television's has no bar, its player's overlay holding the pill; the place draws the sheet that
  // pill opens.
  return isTheJoinAsked ? null : (
    <NowPlayingPlace form={form} hasFilm={false} isBarDrawn={form !== "television"} />
  );
}

/**
 * Whether the route is a guest by link's, signed in to nothing (GuestsWayIn): their page
 * (/together), or, kept a membership by this browser, any page, held to the Play page of the group's
 * film while in the session (D740's slice 8; GuestHeld, P16, D787 §7).
 */
function isLinkGuestsPage(
  route: Route,
  token: string | undefined,
  viewing: Membership | undefined,
): boolean {
  if (token !== undefined) {
    return false;
  }
  return route.screen === "together" || viewing !== undefined;
}

/**
 * Has the tab forget everything it holds of the session as it changes, signed out or signed in anew,
 * in the one place that does (session-forgetting.ts), so no one's page draws what an earlier session
 * read: drawn in the same render, before any page under it reads what it remembers. A sign-in ended
 * elsewhere, as a 401 ends it, lets a signed-in guest's session go too: they go to sign in, not to a
 * guest by link's page holding them (P16, D787 §7).
 */
function useTheSessionForgottenAsItChanges(token: string | undefined): void {
  const [heldOf, setHeldOf] = useState(token);
  if (token !== heldOf) {
    forgetTheSession();
    if (token === undefined) {
      forgetMembership(browserStorage(), "viewer");
    }
    setHeldOf(token);
  }
}

/**
 * Whether this page, under a discovery's loader that leaves for the discovery's sign-in once signed
 * out (Services.willLeaveWhenSignedOut; client-origin-run.ts's leaveWhenSignedOut), was signed
 * out: the server's sign-in, drawn meanwhile, showed for a while before the discovery's replaced it
 * (the owner's Fire TV, 2026-10-29: "That would be confusing for a user"). A page that opened signed
 * out shows the server's sign-in as before, the loader going nowhere.
 */
function useIsLeavingForTheDiscovery(token: string | undefined): boolean {
  const { realm, willLeaveWhenSignedOut } = useServices();
  const [wasSignedIn, setWasSignedIn] = useState(token !== undefined);
  if (token !== undefined && !wasSignedIn) {
    setWasSignedIn(true);
  }
  return (willLeaveWhenSignedOut ?? realm !== undefined) && wasSignedIn && token === undefined;
}

/** What a page signed out shows while the loader takes it to the discovery's sign-in. */
function LeavingForSignIn(): JSX.Element {
  const { t } = useTranslation();
  return <p>{t("signIn.leaving")}</p>;
}

/** Who is signed in, a way to read it again, and what the shell's one essential read said. */
interface SignedInRead {
  readonly me: Resource<components["schemas"]["UserBody"]>;
  readonly readMeAgain: () => void;
  /** Keeps a change the client made to who is signed in as the answer read, asking nothing. */
  readonly keepMe: (me: Me) => void;
  readonly shellRead: ShellRead;
}

/**
 * Reads who is signed in, again on each path the page moves to, its first read the shell's one
 * essential read (D476), and keeps what it said last while it is read again.
 */
function useSignedInRead(): SignedInRead {
  const { session, firstRead } = useServices();
  const route = useRoute();
  // Read again on each path the page moves to: an admin administers only from home (D297 §6), and a
  // page that started on the core's public name and moved to its LAN name showed no admin until
  // reloaded (the owner's Chrome, 2026-10-15).
  const meKey = `me:${String(usePathMoveCount())}`;
  // The first read is the shell's one essential read, which carries what the shell reads as it starts
  // (D476, principles §30); after a sign-in, its answer stands for that read, and none is made; so
  // does the first read the page's start handed, with the screen's and the sessions' (D723 §2).
  const [firstMeKey] = useState(meKey);
  const [handedUser] = useState(() => {
    firstRead?.handOnce(route);
    return session.handedUser() ?? firstRead?.me();
  });
  const isFirstRead = meKey === firstMeKey;
  const [meNow, readMeAgain] = useShellMeRead(meKey, {
    isShellRead: isFirstRead,
    given: isFirstRead && handedUser !== undefined ? { value: handedUser } : undefined,
  });
  const [shellRead, setShellRead] = useState<ShellRead>(
    handedUser === undefined ? { state: "waiting" } : { state: "read", shell: handedUser.shell },
  );
  if (shellRead.state === "waiting" && meNow.state !== "loading") {
    setShellRead({
      state: "read",
      shell: meNow.state === "loaded" ? meNow.value.shell : undefined,
    });
  }
  // While it is read again, what it said last stays: the warning sign and the admin's places went
  // and came back at each move (the owner, 2026-10-17: "disappears for a split-second every now and
  // then").
  // Kept by this signed-in page alone, so another sign-in never starts from it.
  const [rememberedMe] = useState(() => new Remembered<components["schemas"]["UserBody"]>());
  const me = useRemembered("me", meNow, rememberedMe);
  const keepMe = useCallback(
    (value: Me): void => {
      rememberAnswer(meKey, value);
    },
    [meKey],
  );
  return { me, readMeAgain, keepMe, shellRead };
}

/**
 * The signed-in client. A session the server no longer knows is signed out by the watch every
 * request passes (signed-out-watch.ts), with the server's reason.
 */
function SignedIn(): JSX.Element {
  const { t } = useTranslation();
  const { session } = useServices();
  const route = useRoute();
  const { me, readMeAgain, keepMe, shellRead } = useSignedInRead();
  // A person's shell and screen start reading alongside the read of who is signed in, not after it
  // (D476). A guest receiver, refused every read of a person's own, the client settings and the
  // person's Watch Together sessions among them (D469 §4, D465 §2), starts none: a session not yet
  // known to be a person's waits for the read, which says whose it is for the next start.
  const knownAs = session.knownAs();
  if (me.state === "loaded") {
    const kind = isGuestReceiver(me) ? "guestReceiver" : "person";
    const isAdmin = kind === "person" && me.value.isAdmin;
    if (kind !== knownAs || isAdmin !== session.isKnownAdmin()) {
      session.noteKnownAs(kind, isAdmin);
    }
  }
  if (me.state === "loading" && knownAs !== "person") {
    return <StatusNote told={{ kind: "loading", text: t("common.loading") }} />;
  }
  if (isGuestReceiver(me)) {
    return (
      <IsGuestContext value={true}>
        <GuestReceiving route={route} />
      </IsGuestContext>
    );
  }
  return (
    <ShellReadContext value={shellRead}>
      <PersonSignedIn me={me} readMeAgain={readMeAgain} keepMe={keepMe} route={route} />
    </ShellReadContext>
  );
}

/**
 * The signed-in client of a person, not a guest receiver: its shell, its screens and what every
 * screen shares, read alongside who is signed in (me), which may still be loading.
 */
/**
 * What every signed-in page draws over itself: Name this screen, asked as a cast is taken (D773 §4),
 * and the Debug drawer, while the admin's switch is on (R72, D755 §4).
 */
function OverEveryPage(props: { readonly debugPanel: HTMLElement | undefined }): JSX.Element {
  return (
    <>
      <NameThisScreen />
      {props.debugPanel === undefined ? null : <DebugDrawer panel={props.debugPanel} />}
    </>
  );
}

function PersonSignedIn(props: {
  readonly me: Resource<components["schemas"]["UserBody"]>;
  readonly readMeAgain: () => void;
  readonly keepMe: (me: Me) => void;
  readonly route: Route;
}): JSX.Element {
  const { session, realm, switchHousehold } = useServices();
  const { me, readMeAgain, keepMe, route } = props;
  const signOut = useSignOut();
  // Until the read of who is signed in answers, an admin is who the session last knew as one.
  const wasAdmin = useMemo(() => session.isKnownAdmin(), [session]);
  const isAdmin = me.state === "loaded" ? me.value.isAdmin : wasAdmin;
  // Who is signed in, for every screen that needs to know, read once here (D478).
  const signedInMe = useMemo(() => ({ me, readMeAgain, keepMe }), [me, readMeAgain, keepMe]);
  // The Debug drawer, an admin's while this device's switch is on (R72, D755 §4).
  const debugSwitch = useDebugSwitch();
  const debugPanel = usePanel(debugPanelClass);
  const shownDebugPanel = isAdmin && debugSwitch.isOn ? debugPanel : undefined;
  const writeLibraryOrder = useLibraryOrderWrite(readMeAgain);
  // The person's quality for limited networks and this network's word, the core's, settled with
  // this browser at each read (D769).
  useDataCapsSettledWithTheCore(me.state === "loaded" ? me.value.preferences : undefined);
  const clientSettings = useClientSettings();
  const poller = useServersPoller(clientSettings);
  useReadyAheadOfTheServer(clientSettings);
  // The session this tab hosts, whose voice every screen shares (D281 §5).
  const hostMembership = useMembership(tabStorage, "host");
  const isTheJoinAsked = useIsTheJoinAsked();
  // A session this person is in follows them to this device (D267 §2); one not had back is
  // offered again by the screens that start or join one.
  useHasBackMySessions();
  return (
    <IsAdminContext value={isAdmin}>
      <DebugSwitchContext value={debugSwitch}>
        <DebugToolsContext value={shownDebugPanel}>
          <LiveProvider>
            <SessionVoiceProvider hosting={hostMembership}>
              <BackgroundChangesContext value={poller}>
                <InterestSaidEveryContext value={clientSettings?.interestSaidEverySeconds ?? 15}>
                  <AppShell
                    isAdmin={isAdmin}
                    signedInAs={signedInAsOf(me)}
                    currentScreen={route.screen}
                    isAlone={isTheJoinAsked}
                    libraryOrder={libraryOrderOf(me)}
                    onLibraryOrderChange={writeLibraryOrder}
                    administersFromHomeAt={administersFromHomeAt(me)}
                    realm={realm}
                    showsDeveloperPages={clientSettings?.shouldShowDeveloperPages === true}
                    onSwitchHousehold={switchHousehold}
                    onSignOut={signOut}
                  >
                    <MeContext value={signedInMe}>
                      <GuestHeld>
                        <Screen route={route} />
                      </GuestHeld>
                    </MeContext>
                    <OverEveryPage debugPanel={shownDebugPanel} />
                  </AppShell>
                </InterestSaidEveryContext>
              </BackgroundChangesContext>
            </SessionVoiceProvider>
          </LiveProvider>
        </DebugToolsContext>
      </DebugSwitchContext>
    </IsAdminContext>
  );
}

/** The server settings every client reads, once read. */
function useClientSettings(): components["schemas"]["ClientSettingsBody"] | undefined {
  const clientSettings = useClientSettingsRead(useShellPart((shell) => shell.clientSettings));
  return clientSettings.state === "loaded" ? clientSettings.value : undefined;
}

/** The screens whose code loads ahead while route shows: those it leads to. */
function loadedAheadOn(route: Route): LoadedAhead | undefined {
  if (route.screen === "title" || route.screen === "series-page") {
    return "play";
  }
  const listsFilmsAndSeries = ["home", "browse", "person"];
  return listsFilmsAndSeries.includes(route.screen) ? "film-and-series" : undefined;
}

/**
 * The screens full screen stays on: the film's (Screen), and Calibrate display's, which asks for it so
 * that no bar of the browser hides an edge (D814 C7).
 */
const holdsFullScreen: readonly Route["screen"][] = ["play", "cast-ready", "calibrate-display"];

/** The screen a route names. */
export function Screen(props: { readonly route: Route }): JSX.Element {
  const { t } = useTranslation();
  // A film's and a series' pages lead to Play, and the lists to them: their code loads ahead there
  // (later-screens.tsx).
  useLoadsAhead(loadedAheadOn(props.route));
  // Full screen is a film's: the next one's Play page, or a receiver's ready page between films
  // (D364 §5), keeps it; any other screen leaves it.
  useLeavesFullScreen(!holdsFullScreen.includes(props.route.screen));
  // One function while the language stays, so a page kept under Play is not drawn again by it.
  const screenOf = useCallback(
    (route: Route) =>
      viewerScreen(route) ??
      nonLibraryScreen(route) ??
      adminScreen(route) ??
      shellDrawnScreen(route) ?? <p>{t("shell.notFound")}</p>,
    [t],
  );
  // The page a film is played from stays under its Play page, hidden (D637).
  return <WithKeptPage route={props.route} screenOf={screenOf} />;
}

/** The screens anyone signed in may see to watch: lists, a title, a series, playing, Libraries. */
function viewerScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "home") {
    return <Home />;
  }
  if (route.screen === "title") {
    return <Title key={route.itemId} id={route.itemId} />;
  }
  if (route.screen === "series-page") {
    return <Series key={route.collectionId} id={route.collectionId} season={route.season} />;
  }
  if (route.screen === "play") {
    // The file plays as the title it was opened from (B0 question 20).
    return (
      <OpenedAsContext key={`${String(route.fileId)}/${String(route.itemId)}`} value={route.itemId}>
        <Play
          fileId={route.fileId}
          start={route.start}
          isPaused={route.isPaused === true}
          shouldPlayHere={route.shouldPlayHere === true}
        />
      </OpenedAsContext>
    );
  }
  if (route.screen === "browse") {
    return (
      <LibraryBrowse
        library={route.library}
        view={route.view}
        folder={route.folder}
        sort={route.sort}
        order={route.order}
        query={route.query ?? ""}
        filters={chipsOf(route)}
      />
    );
  }
  return creditedScreen(route);
}

/** A credited person's page: someone a title credits, and their titles (search-by-more §4.4). */
function creditedScreen(route: Route): JSX.Element | undefined {
  return route.screen === "person" ? (
    <CreditedPerson key={route.personId} id={route.personId} />
  ) : undefined;
}

/** A person's own pages: their account, this device, and Your libraries (the owner, 2026-12-15). */
function ownScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "account") {
    return <Account />;
  }
  if (route.screen === "this-device") {
    return <ThisDevice />;
  }
  return route.screen === "your-libraries" ? <YourLibraries /> : undefined;
}

/**
 * The screens anyone signed in may see beyond the library: their account, Watch Together (the
 * server refuses a session to a role that may not host), the sound timing test, About and Privacy.
 */
function nonLibraryScreen(route: Route): JSX.Element | undefined {
  const own = ownScreen(route);
  if (own !== undefined) {
    return own;
  }
  if (route.screen === "sound-timing") {
    return <SoundTiming />;
  }
  if (route.screen === "calibrate-display") {
    return <CalibrateDisplay />;
  }
  if (route.screen === "watch-together") {
    // Watch Together has no page (D384 §2, D722 §7): its old address goes to the group's film, or home.
    return <TogetherLeft />;
  }
  if (route.screen === "together") {
    // A signed-in guest's page, in the shell: the navigation and Your account stay theirs while they
    // are in a session, and they may go anywhere and come back by the bar (D372 §9, D722 §6). Its live
    // connection, the shell's, says whether this device casts the film to another (D371 §4).
    return <GuestsWayIn />;
  }
  const casting = castingScreen(route);
  if (casting !== undefined) {
    return casting;
  }
  if (route.screen === "ui-gallery") {
    return <UiGallery />;
  }
  if (route.screen === "privacy") {
    return <Privacy />;
  }
  return route.screen === "about" ? <About /> : undefined;
}

/**
 * A page signed in for one cast, as a guest receiver a device code made (D469 §4): no shell and none
 * of the person's screens, only the cast's, its ready page and its film, and while none has come, a
 * line saying it waits for it. Its cast's end signs it out, as a guest receiver's does (D465 §1).
 */
function GuestReceiving(props: { readonly route: Route }): JSX.Element {
  const { t } = useTranslation();
  const { route } = props;
  return (
    <LiveProvider>
      {route.screen === "play" || route.screen === "cast-ready" ? (
        <Screen route={route} />
      ) : (
        <p className="guest-receiving">{t("activate.waitingAsGuest")}</p>
      )}
    </LiveProvider>
  );
}

/**
 * Casting's screens: a receiver's ready page (D364 §5), and an old address of the casting page, which
 * D384 §2 took away, sent to the film's page.
 */
function castingScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "casting") {
    return <CastingLeft />;
  }
  return route.screen === "cast-ready" ? <CastReady /> : undefined;
}

/** The admin's screens, Admin's own first (D722 §9); the server refuses them to anyone else. */
function adminScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "identify") {
    return <Identify />;
  }
  if (route.screen === "settings") {
    return <Settings page={route.page} setting={route.setting} />;
  }
  if (route.screen === "system") {
    return <System />;
  }
  if (route.screen === "network") {
    return <Network />;
  }
  if (route.screen === "update") {
    return <HowToUpdate />;
  }
  if (route.screen === "developer") {
    return <Developer />;
  }
  if (route.screen === "needs-attention") {
    return <NeedsAttention />;
  }
  return usersScreen(route) ?? workScreen(route) ?? librariesScreen(route);
}

/** The admin's screens of the people: the list, and one person's page. */
function usersScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "users") {
    return <Users />;
  }
  return route.screen === "user" ? (
    <UserPage key={route.userId} userId={route.userId} />
  ) : undefined;
}

/**
 * A screen the shell draws itself (app-shell.tsx's FramedScreen): a frame's own address, Admin's,
 * its list on a phone and in a window with room its first page in the address's place (D722 §9),
 * and Manage's, its first page in the address's place in every form (D725 §1); and Switch user or
 * sign out, which shows who is signed in and asks the shell's Sign out (D725 §2).
 */
function shellDrawnScreen(route: Route): JSX.Element | undefined {
  return route.screen === "admin" || route.screen === "manage" || route.screen === "switch-user" ? (
    <ShellDrawn />
  ) : undefined;
}

/** Nothing: what a screen the shell draws itself shows here. */
function ShellDrawn(): null {
  return null;
}

/** The admin's screens of the server's work: the jobs, and the files that failed (D583). */
function workScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "jobs") {
    return <Jobs isFailedOnly={route.isFailedOnly === true} />;
  }
  return route.screen === "failed-files" ? <FailedFiles /> : undefined;
}

/**
 * The admin's library screens (D361): the list, one library's page, creating one, and what the
 * scanner saw of one.
 */
function librariesScreen(route: Route): JSX.Element | undefined {
  if (route.screen === "libraries") {
    return <Libraries />;
  }
  if (route.screen === "library") {
    return <LibraryPage key={route.libraryId} libraryId={route.libraryId} />;
  }
  if (route.screen === "new-library") {
    return <CreateLibraryPage />;
  }
  if (route.screen === "welcome") {
    return <Welcome step={route.step} />;
  }
  return route.screen === "files" ? (
    <Files key={route.libraryId} libraryId={route.libraryId} />
  ) : undefined;
}

/** Whether me is a guest receiver's, signed in for one cast (D465 §1, D469). */
function isGuestReceiver(me: Resource<components["schemas"]["UserBody"]>): boolean {
  return me.state === "loaded" && me.value.isGuestReceiver === true;
}

/** Who the shell says is signed in, once me is read. */
function signedInAsOf(
  me: Resource<components["schemas"]["UserBody"]>,
): { readonly name: string; readonly deviceName: string | undefined } | undefined {
  return me.state === "loaded"
    ? { name: me.value.name, deviceName: me.value.device?.name }
    : undefined;
}

/**
 * The person's order of their libraries (D722 §4), once me is read and where it carries one: every
 * library they reach, the first favoriteCount their favorites.
 */
function libraryOrderOf(me: Resource<components["schemas"]["UserBody"]>): LibraryOrder | undefined {
  const order = me.state === "loaded" ? me.value.preferences?.libraryOrder : undefined;
  return order === undefined
    ? undefined
    : { libraryIds: order.libraryIds ?? [], favoriteCount: order.favoriteCount };
}

/**
 * For an admin who does not administer here (away from home, D297 §6): the server's home address,
 * or "" when it has none ready; undefined for anyone else, or before /me is read.
 */
function administersFromHomeAt(
  me: Resource<components["schemas"]["UserBody"]>,
): string | undefined {
  if (me.state !== "loaded" || me.value.role !== "admin" || me.value.isAdmin) {
    return undefined;
  }
  return me.value.homeAddresses?.[0] ?? "";
}
