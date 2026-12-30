// SPDX-License-Identifier: MPL-2.0

// The client's start (client-main.tsx draws its elements): the page, the window, the service worker
// and the server it reaches as it starts.

import { createApi, type Api } from "@orpheum/sdk/client";
import { canFollowAGroup } from "@orpheum/sdk/follow-support";
import { keepPageAudio } from "@orpheum/sdk/page-audio";
import { reportFailure } from "@orpheum/sdk/problem";
import { browserFetch } from "@orpheum/sdk/ready";
import { SwitchableFetch } from "@orpheum/sdk/switchable-fetch";
import { browserTogetherSocket } from "@orpheum/sdk/together";
import { answerUnknownKeysBy } from "@orpheum/sdk/together-unknown-key";
import { reportUncaught } from "@orpheum/sdk/uncaught";
import { browserPlayableFormats } from "@orpheum/sdk-web";
import { browserVoiceDevices, reportPathNotes, sayMediaGoesOverHttp } from "@orpheum/sdk-web";
import type { JSX } from "react";
import { createRoot, type Root } from "react-dom/client";

import { endingFreshnessAtWrites } from "./answer-freshness.ts";
import { ownScriptOf, pageUpdateWatch } from "./app-update.ts";
import { signOutHere } from "./sign-out.ts";
import { askWhoIsSignedIn } from "./signed-in-me.ts";
import {
  ownOriginPathBack,
  reachesUnderLoader,
  signMediaUnder,
  takeMediaCarriers,
  type Reaches,
} from "./client-reaches.ts";
import { removeLeftOverKeys } from "./client-keys.ts";
import {
  askCoreCompat,
  ownOriginSpeaks,
  refusalHappened,
  refusalOf,
  startedUnlessRefused,
} from "./compat-asked.ts";
import { pageClientName } from "./page-build.ts";
import {
  browserStorage,
  storageIfAllowed,
  tabStorage,
  type StringStorage,
} from "./browser-storage.ts";
import { sendFailuresToCore } from "./failure-reports.ts";
import { firstReadHanded } from "./first-read.ts";
import { askGuestCastGrantOf } from "./google-cast.ts";
import { followPressesForRefusals } from "./start-refused.ts";
import { followPressesOfPlay } from "./video-pressed-for-play.ts";
import { LinkDebug } from "./link-debug.ts";
import { applyMagnificationHere } from "./magnification.ts";
import { applyDisplayCalibrationHere } from "./display-calibration.ts";
import { loaderFoundOn, sessionUnderLoader, type OrpheumLoader } from "./loader-interface.ts";
import { createNavigation, type Navigation } from "./navigation.ts";
import { createHiddenNeed, type HiddenNeed } from "./hidden-need.ts";
import { isFilmPlayingOn, reportPageFreezes } from "./page-freezes.ts";
import { notePolicyViolations } from "./policy-violations.ts";
import {
  answerUnknownKey,
  forgetRefusedCompat,
  newerClientOver,
  reloadsForRefusedCompat,
  reportReloadNote,
  watchForNewerClient,
} from "./newer-client.ts";
import { createPathMoves, type Services } from "./services.ts";
import { createSession, type Session } from "./session.ts";
import {
  checkSessionWhileShown,
  createLiveOpenMark,
  signingOutWithNoneHeld,
  watchForSignOut,
} from "./signed-out-watch.ts";
import { playbackPlayingHere } from "./playing-here.ts";
import { mediaCredentialsOf } from "./together-playback.ts";
import { wantsWebrtc } from "./transport-wanted.ts";
import {
  loaderStartRefusal,
  sayClientNotStarted,
  startOrSay,
  startRefusedText,
  type StartRefusal,
} from "./client-not-started.ts";

/** What the client's page draws, handed in by its entry (client-main.tsx). */
export interface ClientViews {
  /** The app over services, inside the one boundary around the whole client, signOut its way out. */
  readonly app: (services: Services, signOut: () => void) => JSX.Element;
  /** That the client was refused before it ran: refusal's words, and text saying what happened. */
  readonly startRefused: (refusal: StartRefusal, text: string) => JSX.Element;
}

