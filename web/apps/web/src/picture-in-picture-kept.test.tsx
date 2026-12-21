// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useLayoutEffect, useRef, useState, type JSX, type RefObject } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { useKeptVideoPlaced } from "./film-stage-video.ts";
import { WithKeptPage } from "./kept-page.tsx";
import { LiveProvider } from "./live.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { letPictureInPictureGo, useVideoMadeForIt } from "./picture-in-picture-kept.ts";
import { BackArrow } from "./player-back.tsx";
import type { Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";
import {
  click,
  fire,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { titleCrumb } from "./upward.ts";
import { forgetEveryAnswer } from "./use-resource.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  letPictureInPictureGo();
  Reflect.deleteProperty(document, "pictureInPictureEnabled");
  Reflect.deleteProperty(document, "pictureInPictureElement");
  Reflect.deleteProperty(document, "exitPictureInPicture");
  windowsClosed = 0;
  Reflect.deleteProperty(window, "documentPictureInPicture");
  filmWindows.length = 0;
  isKeptVideo = false;
  Reflect.deleteProperty(HTMLVideoElement.prototype, "requestPictureInPicture");
  window.sessionStorage.clear();
  window.localStorage.clear();
  forgetEveryAnswer();
  vi.restoreAllMocks();
});

/** The Play pages made, each one a page loading its film once. */
let playersMade = 0;

/** A Play page as far as this needs: its video, playing, and its player's ←, and the ends it moves to. */
function Player(): JSX.Element {
  const [made] = useState(() => (playersMade += 1));
  const ref = useRef<HTMLVideoElement>(null);
  const { navigation } = useServices();
  return (
    <div className="play" data-made={made}>
      {isKeptVideo ? (
        <KeptVideoOf videoRef={ref} />
      ) : (
        <video ref={ref}>
          <track kind="captions" />
        </video>
      )}
      <BackArrow parent={titleCrumb(42, "Episode 42")} videoOf={() => ref.current} />
      <button
        type="button"
        className="ended"
        onClick={() => {
          navigation.up({ screen: "title", itemId: 42 }, (route) => route.screen === "title");
        }}
      >
        ended
      </button>
    </div>
  );
}

/** Whether the Play page plays in a kept video, placed by the page (film-stage-video.ts). */
let isKeptVideo = false;

/** A kept video placed in its slot, a caption beside it, as the Play page's kept video is. */
function KeptVideoOf(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}): JSX.Element {
  const slotRef = useRef<HTMLDivElement>(null);
  const route = useServices().navigation.route();
  const madeForIt = useVideoMadeForIt(route.screen === "play" ? route.fileId : 0);
  const [video] = useState(() => madeForIt ?? document.createElement("video"));
  useKeptVideoPlaced(slotRef, {
    video,
    videoRef: props.videoRef,
    hasControls: false,
    isAutoPlay: false,
  });
  useLayoutEffect(() => {
    const caption = document.createElement("div");
    caption.className = "film-player__caption";
    video.after(caption);
    return () => {
      caption.remove();
    };
  }, [video]);
  return <div ref={slotRef} className="film-player__kept" />;
}

/** The film's windows the browser opened, each a window of its own document. */
const filmWindows: FakeFilmWindow[] = [];

/** A window of Document picture-in-picture: its document, its pagehide, its close. */
interface FakeFilmWindow extends Window {
  readonly closes: number;
}

/** A browser with Document picture-in-picture, as Chrome on a desktop, and the video's own too. */
function browserWithDocumentPictureInPicture(): void {
  browserWithPictureInPicture();
  Object.defineProperty(window, "documentPictureInPicture", {
    configurable: true,
    value: {
      requestWindow: async () => {
        const target = new EventTarget();
        let closes = 0;
        const shown = Object.assign(target, {
          document: document.implementation.createHTMLDocument(""),
          close: () => {
            closes += 1;
          },
        });
        Object.defineProperty(shown, "closes", { get: () => closes });
        const made = shown as unknown as FakeFilmWindow;
        filmWindows.push(made);
        return await Promise.resolve(made);
      },
    },
  });
}

