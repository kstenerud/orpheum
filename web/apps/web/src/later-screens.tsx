// SPDX-License-Identifier: MPL-2.0

import type { CastReady as CastReadyComponent } from "./cast-ready.tsx";
import type { Play as PlayComponent } from "./play.tsx";
import type { Series as SeriesComponent } from "./series.tsx";
import type { Settings as SettingsComponent } from "./settings.tsx";
import type { Title as TitleComponent } from "./title.tsx";
import type { GuestsWayIn as GuestsWayInComponent } from "./play-join.tsx";
import type { SeatElsewhere as SeatElsewhereComponent } from "./together-seat.tsx";
import type { UiGallery as UiGalleryComponent } from "./ui-gallery.tsx";
import type { Identify as IdentifyComponent } from "./identify.tsx";
import type { FailedFiles as FailedFilesComponent } from "./failed-files.tsx";
import type { Jobs as JobsComponent } from "./jobs.tsx";
import type { System as SystemComponent } from "./system.tsx";
import type { Network as NetworkComponent } from "./network.tsx";
import type { HowToUpdate as HowToUpdateComponent } from "./update-page.tsx";
import type { Overview as OverviewComponent } from "./overview.tsx";
import type { Diagnostics as DiagnosticsComponent } from "./diagnostics.tsx";
import type { Users as UsersComponent } from "./users.tsx";
import type { UserPage as UserPageComponent } from "./user.tsx";
import type { Libraries as LibrariesComponent } from "./libraries.tsx";
import type { LibraryPage as LibraryPageComponent } from "./library-manage.tsx";
import type { CreateLibraryPage as CreateLibraryPageComponent } from "./create-library.tsx";
import type { Welcome as WelcomeComponent } from "./welcome.tsx";
import type { Files as FilesComponent } from "./files.tsx";
import type { About as AboutComponent } from "./about.tsx";
import type {
  Privacy as PrivacyComponent,
  PrivacyPage as PrivacyPageComponent,
} from "./privacy.tsx";
import type { Account as AccountComponent } from "./account.tsx";
import type { Devices as DevicesComponent } from "./devices.tsx";
import type { CreditedPerson as CreditedPersonComponent } from "./credits.tsx";
import type { LibraryBrowse as LibraryBrowseComponent } from "./library-browse.tsx";
import type {
  CastingLeft as CastingLeftComponent,
  TogetherLeft as TogetherLeftComponent,
} from "./old-addresses.tsx";
import type { Register as RegisterComponent } from "./register.tsx";
import type { SignIn as SignInComponent } from "./sign-in.tsx";
import type { SoundTiming as SoundTimingComponent } from "./sound-timing.tsx";
import type { CalibrateDisplay as CalibrateDisplayComponent } from "./calibrate-display.tsx";
import type { LocalCheckTrial as LocalCheckTrialComponent } from "./local-check-trial.tsx";
import type { ThisDevice as ThisDeviceComponent } from "./this-device.tsx";
import type { YourLibraries as YourLibrariesComponent } from "./your-libraries.tsx";

import { lazyScreen, preloadableScreen, type LazyScreenOf, type ScreenOf } from "./screen-load.tsx";
import { useLoadsWhenIdle, usePreloadsWhile, type AheadStep } from "./later-screens-ahead.ts";
import { resetOnEachTestMount } from "./screen-code-load.ts";