/** What the page makes once as it starts, which the app is mounted with. */
interface PageParts {
  readonly navigation: Navigation;
  readonly root: Root;
  /**
   * Whether the page needs its WebRTC connection while hidden as when shown, a film playing or a
   * cast's remote shown; its tries are paced otherwise (D482).
   */
  readonly hiddenNeed: HiddenNeed;
  /**
   * The tab's debug link (D380): its cap kept in the tab's session storage, a drop timed on the
   * page's clock and ended with the browser's `online`.
   */
  readonly linkDebug: LinkDebug;
  /** What the page draws. */
  readonly views: ClientViews;
  /** This browser's storage, the one every part of the client keeps in (Services.storage). */
  readonly storage: StringStorage;
}

/** Makes the page's parts on mountedOn, and starts what watches the page itself. */
function pagePartsOn(
  mountedOn: HTMLElement,
  views: ClientViews,
  storage: StringStorage,
): PageParts {
  // A film plays as a video app's, the silent switch not muting it, and the session is healed as the
  // page comes back from the background (page-audio.ts).
  keepPageAudio(document);
  const navigation = createNavigation(window);
  // A failure past every boundary, the client's own included, is said in the page rather than
  // leaving it empty (client-failed.tsx).
  const root = createRoot(mountedOn, {
    onUncaughtError: (problem) => {
      sayClientNotStarted(mountedOn, { problem, failedWhile: "drawing" });
    },
  });
  // What the page's report-only policy would refuse goes to the core's log, found on the devices
  // before the policy is enforced (policy-violations.ts).
  notePolicyViolations(document);
  // The page's freezes of a second or more go to the core's log, on every screen, saying which.
  reportPageFreezes({
    screen: () => navigation.route().screen,
    isFilmPlaying: () => isFilmPlayingOn(document),
    playbackId: playbackPlayingHere,
  });
  const linkDebug = new LinkDebug(
    tabStorage(),
    {
      nowMs: () => performance.now(),
      setTimeout: (run, ms) => setTimeout(run, ms),
      clearTimeout: (timer) => {
        clearTimeout(timer);
      },
    },
    window,
  );
  return { navigation, root, hiddenNeed: createHiddenNeed(document), linkDebug, views, storage };
}

/**
 * Watches for a newer client over api: a screen's code gone with an update reloads the page into
 * it, once; a hello refused for its version asks D586's message for the words that say why
 * (D675 §10).
 */
function watchForNewerClientOf(api: Api, reaches: Reaches): void {
  watchForNewerClient(
    newerClientOver(api, reaches.ownScript, {
      askCompat: async () =>
        await askCoreCompat(reaches.fetch, {
          role: "web-client",
          name: pageClientName,
          speaks: ownOriginSpeaks,
          page: document,
        }),
    }),
  );
}

/**
 * Mounts the app over session on parts' root, its requests sent as reaches says, shaped by the
 * page's linkDebug; whatever fails as it draws is said by ClientBoundary.
 */