/** The film's window gone, the opener brought forward just before it went where toTheTab. */
async function filmWindowGone(how: "toTheTab" | "closed"): Promise<void> {
  await act(async () => {
    if (how === "toTheTab") {
      window.dispatchEvent(new Event("focus"));
    }
    filmWindows[0]?.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
  });
}

/** The page of route, the Play page one for each file and title as app.tsx keys it. */
const screenOf = (route: Route): JSX.Element =>
  route.screen === "play" ? (
    <Player key={`${String(route.fileId)}/${String(route.itemId)}`} />
  ) : (
    <p className="title-page">title</p>
  );

function Shown(): JSX.Element {
  return <WithKeptPage route={useRoute()} screenOf={screenOf} />;
}

/** A browser whose picture-in-picture takes the video it is asked for, as Chrome's does. */
function browserWithPictureInPicture(): void {
  Object.defineProperty(document, "pictureInPictureEnabled", { value: true, configurable: true });
  Object.defineProperty(HTMLVideoElement.prototype, "requestPictureInPicture", {
    configurable: true,
    value: async function inTheWindow(this: HTMLVideoElement) {
      Object.defineProperty(document, "pictureInPictureElement", {
        value: this,
        configurable: true,
      });
      return await Promise.resolve({} as PictureInPictureWindow);
    },
  });
  Object.defineProperty(document, "exitPictureInPicture", {
    configurable: true,
    value: async () => {
      windowsClosed += 1;
      Reflect.deleteProperty(document, "pictureInPictureElement");
      await Promise.resolve();
    },
  });
}

/** The windows the page itself closed. */
let windowsClosed = 0;

/** The window gone as the browser tells it, its video no longer in it. */
async function windowLeft(video: HTMLVideoElement): Promise<void> {
  Reflect.deleteProperty(document, "pictureInPictureElement");
  await fire(video, new Event("leavepictureinpicture"));
}

/**
 * The page /play/5 with the bar, its film playing 30 seconds in, nothing around it unless around
 * says what plays around it; its video and its navigation.
 */
async function playing(around: Answers = { "GET /files/5/up-next": [200, {}] }): Promise<{
  readonly video: HTMLVideoElement;
  readonly services: ReturnType<typeof servedBy>;
}> {
  playersMade = 0;
  const services = servedBy(
    {
      "GET /me/casts": [200, { casts: [] }],
      "GET /me/devices": [200, { devices: [] }],
      ...around,
    },
    [],
    "token",
  );
  services.navigation.replace({ screen: "title", itemId: 42 });
  services.navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <CastsKeptOnEveryPage />
        <NowPlayingPlace form="rail" hasLastPlayed={false} />
        <Shown />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  const video = mounted.container.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  Object.defineProperty(video, "paused", { value: false, configurable: true, writable: true });
  video.currentTime = 30;
  return { video, services };
}

/** The ← pressed, the film in its window and the person on the title's page. */
async function away(): Promise<void> {
  await click(mounted?.container.querySelector(".player-back"));
  await settleUntil(() => mounted?.container.querySelector(".title-page") !== null);
}

const where = (services: ReturnType<typeof servedBy>): Route => services.navigation.route();

/** The bar's play or pause. */
const barsPlay = (): HTMLElement | null =>
  mounted?.container.querySelector<HTMLElement>(
    ".now-playing [aria-label='Play'], .now-playing [aria-label='Pause']",
  ) ?? null;

/**
 * The title's page with the idle bar, the last thing played file 3, a film with nothing around it
 * unless around says what plays around it, the Play page kept videos.
 */
