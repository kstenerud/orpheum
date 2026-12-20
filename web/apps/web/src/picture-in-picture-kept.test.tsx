// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useRef, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { WithKeptPage } from "./kept-page.tsx";
import { LiveProvider } from "./live.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { letPictureInPictureGo } from "./picture-in-picture-kept.ts";
import { BackArrow } from "./player-back.tsx";
import type { Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";
import { click, fire, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { titleCrumb } from "./upward.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  letPictureInPictureGo();
  Reflect.deleteProperty(document, "pictureInPictureEnabled");
  Reflect.deleteProperty(document, "pictureInPictureElement");
  Reflect.deleteProperty(document, "exitPictureInPicture");
  windowsClosed = 0;
  Reflect.deleteProperty(HTMLVideoElement.prototype, "requestPictureInPicture");
  window.sessionStorage.clear();
  window.localStorage.clear();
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
      <video ref={ref}>
        <track kind="captions" />
      </video>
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

  it("stops the film as its window is closed, the browser having paused it, and stays on the page", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    Object.defineProperty(video, "paused", { value: true, configurable: true });
    await windowLeft(video);
    expect(where(services).screen).toBe("title");
    expect(video.isConnected).toBe(false);
    expect(mounted?.container.querySelector(".kept-player")).toBeNull();
  });

  it("stops the film as its window is closed with the browser elsewhere, still playing, and stays on the page", async () => {
    browserWithPictureInPicture();
    const { video, services } = await playing();
    await away();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    try {
      await windowLeft(video);
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
    expect(where(services).screen).toBe("title");
    expect(video.isConnected).toBe(false);
    expect(mounted?.container.querySelector(".kept-player")).toBeNull();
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
});