function mountApp(parts: PageParts, sessionGiven: Session, given: Reaches): Api {
  const { navigation, linkDebug, hiddenNeed } = parts;
  // A sign-out waits for what is held over the page to go, so its leaving is never cancelled.
  const session = signingOutWithNoneHeld(sessionGiven, navigation);
  const reaches = linkDebug.shape(given);
  const api = endingFreshnessAtWrites(createApi({ getToken: session.token, fetch: reaches.fetch }));
  api.use(watchForSignOut(session, navigation));
  // A device removed elsewhere goes to sign in as soon as its page is looked at, not at its next click;
  // while the live connection is open, it says so itself, and the minute's check rests.
  const liveOpen = createLiveOpenMark();
  checkSessionWhileShown(
    async () => await askWhoIsSignedIn(api),
    { token: session.token, isLiveOpen: liveOpen.isOpen },
    document,
  );
  api.use(pageUpdateWatch.middleware(reaches.ownScript));
  sendFailuresToCore(api, { session }, () => window.location.pathname);
  // What the page does not catch is reported too, as its caught failures are (D590 §2).
  reportUncaught(window);
  // A film the browser will not start says how long ago the page's last press was (start-refused.ts,
  // VQ272).
  followPressesForRefusals();
  // An iPhone's Play page plays in a video readied by the press that opened it (VQ297).
  followPressesOfPlay(document);
  watchForNewerClientOf(api, reaches);
  // A key the core refused in a Watch Together message (D670) or a live one (D673): a bug, reported.
  answerUnknownKeysBy((key, channel) => {
    answerUnknownKey(key, channel);
  });
  reportReloadNote();
  if ("serviceWorker" in navigator) {
    // Where the worker sent the page's media, and why, goes to the core's log with its failures.
    reportPathNotes(navigator.serviceWorker, (note) => {
      reportFailure(`the service worker: ${note}`);
    });
  }
  const services = {
    api,
    session,
    navigation,
    playableFormats: browserPlayableFormats,
    openTogetherSocket: reaches.openTogetherSocket,
    canFollowAGroup,
    voiceDevices: browserVoiceDevices,
    fetchMedia: browserFetch,
    storage: parts.storage,
    realm: reaches.realm,
    // Under a discovery's loader, what the lab's cast page hands its receiver to reach the core from
    // away; only a Chromecast away from home shows it whole (VQ256).
    throughDiscovery: reaches.throughDiscovery,
    // The loader's Cast receiver application, for the Cast menu's Chromecast (D465 §5), and the grant
    // for one cast it hands the device it launches on (D465 §2).
    castReceiverAppId: reaches.castReceiverAppId,
    askGuestCastGrant: askGuestCastGrantOf(api),
    willLeaveWhenSignedOut: reaches.willLeaveWhenSignedOut,
    pathMoves: reaches.pathMoves,
    switchHousehold: reaches.switchHousehold,
    codeAddress: reaches.codeAddress,
    onLocalNetworkAsking: reaches.onLocalNetworkAsking,
    onPathBack: reaches.onPathBack,
    // The first read the core's start answered, which the client starts from (D723 §2).
    firstRead: firstReadHanded(reaches.firstRead, session.token),
    deadEndSite: reaches.deadEndSite,
    linkDebug,
    liveOpen,
    hiddenNeed,
  };
  drawApp(parts.root, services, parts.views);
  return api;
}

/** Draws the app over services on root, inside the one boundary around the whole client. */
function drawApp(root: Root, services: Services, views: ClientViews): void {
  const { api, session } = services;
  root.render(
    views.app(services, () => {
      signOutHere(api, session);
    }),
  );
}

/** Runs the app on the core's own origin: its own session, and the browser's own fetch. */
function mountOnOwnOrigin(parts: PageParts): void {
  if ("serviceWorker" in navigator) {
    sayMediaGoesOverHttp(navigator.serviceWorker);
  }
  const routed = new SwitchableFetch();
  let openTogetherSocket = browserTogetherSocket(window.location.origin);
  const session = createSession(storageIfAllowed(() => window.localStorage));
  const pathMoves = createPathMoves();
  const pathBack = ownOriginPathBack();
  const api = mountApp(parts, session, {
    fetch: routed.fetch,
    openTogetherSocket: (listeners) => openTogetherSocket(listeners),
    pathMoves,
    ownScript: ownScriptOf(document),
    onPathBack: pathBack.listen,
  });
  if (
    wantsWebrtc(
      window.location.search,
      storageIfAllowed(() => window.sessionStorage),
    )
  ) {
    // The path's code, the WebRTC SDK with it, loads only for a tab that asked for it (D273 §8; the
    // architecture audit of 2026-11-10, Startup 6). It moves once signed in, so a sign-in while it
    // loads is moved as it comes.
    import("./transport-choice.ts").then(
      ({ moveToWebrtcWhenSignedIn }) => {
        moveToWebrtcWhenSignedIn(
          {
            session,
            api,
            routed,
            switchTogetherSocket: (open) => {
              openTogetherSocket = open;
            },
            pathMoves,
            pathBack,
            isNeededHidden: parts.hiddenNeed.isNeeded,
          },
          reportFailure,
        );
      },
      (problem: unknown) => {
        reportFailure(problem);
      },
    );
  }
}