async function idle(around: Answers = filmsAround): Promise<ReturnType<typeof servedBy>> {
  playersMade = 0;
  isKeptVideo = true;
  const lastPlayed = {
    id: 10,
    kind: "movie",
    name: "Metropolis",
    fileId: 3,
    positionMs: 500_000,
    durationMs: 1_000_000,
  };
  const services = servedBy(
    {
      "GET /me/casts": [200, { casts: [] }],
      "GET /me/devices": [200, { devices: [] }],
      "GET /home": [200, { continueWatching: [], lastPlayed }],
      "GET /items/10": [
        200,
        {
          id: 10,
          kind: "film",
          name: "Metropolis",
          identificationState: "identified",
          art: {},
          versions: [],
          extras: [],
        },
      ],
      ...around,
    },
    [],
    "token",
  );
  services.navigation.replace({ screen: "title", itemId: 42 });
  const sockets = liveAndSession();
  mounted = await mount(
    withServices(
      <LiveProvider>
        <CastsKeptOnEveryPage />
        <NowPlayingPlace form="rail" hasLastPlayed={true} />
        <Shown />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await sockets.live.accept();
  await settleUntil(() => mounted?.container.querySelector(".now-playing__play") !== null);
  return services;
}

/** What plays around a film: nothing. */
const filmsAround: Answers = { "GET /files/3/up-next": [200, {}] };

/** A title's read, id's, as far as the bar reads it. */
const titleRead = (id: number): Answers[string] => [
  200,
  {
    id,
    kind: "episode",
    name: "Metropolis",
    identificationState: "identified",
    art: {},
    versions: [],
    extras: [],
  },
];

/** The episode of fileId and title itemId, numberInGroup in season 1, not yet begun. */
const episodeOf = (fileId: number, itemId: number, numberInGroup: number): object => ({
  fileId,
  itemId,
  groupNumber: 1,
  numberInGroup,
  isPartway: false,
});

/**
 * What plays around file 3 as an episode, the second of its season: file 2 (title 9) before it and
 * file 4 (title 11) after it, each with nothing around it of its own.
 */
const episodesAround: Answers = {
  "GET /files/3/up-next": [
    200,
    { upNext: { episode: episodeOf(4, 11, 3), ordering: "aired" }, previous: episodeOf(2, 9, 1) },
  ],
  "GET /files/4/up-next": [200, {}],
  "GET /files/2/up-next": [200, {}],
  "GET /items/11": titleRead(11),
  "GET /items/9": titleRead(9),
};

/** The kept film's bar's ⏮ or ⏭. */
const barsMove = (which: "Previous" | "Next"): HTMLElement | null =>
  mounted?.container.querySelector<HTMLElement>(`.now-playing [aria-label='${which} episode']`) ??
  null;

/** The idle bar's ▶ pressed, the last thing played opened in its window, its video in it. */
async function openedInItsWindow(): Promise<HTMLVideoElement> {
  await click(mounted?.container.querySelector(".now-playing__play"));
  await settleUntil(() => thePlayer() !== null);
  const stage = (): Element | null | undefined =>
    filmWindows[0]?.document.querySelector(".film-player__stage--window");
  await settleUntil(() => stage()?.firstElementChild instanceof HTMLVideoElement);
  const video = stage()?.firstElementChild;
  if (!(video instanceof HTMLVideoElement)) {
    throw new Error("no video in the window");
  }
  return video;
}

/** The video in the film's first window now, if any. */
const inTheWindow = (): Element | null | undefined =>
  filmWindows[0]?.document.querySelector(".film-player__stage--window")?.firstElementChild;

const thePlayer = (): HTMLElement | null =>
  mounted?.container.querySelector<HTMLElement>(".kept-player") ?? null;

describe("a film kept in picture-in-picture (R41)", () => {
  it("leaves the player as its ← puts the film in the window, the same video playing on where it stood", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    expect(where(services).screen).toBe("title");
    expect([video.isConnected, video.paused, video.currentTime]).toEqual([true, false, 30]);
    expect(mounted?.container.querySelector("video")).toBe(video);
    expect([thePlayer()?.inert, thePlayer()?.classList.contains("kept-player--away")]).toEqual([
      true,
      true,
    ]);
    expect(playersMade).toBe(1);
  });

  it("shows the bar of it, whose press returns to the very player, the film not loaded again", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    const opener = mounted?.container.querySelector(".now-playing__open");
    expect(opener).not.toBeNull();
    await click(opener);
    expect([where(services).screen, windowsClosed]).toEqual(["play", 1]);
    expect(mounted?.container.querySelector("video")).toBe(video);
    expect(thePlayer()?.inert).toBe(false);
    expect(playersMade).toBe(1);
  });

  it("returns to the very player as the window's own way back to the tab is taken", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    await windowLeft(video);
    expect([where(services).screen, windowsClosed]).toEqual(["play", 0]);
    expect(mounted?.container.querySelector("video")).toBe(video);
    expect(playersMade).toBe(1);
  });

  it("pauses the film as its window is closed, the browser having paused it, kept with the bar's ▶, and stays on the page (D766 §2)", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    const paused = vi.spyOn(video, "pause");
    Object.defineProperty(video, "paused", { value: true, configurable: true, writable: true });
    await windowLeft(video);
    await fire(video, new Event("pause"));
    expect(where(services).screen).toBe("title");
    expect([paused.mock.calls.length > 0, video.isConnected, playersMade]).toEqual([true, true, 1]);
    expect(thePlayer()?.inert).toBe(true);
    expect(barsPlay()?.getAttribute("aria-label")).toBe("Play");
  });

  it("pauses the film as its window is closed with the browser elsewhere, still playing, kept, and stays on the page", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    const paused = vi.spyOn(video, "pause");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    try {
      await windowLeft(video);
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
    expect(where(services).screen).toBe("title");
    expect([paused.mock.calls.length > 0, video.isConnected]).toEqual([true, true]);
    expect(thePlayer()).not.toBeNull();
  });

  it("plays the film in a window again by the bar's ▶ once its window was closed, the page staying", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    Object.defineProperty(video, "paused", { value: true, configurable: true, writable: true });
    await windowLeft(video);
    const played = vi.spyOn(video, "play").mockResolvedValue(undefined);
    await click(barsPlay());
    await settleUntil(() => played.mock.calls.length > 0);
    expect([where(services).screen, document.pictureInPictureElement]).toEqual(["title", video]);
    expect(playersMade).toBe(1);
  });

  it("shows the film's Play page, playing, by the bar's ▶ where the browser refuses a window again", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    Object.defineProperty(video, "paused", { value: true, configurable: true, writable: true });
    await windowLeft(video);
    vi.spyOn(video, "requestPictureInPicture").mockRejectedValue(new Error("no gesture"));
    const played = vi.spyOn(video, "play").mockResolvedValue(undefined);
    await click(barsPlay());
    await settleUntil(() => where(services).screen === "play");
    expect(played).toHaveBeenCalled();
    expect([mounted?.container.querySelector("video"), playersMade]).toEqual([video, 1]);
  });

  it("stops the film where its hidden player would move on, the person left on their page", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    const ended = mounted?.container.querySelector<HTMLElement>(".ended");
    await act(async () => {
      ended?.click();
      await Promise.resolve();
    });
    expect(where(services).screen).toBe("title");
    expect(video.isConnected).toBe(false);
  });

  it("where the browser has no picture-in-picture, leaves the player and keeps no film", async () => {
    Object.defineProperty(document, "pictureInPictureEnabled", {
      value: false,
      configurable: true,
    });
    const { video, services } = await playing();
    await away();
    expect(where(services).screen).toBe("title");
    expect(video.isConnected).toBe(false);
    expect(mounted?.container.querySelector(".now-playing__open")).toBeNull();
  });

  it("puts the film and its caption in a window of the page's own, where the browser has one, playing on", async () => {
    browserWithDocumentPictureInPicture();
    isKeptVideo = true;
    const { video, services } = await playing();
    await away();
    expect(where(services).screen).toBe("title");
    const stage = filmWindows[0]?.document.querySelector(".film-player__stage--window");
    expect(stage?.firstElementChild).toBe(video);
    expect(stage?.querySelector(".film-player__caption")).not.toBeNull();
    expect([video.paused, video.currentTime, document.pictureInPictureElement]).toEqual([
      false,
      30,
      undefined,
    ]);
    expect(playersMade).toBe(1);
  });

  it("returns the film and its caption to the very player as the film's window goes back to the tab", async () => {
    browserWithDocumentPictureInPicture();
    isKeptVideo = true;
    const { video, services } = await playing();
    await away();
    await filmWindowGone("toTheTab");
    await settleUntil(() => where(services).screen === "play");
    const slot = mounted?.container.querySelector(".film-player__kept");
    expect(slot?.firstElementChild).toBe(video);
    expect(slot?.querySelector(".film-player__caption")).not.toBeNull();
    expect([video.paused, playersMade]).toEqual([false, 1]);
  });

  it("pauses the film as its own window is closed, still playing, kept with the bar's ▶, and stays on the page", async () => {
    browserWithDocumentPictureInPicture();
    isKeptVideo = true;
    const { video, services } = await playing();
    await away();
    const paused = vi.spyOn(video, "pause");
    await filmWindowGone("closed");
    await settleUntil(() => paused.mock.calls.length > 0);
    expect(where(services).screen).toBe("title");
    expect(mounted?.container.querySelector(".film-player__kept")?.firstElementChild).toBe(video);
    expect(barsPlay()).not.toBeNull();
  });

  it("opens the film's own window again by the bar's ▶ once it was closed, the film and its caption in it, playing", async () => {
    browserWithDocumentPictureInPicture();
    isKeptVideo = true;
    const { video, services } = await playing();
    await away();
    await filmWindowGone("closed");
    Object.defineProperty(video, "paused", { value: true, configurable: true, writable: true });
    const played = vi.spyOn(video, "play").mockResolvedValue(undefined);
    await click(barsPlay());
    await settleUntil(() => played.mock.calls.length > 0);
    const stage = filmWindows[1]?.document.querySelector(".film-player__stage--window");
    expect(stage?.firstElementChild).toBe(video);
    expect(stage?.querySelector(".film-player__caption")).not.toBeNull();
    expect([where(services).screen, playersMade]).toEqual(["title", 1]);
  });

  it("closes the film's own window as the bar's press returns to the player, the film back in it", async () => {
    browserWithDocumentPictureInPicture();
    isKeptVideo = true;
    const { video, services } = await playing();
    await away();
    await click(mounted?.container.querySelector(".now-playing__open"));
    expect([where(services).screen, filmWindows[0]?.closes]).toEqual(["play", 1]);
    expect(mounted?.container.querySelector(".film-player__kept")?.firstElementChild).toBe(video);
  });

  it("closes the film's own window where its hidden player would move on", async () => {
    browserWithDocumentPictureInPicture();
    isKeptVideo = true;
    const { video } = await playing();
    await away();
    await click(mounted?.container.querySelector(".ended"));
    expect([filmWindows[0]?.closes, video.isConnected]).toEqual([1, false]);
  });

  it("puts a video drawn by React in the browser's picture-in-picture, as it cannot move", async () => {
    browserWithDocumentPictureInPicture();
    const { video } = await playing();
    await away();
    expect([filmWindows.length, document.pictureInPictureElement]).toEqual([0, video]);
  });

  it("opens the last thing played in its own window by the idle bar's ▶, its Play page playing it hidden, the page staying (D766 §2)", async () => {
    browserWithDocumentPictureInPicture();
    const services = await idle();
    await click(mounted?.container.querySelector(".now-playing__play"));
    await settleUntil(() => thePlayer() !== null);
    const stage = filmWindows[0]?.document.querySelector(".film-player__stage--window");
    await settleUntil(() => stage?.firstElementChild instanceof HTMLVideoElement);
    expect(where(services).screen).toBe("title");
    expect([filmWindows.length, playersMade, thePlayer()?.inert]).toEqual([1, 1, true]);
    expect(stage?.querySelector(".film-player__caption")).not.toBeNull();
  });

  it("opens the last thing played's Play page by the idle bar's ▶ where the browser has no window of the page's own", async () => {
    browserWithPictureInPicture();
    const services = await idle();
    await click(mounted?.container.querySelector(".now-playing__play"));
    await settleUntil(() => where(services).screen === "play");
    expect([filmWindows.length, thePlayer()?.inert ?? false]).toEqual([0, false]);
  });

  it("shows ⏮ and ⏭ on the bar of an episode kept in its window, beside its ⏸ (D772 §1)", async () => {
    browserWithDocumentPictureInPicture();
    await idle(episodesAround);
    await openedInItsWindow();
    await settleUntil(() => barsMove("Next") !== null);
    expect([barsMove("Previous") !== null, barsPlay() !== null]).toEqual([true, true]);
  });

  it("plays the next episode in the same window by the kept bar's ⏭, the page staying (D772 §1)", async () => {
    browserWithDocumentPictureInPicture();
    const services = await idle(episodesAround);
    const video = await openedInItsWindow();
    await settleUntil(() => barsMove("Next") !== null);
    await click(barsMove("Next"));
    await settleUntil(() => mounted?.container.querySelector(".play[data-made='2']") !== null);
    await settleUntil(() => inTheWindow() === video);
    expect(where(services).screen).toBe("title");
    expect([filmWindows.length, filmWindows[0]?.closes, playersMade]).toEqual([1, 0, 2]);
    expect(thePlayer()?.inert).toBe(true);
    expect(mounted?.container.querySelector(".now-playing__open")?.getAttribute("href")).toContain(
      "/play/4",
    );
  });

  it("plays the previous episode in the same window by the kept bar's ⏮, the page staying (D772 §1)", async () => {
    browserWithDocumentPictureInPicture();
    const services = await idle(episodesAround);
    const video = await openedInItsWindow();
    await settleUntil(() => barsMove("Previous") !== null);
    await click(barsMove("Previous"));
    await settleUntil(() => mounted?.container.querySelector(".play[data-made='2']") !== null);
    await settleUntil(() => inTheWindow() === video);
    expect(where(services).screen).toBe("title");
    expect([filmWindows.length, filmWindows[0]?.closes, playersMade]).toEqual([1, 0, 2]);
    expect(thePlayer()?.inert).toBe(true);
    expect(mounted?.container.querySelector(".now-playing__open")?.getAttribute("href")).toContain(
      "/play/2",
    );
  });

  it("shows the next episode's Play page by the kept bar's ⏭ where only the video's own picture-in-picture holds it (D772 §1)", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing({
      "GET /files/5/up-next": [
        200,
        { upNext: { episode: episodeOf(4, 11, 3), ordering: "aired" } },
      ],
      "GET /files/4/up-next": [200, {}],
      "GET /items/11": titleRead(11),
    });
    await away();
    await settleUntil(() => barsMove("Next") !== null);
    await click(barsMove("Next"));
    await settleUntil(() => where(services).screen === "play");
    expect(where(services)).toMatchObject({ screen: "play", fileId: 4, itemId: 11 });
    expect([video.isConnected, thePlayer()?.inert ?? false, playersMade]).toEqual([
      false,
      false,
      2,
    ]);
  });

  it("shows ▶/⏸ alone on the bar of a film kept in its window, nothing around it (D766 §B6)", async () => {
    browserWithDocumentPictureInPicture();
    await idle();
    await openedInItsWindow();
    await settleUntil(() => barsPlay() !== null);
    expect([barsMove("Previous"), barsMove("Next")]).toEqual([null, null]);
  });
});