/** Each screen's own loader, named so resetLazyScreensForTests can give it a fresh lazy() too. */
const loadTitle = async (): Promise<{ default: typeof TitleComponent }> => ({
  default: (await import("./title.tsx")).Title,
});
const loadSeries = async (): Promise<{ default: typeof SeriesComponent }> => ({
  default: (await import("./series.tsx")).Series,
});
const loadPlay = async (): Promise<{ default: typeof PlayComponent }> => ({
  default: (await import("./play.tsx")).Play,
});
const loadGuestsWayIn = async (): Promise<{ default: typeof GuestsWayInComponent }> => ({
  default: (await import("./play-join.tsx")).GuestsWayIn,
});
const loadSeatElsewhere = async (): Promise<{ default: typeof SeatElsewhereComponent }> => ({
  default: (await import("./together-seat.tsx")).SeatElsewhere,
});
const loadCastReady = async (): Promise<{ default: typeof CastReadyComponent }> => ({
  default: (await import("./cast-ready.tsx")).CastReady,
});
const loadSettings = async (): Promise<{ default: typeof SettingsComponent }> => ({
  default: (await import("./settings.tsx")).Settings,
});
const loadUiGallery = async (): Promise<{ default: typeof UiGalleryComponent }> => ({
  default: (await import("./ui-gallery.tsx")).UiGallery,
});
const loadIdentify = async (): Promise<{ default: typeof IdentifyComponent }> => ({
  default: (await import("./identify.tsx")).Identify,
});
const loadJobs = async (): Promise<{ default: typeof JobsComponent }> => ({
  default: (await import("./jobs.tsx")).Jobs,
});
const loadFailedFiles = async (): Promise<{ default: typeof FailedFilesComponent }> => ({
  default: (await import("./failed-files.tsx")).FailedFiles,
});
const loadSystem = async (): Promise<{ default: typeof SystemComponent }> => ({
  default: (await import("./system.tsx")).System,
});
const loadNetwork = async (): Promise<{ default: typeof NetworkComponent }> => ({
  default: (await import("./network.tsx")).Network,
});
const loadHowToUpdate = async (): Promise<{ default: typeof HowToUpdateComponent }> => ({
  default: (await import("./update-page.tsx")).HowToUpdate,
});
const loadOverview = async (): Promise<{ default: typeof OverviewComponent }> => ({
  default: (await import("./overview.tsx")).Overview,
});
const loadDiagnostics = async (): Promise<{ default: typeof DiagnosticsComponent }> => ({
  default: (await import("./diagnostics.tsx")).Diagnostics,
});
const loadUsers = async (): Promise<{ default: typeof UsersComponent }> => ({
  default: (await import("./users.tsx")).Users,
});
const loadUserPage = async (): Promise<{ default: typeof UserPageComponent }> => ({
  default: (await import("./user.tsx")).UserPage,
});
const loadLibraries = async (): Promise<{ default: typeof LibrariesComponent }> => ({
  default: (await import("./libraries.tsx")).Libraries,
});
const loadLibraryPage = async (): Promise<{ default: typeof LibraryPageComponent }> => ({
  default: (await import("./library-manage.tsx")).LibraryPage,
});
const loadCreateLibraryPage = async (): Promise<{
  default: typeof CreateLibraryPageComponent;
}> => ({
  default: (await import("./create-library.tsx")).CreateLibraryPage,
});
const loadWelcome = async (): Promise<{ default: typeof WelcomeComponent }> => ({
  default: (await import("./welcome.tsx")).Welcome,
});
const loadFiles = async (): Promise<{ default: typeof FilesComponent }> => ({
  default: (await import("./files.tsx")).Files,
});
const loadAbout = async (): Promise<{ default: typeof AboutComponent }> => ({
  default: (await import("./about.tsx")).About,
});
const loadPrivacy = async (): Promise<{ default: typeof PrivacyComponent }> => ({
  default: (await import("./privacy.tsx")).Privacy,
});
const loadPrivacyPage = async (): Promise<{ default: typeof PrivacyPageComponent }> => ({
  default: (await import("./privacy.tsx")).PrivacyPage,
});
const loadAccount = async (): Promise<{ default: typeof AccountComponent }> => ({
  default: (await import("./account.tsx")).Account,
});
const loadDevices = async (): Promise<{ default: typeof DevicesComponent }> => ({
  default: (await import("./devices.tsx")).Devices,
});
const loadCreditedPerson = async (): Promise<{ default: typeof CreditedPersonComponent }> => ({
  default: (await import("./credits.tsx")).CreditedPerson,
});
const loadLibraryBrowse = async (): Promise<{ default: typeof LibraryBrowseComponent }> => ({
  default: (await import("./library-browse.tsx")).LibraryBrowse,
});
const loadCastingLeft = async (): Promise<{ default: typeof CastingLeftComponent }> => ({
  default: (await import("./old-addresses.tsx")).CastingLeft,
});
const loadTogetherLeft = async (): Promise<{ default: typeof TogetherLeftComponent }> => ({
  default: (await import("./old-addresses.tsx")).TogetherLeft,
});
const loadRegister = async (): Promise<{ default: typeof RegisterComponent }> => ({
  default: (await import("./register.tsx")).Register,
});
const loadSignIn = async (): Promise<{ default: typeof SignInComponent }> => ({
  default: (await import("./sign-in.tsx")).SignIn,
});
const loadThisDevice = async (): Promise<{ default: typeof ThisDeviceComponent }> => ({
  default: (await import("./this-device.tsx")).ThisDevice,
});
const loadYourLibraries = async (): Promise<{ default: typeof YourLibrariesComponent }> => ({
  default: (await import("./your-libraries.tsx")).YourLibraries,
});
const loadSoundTiming = async (): Promise<{ default: typeof SoundTimingComponent }> => ({
  default: (await import("./sound-timing.tsx")).SoundTiming,
});
const loadLocalCheckTrial = async (): Promise<{ default: typeof LocalCheckTrialComponent }> => ({
  default: (await import("./local-check-trial.tsx")).LocalCheckTrial,
});
const loadCalibrateDisplay = async (): Promise<{ default: typeof CalibrateDisplayComponent }> => ({
  default: (await import("./calibrate-display.tsx")).CalibrateDisplay,
});

