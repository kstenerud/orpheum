// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { createNavigation } from "./navigation.ts";
import {
  letPictureInPictureGo,
  useKeptInPictureInPicture,
  type KeptInPictureInPicture,
} from "./picture-in-picture-kept.ts";
import { BackArrow } from "./player-back.tsx";
import { click, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";
import { titleCrumb } from "./upward.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  forgetMembership(browserStorage(), "viewer");
  letPictureInPictureGo();
  keptAsDrawn = undefined;
  Reflect.deleteProperty(document, "pictureInPictureEnabled");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Whether the browser says it has picture-in-picture. */
function browserHasPictureInPicture(has: boolean): void {
  Object.defineProperty(document, "pictureInPictureEnabled", { value: has, configurable: true });
}

/** A video that is put in picture-in-picture as asked; its asks counted. */
function videoInAWindow(): { readonly video: HTMLVideoElement; readonly asked: () => number } {
  const video = document.createElement("video");
  const ask = vi.fn(async () => await Promise.resolve({} as PictureInPictureWindow));
  Object.defineProperty(video, "requestPictureInPicture", { value: ask });
  return { video, asked: () => ask.mock.calls.length };
}

/** An element to stand as what shows full screen. */
function video0(): HTMLElement {
  return document.createElement("div");
}

/** The film kept in picture-in-picture as a page reads it, as last drawn. */
let keptAsDrawn: KeptInPictureInPicture | undefined;

function KeptReader(): null {
  const kept = useKeptInPictureInPicture();
  useEffect(() => {
    keptAsDrawn = kept;
  }, [kept]);
  return null;
}

/** The ← of a film on the page /play/5, its title's page 42 above it; the addresses it shows. */
async function arrowOf(video: HTMLVideoElement): Promise<{
  readonly arrow: Element;
  readonly addresses: readonly string[];
  readonly shown: () => string;
}> {
  const place = fakePlace("/titles/42");
  const navigation = createNavigation(place, false, false);
  navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
  mounted = await mount(
    withServices(
      <>
        <BackArrow parent={titleCrumb(42, "Episode 42")} videoOf={() => video} />
        <KeptReader />
      </>,
      { ...servedBy({}), navigation },
    ),
  );
  const arrow = mounted.container.querySelector(".player-back");
  if (arrow === null) {
    throw new Error("no ←");
  }
  return { arrow, addresses: place.addresses, shown: () => place.location.pathname };
}

describe("the player's ← (R41, D753 §2)", () => {
  // The owner, 2026-12-20: the film went to its window and the ← stayed on the player, no way off it.
  it("from a film playing alone, puts it in picture-in-picture, keeps it playing there and leaves the player", async () => {
    browserHasPictureInPicture(true);
    const { video, asked } = videoInAWindow();
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(asked()).toBe(1);
    expect(shown()).toBe("/titles/42");
    const route = { screen: "play", fileId: 5, start: { kind: "resume" } };
    expect(keptAsDrawn).toEqual({ route, video });
    expect(arrow.getAttribute("aria-label")).toBe("Back to Episode 42");
  });

  it("where the browser refuses picture-in-picture, leaves the player and keeps no film", async () => {
    browserHasPictureInPicture(true);
    const video = document.createElement("video");
    Object.defineProperty(video, "requestPictureInPicture", {
      value: async () => await Promise.reject(new DOMException("refused", "NotAllowedError")),
    });
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(shown()).toBe("/titles/42");
    expect(keptAsDrawn).toBeUndefined();
  });

  // R51: ← leaves the player, not just full screen; full screen would stay over the page.
  it("in full screen, leaves it as it puts the film in picture-in-picture", async () => {
    browserHasPictureInPicture(true);
    Object.defineProperty(document, "fullscreenElement", { value: video0(), configurable: true });
    const exit = vi.fn(async (): Promise<void> => {
      await Promise.resolve();
    });
    Object.defineProperty(document, "exitFullscreen", { value: exit, configurable: true });
    try {
      const { video, asked } = videoInAWindow();
      const { arrow } = await arrowOf(video);
      await click(arrow);
      expect([exit.mock.calls.length, asked()]).toEqual([1, 1]);
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
      Reflect.deleteProperty(document, "exitFullscreen");
    }
  });

  it("over the film, draws the name of what plays after the arrow (R51, R58)", async () => {
    const place = fakePlace("/titles/42");
    mounted = await mount(
      withServices(
        <BackArrow parent={titleCrumb(42, "Episode 42")} videoOf={() => null} isOverTheFilm />,
        { ...servedBy({}), navigation: createNavigation(place, false, false) },
      ),
    );
    const arrow = mounted.container.querySelector(".player-back.player-overlay__up");
    expect(arrow?.querySelector(".player-overlay__title")?.textContent).toBe("Episode 42");
  });

  it("where the browser has no picture-in-picture, leaves the player, the film stopped there with its place kept", async () => {
    browserHasPictureInPicture(false);
    const { video, asked } = videoInAWindow();
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });

  it("on a television, whose browser says it has picture-in-picture, leaves the player and asks for none (D752 §14)", async () => {
    browserHasPictureInPicture(true);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    const { video, asked } = videoInAWindow();
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });

  // The owner, 2026-12-20, an Android phone: ← "exits chrome", its picture-in-picture the system's,
  // the browser taken out to the home screen with the film.
  it("on a finger's device, a phone or a tablet, whose browser says it has picture-in-picture, leaves the player and asks for none", async () => {
    browserHasPictureInPicture(true);
    vi.spyOn(navigator, "maxTouchPoints", "get").mockReturnValue(5);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
    const { video, asked } = videoInAWindow();
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
    expect(keptAsDrawn).toBeUndefined();
  });

  it("with company, leaves the player and asks for no picture-in-picture: the session goes on", async () => {
    browserHasPictureInPicture(true);
    keepMembership(browserStorage(), "viewer", { sessionId: 5, credential: "guest-credential" });
    const { video, asked } = videoInAWindow();
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });
});
