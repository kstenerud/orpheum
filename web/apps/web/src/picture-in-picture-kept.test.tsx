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
import { click, fire, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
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

const screenOf = (route: Route): JSX.Element =>
  route.screen === "play" ? <Player /> : <p className="title-page">title</p>;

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

/** The page /play/5 with the bar, its film playing 30 seconds in; its video and its navigation. */
async function playing(): Promise<{
  readonly video: HTMLVideoElement;
  readonly services: ReturnType<typeof servedBy>;
}> {
  playersMade = 0;
  const services = servedBy(
    { "GET /me/casts": [200, { casts: [] }], "GET /me/devices": [200, { devices: [] }] },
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

/** The title's page with the idle bar, the last thing played film 3, the Play page kept videos. */
async function idle(): Promise<ReturnType<typeof servedBy>> {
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
});