/**
 * The screens whose code loads only when one is first shown, each with what only it needs: a
 * title's and a series' pages, which make a film ready to play, the player and hls.js with it,
 * a cast's ready page, the server's settings and the admin's other screens (D361's libraries, users,
 * jobs, matching, Overview, Diagnostics, This machine, Remote access and How to update, which only an admin opens),
 * and the UI gallery, the gallery's words with it (gallery-words.ts). They were
 * all in the one script every page loaded before it drew, most of it hls.js, which a TV parses
 * slowly (the audit of 2026-10-25, W1); app.tsx shows each in a LaterScreen: Loading… meanwhile,
 * and a page that says so, with Reload, when its code does not load (screen-load.tsx). A screen
 * here is one the app reaches as a route, never one a home page draws; the dialogs that start a cast and a
 * session load so too, as a press opens them (start-dialog-code.tsx). So do About, Your account, This device, a credited
 * person's page, a library's own browsing, the old addresses that send a person on, Register and Sign
 * in (the web client's architecture audit of 2026-11-10, Startup 3): a signed-in start draws none of
 * them, and a signed-out one asks for Sign in's code as soon as it knows (usePreloadsSignIn).
 *
 * Each is `let`, not `const`: resetLazyScreensForTests (below) reassigns it to a fresh, unresolved
 * React.lazy wrapper (lazyScreen). Runtime code never calls that; production makes each only once, here, at
 * module load, same as a const would.
 */
