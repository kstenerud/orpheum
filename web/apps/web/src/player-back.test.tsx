// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { createNavigation } from "./navigation.ts";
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
  Reflect.deleteProperty(document, "pictureInPictureEnabled");
  vi.restoreAllMocks();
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
    withServices(<BackArrow parent={titleCrumb(42, "Episode 42")} video={video} />, {
      ...servedBy({}),
      navigation,
    }),
  );
  const arrow = mounted.container.querySelector(".player-back");
  if (arrow === null) {
    throw new Error("no ←");
  }
  return { arrow, addresses: place.addresses, shown: () => place.location.pathname };
}

describe("the player's ← (R41, D753 §2)", () => {
  it("from a film playing alone, asks for picture-in-picture and stays with it", async () => {
    browserHasPictureInPicture(true);
    const { video, asked } = videoInAWindow();
    const { arrow, addresses, shown } = await arrowOf(video);
    const before = addresses.length;
    await click(arrow);
    expect(asked()).toBe(1);
    expect([addresses.length, shown()]).toEqual([before, "/play/5"]);
    expect(arrow.getAttribute("aria-label")).toBe("Back to Episode 42");
  });

  it("where the browser has no picture-in-picture, leaves the player, the film stopped there with its place kept", async () => {
    browserHasPictureInPicture(false);
    const { video, asked } = videoInAWindow();
    const { arrow, shown } = await arrowOf(video);
    await click(arrow);
    expect(asked()).toBe(0);
    expect(shown()).toBe("/titles/42");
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