/**
 * Runs the app under a discovery's loader, which reached the core and keeps the session at this
 * client origin (D308): every request, the session socket and the media go the loader's way.
 */
function mountUnderLoader(parts: PageParts, loader: OrpheumLoader): void {
  const session = sessionUnderLoader(loader);
  signMediaUnder(loader, mediaCredentialsOf(session));
  // The loader's WebRTC transport paces its tries while the page is hidden unless it needs them (D482).
  loader.setNeededHidden?.(parts.hiddenNeed.isNeeded);
  takeMediaCarriers(loader);
  mountApp(parts, session, reachesUnderLoader(loader, document));
}

/** Starts the client in mountedOn: on the core's own origin, or under the loader that runs it. */
function start(mountedOn: HTMLElement, views: ClientViews): void {
  // What an older release kept, and no part of this one reads, goes (the owner, 2026-10-17).
  removeLeftOverKeys([
    storageIfAllowed(() => window.localStorage),
    storageIfAllowed(() => window.sessionStorage),
  ]);
  // The page is drawn at this device's magnification from its first drawing (magnification.ts, the owner, 2026-12-12).
  applyMagnificationHere();
  // And at this device's display calibration (display-calibration.ts, the owner, 2026-12-23).
  applyDisplayCalibrationHere();
  // The one storage the client keeps in, which its services hand every part (Services.storage).
  const storage = browserStorage();
  const found = loaderFoundOn(window);
  if (found.kind === "none") {
    startOnOwnOrigin(mountedOn, views, storage);
    return;
  }
  const refused = loaderStartRefusal(found);
  if (refused !== undefined) {
    drawStartRefused(createRoot(mountedOn), views, refused);
  } else if (found.kind === "loader") {
    mountUnderLoader(pagePartsOn(mountedOn, views, storage), found.loader);
  }
}

/**
 * Starts the client on the core's own origin once the core has answered whether they work together
 * (D586 §6), before its first API call: an answer naming a side too old is said on the could-not-start
 * page; a core too old to answer, no answer in time (compatWaitMs) or a network that answers
 * nothing, as for a page its service worker started offline, starts it as before.
 */
function startOnOwnOrigin(
  mountedOn: HTMLElement,
  views: ClientViews,
  storage: StringStorage,
): void {
  const parts = pagePartsOn(mountedOn, views, storage);
  void startedUnlessRefused(
    askCoreCompat(undefined, {
      role: "web-client",
      name: pageClientName,
      speaks: ownOriginSpeaks,
      page: document,
    }),
    {
      start: () => {
        forgetRefusedCompat();
        mountOnOwnOrigin(parts);
      },
      refused: (answer) => {
        // A page too old for its core reloads into the core's own client, once (D675 §9).
        if (reloadsForRefusedCompat(answer, ownScriptOf(document))) {
          return;
        }
        drawStartRefused(parts.root, views, {
          refusal: refusalOf("web-client", answer),
          happened: refusalHappened("web-client", answer),
        });
      },
      failed: (problem) => {
        sayClientNotStarted(mountedOn, { problem, failedWhile: "starting" });
      },
    },
  );
}

/** Draws on root that the client was refused before it ran, refusal's words and its way to recover. */
function drawStartRefused(
  root: Root,
  views: ClientViews,
  refused: { readonly refusal: StartRefusal; readonly happened: string },
): void {
  root.render(views.startRefused(refused.refusal, startRefusedText(refused.happened)));
}

/**
 * Starts the client in index.html's #root, drawing views: the start of the client's entry
 * (client-main.tsx).
 */
export function startTheClient(views: ClientViews): void {
  const rootElement = document.getElementById("root");
  if (rootElement === null) {
    throw new Error("index.html has no #root element; the app cannot mount");
  }
  // A failure as the page starts, outside React, is said in the page, never left empty
  // (client-failed.tsx).
  startOrSay(rootElement, () => {
    start(rootElement, views);
  });
}