let title = preloadableScreen("title", loadTitle);
export let Title: ScreenOf<typeof TitleComponent> = title.component;
let series = preloadableScreen("series", loadSeries);
export let Series: ScreenOf<typeof SeriesComponent> = series.component;
let play = preloadableScreen("play", loadPlay);
export let Play: ScreenOf<typeof PlayComponent> = play.component;
export let GuestsWayIn: LazyScreenOf<typeof GuestsWayInComponent> = lazyScreen(
  "guests-way-in",
  loadGuestsWayIn,
);
export let SeatElsewhere: LazyScreenOf<typeof SeatElsewhereComponent> = lazyScreen(
  "seat-elsewhere",
  loadSeatElsewhere,
);
export let CastReady: LazyScreenOf<typeof CastReadyComponent> = lazyScreen(
  "cast-ready",
  loadCastReady,
);
export let Settings: LazyScreenOf<typeof SettingsComponent> = lazyScreen("settings", loadSettings);
export let UiGallery: LazyScreenOf<typeof UiGalleryComponent> = lazyScreen(
  "ui-gallery",
  loadUiGallery,
);
export let Identify: LazyScreenOf<typeof IdentifyComponent> = lazyScreen("identify", loadIdentify);
export let Jobs: LazyScreenOf<typeof JobsComponent> = lazyScreen("jobs", loadJobs);
export let FailedFiles: LazyScreenOf<typeof FailedFilesComponent> = lazyScreen(
  "failed-files",
  loadFailedFiles,
);
export let System: LazyScreenOf<typeof SystemComponent> = lazyScreen("system", loadSystem);
export let Network: LazyScreenOf<typeof NetworkComponent> = lazyScreen("network", loadNetwork);
export let HowToUpdate: LazyScreenOf<typeof HowToUpdateComponent> = lazyScreen(
  "update",
  loadHowToUpdate,
);
export let Overview: LazyScreenOf<typeof OverviewComponent> = lazyScreen("overview", loadOverview);
export let Diagnostics: LazyScreenOf<typeof DiagnosticsComponent> = lazyScreen(
  "diagnostics",
  loadDiagnostics,
);
export let Users: LazyScreenOf<typeof UsersComponent> = lazyScreen("users", loadUsers);
export let UserPage: LazyScreenOf<typeof UserPageComponent> = lazyScreen("user", loadUserPage);
export let Libraries: LazyScreenOf<typeof LibrariesComponent> = lazyScreen(
  "libraries",
  loadLibraries,
);
export let LibraryPage: LazyScreenOf<typeof LibraryPageComponent> = lazyScreen(
  "library",
  loadLibraryPage,
);
export let CreateLibraryPage: LazyScreenOf<typeof CreateLibraryPageComponent> = lazyScreen(
  "new-library",
  loadCreateLibraryPage,
);
export let Welcome: LazyScreenOf<typeof WelcomeComponent> = lazyScreen("welcome", loadWelcome);
export let Files: LazyScreenOf<typeof FilesComponent> = lazyScreen("files", loadFiles);
export let About: LazyScreenOf<typeof AboutComponent> = lazyScreen("about", loadAbout);
/** Privacy in the shell, signed in; PrivacyPage is the same page signed out, with no shell. */
export let Privacy: LazyScreenOf<typeof PrivacyComponent> = lazyScreen("privacy", loadPrivacy);
export let PrivacyPage: LazyScreenOf<typeof PrivacyPageComponent> = lazyScreen(
  "privacy-page",
  loadPrivacyPage,
);
export let Account: LazyScreenOf<typeof AccountComponent> = lazyScreen("account", loadAccount);
export let Devices: LazyScreenOf<typeof DevicesComponent> = lazyScreen("devices", loadDevices);
export let CreditedPerson: LazyScreenOf<typeof CreditedPersonComponent> = lazyScreen(
  "person",
  loadCreditedPerson,
);
export let LibraryBrowse: LazyScreenOf<typeof LibraryBrowseComponent> = lazyScreen(
  "browse",
  loadLibraryBrowse,
);
export let CastingLeft: LazyScreenOf<typeof CastingLeftComponent> = lazyScreen(
  "casting",
  loadCastingLeft,
);
export let TogetherLeft: LazyScreenOf<typeof TogetherLeftComponent> = lazyScreen(
  "watch-together",
  loadTogetherLeft,
);
export let Register: LazyScreenOf<typeof RegisterComponent> = lazyScreen("register", loadRegister);
let signIn = preloadableScreen("sign-in", loadSignIn);
export let SignIn: ScreenOf<typeof SignInComponent> = signIn.component;
export let ThisDevice: LazyScreenOf<typeof ThisDeviceComponent> = lazyScreen(
  "this-device",
  loadThisDevice,
);
export let YourLibraries: LazyScreenOf<typeof YourLibrariesComponent> = lazyScreen(
  "your-libraries",
  loadYourLibraries,
);
export let SoundTiming: LazyScreenOf<typeof SoundTimingComponent> = lazyScreen(
  "sound-timing",
  loadSoundTiming,
);
export let CalibrateDisplay: LazyScreenOf<typeof CalibrateDisplayComponent> = lazyScreen(
  "calibrate-display",
  loadCalibrateDisplay,
);
export let LocalCheckTrial: LazyScreenOf<typeof LocalCheckTrialComponent> = lazyScreen(
  "local-check-trial",
  loadLocalCheckTrial,
);

/**
 * How long a page shows before the code of the pages it leads to is asked for, in ms: past the page's
 * own code and first requests, which it never delays, and well before a person reaches the next. A
 * justified constant, as the start dialogs' (start-dialog-code.tsx).
 */
const loadAheadAfterMs = 1000;

/**
 * How long a list of films and series shows before the Play page's code is asked for too, in ms: past
 * its posters, which a Fire TV fetches over the same link (warm-play.ts's wait, for the same reason).
 */
export const playAheadOfAListAfterMs = 5000;

/** The screens whose code loads ahead on a page, by what the page leads to. */
export type LoadedAhead = "play" | "film-and-series";

/** What loads ahead on a page, in steps: a list's Play code after its pages' code and its posters. */
export function aheadSteps(ahead: LoadedAhead | undefined): readonly AheadStep[] {
  switch (ahead) {
    case undefined:
      return [];
    case "play":
      return [{ screens: [play], afterMs: loadAheadAfterMs }];
    case "film-and-series":
      return [
        { screens: [title, series], afterMs: loadAheadAfterMs },
        { screens: [play], afterMs: playAheadOfAListAfterMs },
      ];
  }
}

/**
 * Loads ahead the code of the pages this one leads to (Play from a film's or a series' page; a film's
 * and a series' page from a list of them, and Play too, which a list's Play links lead to, after
 * playAheadOfAListAfterMs), once it has shown for loadAheadAfterMs and the browser is
 * idle, so the next page draws at once and asks for its answer, never waiting on its code first: a
 * lazy screen suspends once even when its module is in (the web client's architecture audit of
 * 2026-11-10, Playback 3; the client-server audit of 2026-11-13, finding 11), and React shows a page
 * that suspended no sooner than 300 ms after its placeholder: every Play pressed on Home asked for
 * its playback 290 ms after its page drew (staging, 2026-12-06; the owner chose loading ahead). A
 * page left before then loads nothing; undefined loads nothing ahead.
 */
