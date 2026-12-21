// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { createNavigation } from "./navigation.ts";
import { BackArrow } from "./player-back.tsx";
import { useRoute } from "./services.ts";
import { click, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";
import { titleCrumb } from "./upward.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  forgetMembership(browserStorage(), "viewer");
  Reflect.deleteProperty(document, "pictureInPictureEnabled");
  Reflect.deleteProperty(window, "documentPictureInPicture");
  Reflect.deleteProperty(HTMLVideoElement.prototype, "requestPictureInPicture");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * A browser that says it has picture-in-picture, a video's own and, where hasDocument, Document
 * picture-in-picture's window too, as Chrome on a desktop; the asks of either counted.
 */
function browserHasPictureInPicture(
  has: boolean,
  hasDocument = false,
): { readonly asked: () => number } {
  Object.defineProperty(document, "pictureInPictureEnabled", { value: has, configurable: true });
  const ask = vi.fn(async () => await Promise.resolve({} as PictureInPictureWindow));
  Object.defineProperty(HTMLVideoElement.prototype, "requestPictureInPicture", {
    configurable: true,
    value: ask,
  });
  const requestWindow = vi.fn(async () => await Promise.resolve(window));
  if (hasDocument) {
    Object.defineProperty(window, "documentPictureInPicture", {
      configurable: true,
      value: { requestWindow },
    });
  }
  return { asked: () => ask.mock.calls.length + requestWindow.mock.calls.length };
}

/** The Play page as far as this needs: its film's video, playing, and its player's ←. */
function Page(): JSX.Element {
  const route = useRoute();
  return route.screen === "play" ? (
    <div className="play">
      <video className="film-player__video">
        <track kind="captions" />
      </video>
      <BackArrow parent={titleCrumb(42, "Episode 42")} />
    </div>
  ) : (
    <p className="title-page">title</p>
  );
}

/** The page /play/5, its title's page 42 above it, its film playing; the ← and the address shown. */
async function arrowOf(): Promise<{ readonly arrow: Element; readonly shown: () => string }> {
  const place = fakePlace("/titles/42");
  const navigation = createNavigation(place, false, false);
  navigation.go({ screen: "play", fileId: 5, start: { kind: "resume" } });
  mounted = await mount(withServices(<Page />, { ...servedBy({}), navigation }));
  const video = mounted.container.querySelector("video");
  Object.defineProperty(video, "paused", { value: false, configurable: true });
  const arrow = mounted.container.querySelector(".player-back");
  if (arrow === null) {
    throw new Error("no ←");
  }
  return { arrow, shown: () => place.location.pathname };
}

describe("the player's ← (R41, D753 §2)", () => {
  // D773 §1: no picture-in-picture in any browser until it is redesigned, a computer's Chrome too.
  it("on a computer whose browser has both picture-in-pictures, leaves the player, the film stopped with it, and opens no window (D773 §1)", async () => {
    const { asked } = browserHasPictureInPicture(true, true);
    const { arrow, shown } = await arrowOf();
    await click(arrow);
    expect(shown()).toBe("/titles/42");
    expect(asked()).toBe(0);
    expect(mounted?.container.querySelector(".title-page")).not.toBeNull();
    expect(document.querySelector("video")).toBeNull();
    expect(arrow.getAttribute("aria-label")).toBe("Back to Episode 42");
  });

  it("over the film, draws the name of what plays after the arrow (R51, R58)", async () => {
    const place = fakePlace("/titles/42");
    mounted = await mount(
      withServices(<BackArrow parent={titleCrumb(42, "Episode 42")} isOverTheFilm />, {
        ...servedBy({}),
        navigation: createNavigation(place, false, false),
      }),
    );
    const arrow = mounted.container.querySelector(".player-back.player-overlay__up");
    expect(arrow?.querySelector(".player-overlay__title")?.textContent).toBe("Episode 42");
  });

  it("where the browser has no picture-in-picture, leaves the player, the film stopped there with its place kept", async () => {
    const { asked } = browserHasPictureInPicture(false);
    const { arrow, shown } = await arrowOf();
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });

  it("on a television, whose browser says it has picture-in-picture, leaves the player and asks for none (D752 §14)", async () => {
    const { asked } = browserHasPictureInPicture(true);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    const { arrow, shown } = await arrowOf();
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });

  // The owner, 2026-12-20, an Android phone: ← "exits chrome", its picture-in-picture the system's,
  // the browser taken out to the home screen with the film.
  it("on a finger's device, a phone or a tablet, whose browser says it has picture-in-picture, leaves the player and asks for none", async () => {
    const { asked } = browserHasPictureInPicture(true);
    vi.spyOn(navigator, "maxTouchPoints", "get").mockReturnValue(5);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
    const { arrow, shown } = await arrowOf();
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });

  it("with company, leaves the player and asks for no picture-in-picture: the session goes on", async () => {
    const { asked } = browserHasPictureInPicture(true);
    keepMembership(browserStorage(), "viewer", { sessionId: 5, credential: "guest-credential" });
    const { arrow, shown } = await arrowOf();
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
  });
});
