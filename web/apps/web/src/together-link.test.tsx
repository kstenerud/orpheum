// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { IssuedLink } from "./together-link.tsx";

const ignore = (): void => undefined;

/** Makes the test run where the media queries given match and no other does. */
function onDeviceMatching(queries: readonly string[]): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: queries.includes(query),
    media: query,
    addEventListener: ignore,
    removeEventListener: ignore,
  }));
}

/** A finger's pointer, at a phone's width. */
const phone = ["(pointer: coarse)", "(max-width: 599px)"];

/** Makes the browser able, or not, to send a link itself (web-share.ts). */
function withShare(canShare: boolean): void {
  Object.defineProperty(globalThis.navigator, "share", {
    value: canShare ? () => Promise.resolve() : undefined,
    configurable: true,
  });
}

/** A link just made, drawn on this test's device. */
function issuedLink(): Promise<Mounted> {
  return mount(
    withServices(
      <IssuedLink
        issued={{ note: "partner", secret: "s3cret" }}
        onInviteAnother={ignore}
        onDone={ignore}
      />,
    ),
  );
}

/** The link's actions, in their order, each by its class. */
function actionsOf(mounted: Mounted): string[] {
  return [...mounted.container.querySelectorAll(".watch-together__link-actions > button")].map(
    (button) => button.getAttribute("class") ?? "",
  );
}

/** The class of what holds the link's actions. */
function holderOf(mounted: Mounted): string | null | undefined {
  return mounted.container.querySelector(".watch-together__link-actions")?.getAttribute("class");
}

describe("a link's Copy link and Share…", () => {
  let mounted: Mounted | undefined;

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
    withShare(false);
  });

  it("on a computer, Copy link first and the main one, Share… after it, side by side", async () => {
    onDeviceMatching([]);
    withShare(true);
    mounted = await issuedLink();
    expect(actionsOf(mounted)).toEqual([
      "watch-together__copy watch-together__main",
      "watch-together__share",
    ]);
    expect(holderOf(mounted)).toBe("watch-together__link-actions");
  });

  it("on a phone, Share… first and the main one, Copy link after it, one over the other", async () => {
    onDeviceMatching(phone);
    withShare(true);
    mounted = await issuedLink();
    expect(actionsOf(mounted)).toEqual([
      "watch-together__share watch-together__main",
      "watch-together__copy",
    ]);
    expect(holderOf(mounted)).toBe(
      "watch-together__link-actions watch-together__link-actions--stacked",
    );
  });

  it("on a phone that cannot send a link itself, Copy link alone, the main one", async () => {
    onDeviceMatching(phone);
    withShare(false);
    mounted = await issuedLink();
    expect(actionsOf(mounted)).toEqual(["watch-together__copy watch-together__main"]);
  });
});