export function useLoadsAhead(ahead: LoadedAhead | undefined): void {
  useLoadsWhenIdle(ahead, aheadSteps);
}

/** Whether a film's and a series' pages' code has loaded, ahead or as they were shown. */
export function isFilmAndSeriesLoaded(): boolean {
  return title.isLoaded() && series.isLoaded();
}

/** Whether the Play page's code has loaded, ahead or as it was shown. */
export function isPlayLoaded(): boolean {
  return play.isLoaded();
}

/**
 * Loads Sign in's code while isSignedOut, so a signed-out page that shows something else first (Register,
 * a guest's Watch Together page) draws Sign in at once when the person goes there.
 */
export function usePreloadsSignIn(isSignedOut: boolean): void {
  usePreloadsWhile(isSignedOut, preloadSignIn);
}

/** Asks for Sign in's code, the one loaded now (resetLazyScreensForTests). */
function preloadSignIn(): void {
  void signIn.preload();
}

/** Whether Sign in's code has loaded, ahead or as it was shown. */
export function isSignInLoaded(): boolean {
  return signIn.isLoaded();
}

/**
 * Test-only: gives every screen here a fresh, unresolved React.lazy wrapper, so a mount through
 * test-dom's mount() meets each cold, its code loading and its Suspense fallback showing, regardless
 * of what an earlier test in the same file already resolved. Without this, a test could pass only
 * because an earlier one in its file had already warmed the same singleton (the shared module state
 * found for cast-start-sign.tsx's own lazy import, test-architecture-2026-10-26.md; here the same risk
 * for every screen in this file, none of which has hit it yet). Never called by runtime code.
 */
export function resetLazyScreensForTests(): void {
  title = preloadableScreen("title", loadTitle);
  Title = title.component;
  series = preloadableScreen("series", loadSeries);
  Series = series.component;
  play = preloadableScreen("play", loadPlay);
  Play = play.component;
  GuestsWayIn = lazyScreen("guests-way-in", loadGuestsWayIn);
  SeatElsewhere = lazyScreen("seat-elsewhere", loadSeatElsewhere);
  CastReady = lazyScreen("cast-ready", loadCastReady);
  Settings = lazyScreen("settings", loadSettings);
  UiGallery = lazyScreen("ui-gallery", loadUiGallery);
  Identify = lazyScreen("identify", loadIdentify);
  Jobs = lazyScreen("jobs", loadJobs);
  FailedFiles = lazyScreen("failed-files", loadFailedFiles);
  System = lazyScreen("system", loadSystem);
  Network = lazyScreen("network", loadNetwork);
  HowToUpdate = lazyScreen("update", loadHowToUpdate);
  Overview = lazyScreen("overview", loadOverview);
  Diagnostics = lazyScreen("diagnostics", loadDiagnostics);
  Users = lazyScreen("users", loadUsers);
  UserPage = lazyScreen("user", loadUserPage);
  Libraries = lazyScreen("libraries", loadLibraries);
  LibraryPage = lazyScreen("library", loadLibraryPage);
  CreateLibraryPage = lazyScreen("new-library", loadCreateLibraryPage);
  Welcome = lazyScreen("welcome", loadWelcome);
  Files = lazyScreen("files", loadFiles);
  About = lazyScreen("about", loadAbout);
  Privacy = lazyScreen("privacy", loadPrivacy);
  PrivacyPage = lazyScreen("privacy-page", loadPrivacyPage);
  Account = lazyScreen("account", loadAccount);
  Devices = lazyScreen("devices", loadDevices);
  CreditedPerson = lazyScreen("person", loadCreditedPerson);
  LibraryBrowse = lazyScreen("browse", loadLibraryBrowse);
  CastingLeft = lazyScreen("casting", loadCastingLeft);
  TogetherLeft = lazyScreen("watch-together", loadTogetherLeft);
  Register = lazyScreen("register", loadRegister);
  signIn = preloadableScreen("sign-in", loadSignIn);
  SignIn = signIn.component;
  ThisDevice = lazyScreen("this-device", loadThisDevice);
  SoundTiming = lazyScreen("sound-timing", loadSoundTiming);
  CalibrateDisplay = lazyScreen("calibrate-display", loadCalibrateDisplay);
  LocalCheckTrial = lazyScreen("local-check-trial", loadLocalCheckTrial);
  YourLibraries = lazyScreen("your-libraries", loadYourLibraries);
}
resetOnEachTestMount(resetLazyScreensForTests);
