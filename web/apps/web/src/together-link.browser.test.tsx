// SPDX-License-Identifier: MPL-2.0

/**
 * A link's Copy link and Share… as a real browser lays them out with their stylesheet: the
 * classes together-link.test.tsx sees the hook give them are the ones watch-together.css draws.
 */

import "./tokens.css";
import "./base.css";
import "./watch-together.css";
import "./i18n.ts";

import { afterEach, expect, it, vi } from "vitest";

import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { IssuedLink } from "./together-link.tsx";

const ignore = (): void => undefined;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.restoreAllMocks();
  Object.defineProperty(globalThis.navigator, "share", { value: undefined, configurable: true });
});

/** The colour the accent token draws as a background, as getComputedStyle gives it. */
function accentDrawn(): string {
  const accent = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-accent")
    .trim();
  const probe = document.createElement("div");
  probe.style.backgroundColor = accent;
  document.body.append(probe);
  const drawn = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return drawn;
}

it("on a phone, draws Share… over Copy link, each the column's width, and only Share… in the accent", async () => {
  const own = window.matchMedia.bind(window);
  // "all" matches everywhere: a finger's pointer at a phone's width, answered as a phone does.
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    own(query === "(pointer: coarse)" || query === "(max-width: 599px)" ? "all" : query),
  );
  Object.defineProperty(globalThis.navigator, "share", {
    value: () => Promise.resolve(),
    configurable: true,
  });
  mounted = await mount(
    <div style={{ width: "360px" }}>
      {withServices(
        <IssuedLink
          issued={{ note: "partner", secret: "s3cret" }}
          onInviteAnother={ignore}
          onDone={ignore}
        />,
      )}
    </div>,
  );
  const share = mounted.container.querySelector<HTMLElement>(".watch-together__share");
  const copy = mounted.container.querySelector<HTMLElement>(".watch-together__copy");
  const holder = mounted.container.querySelector<HTMLElement>(".watch-together__link-actions");
  if (share === null || copy === null || holder === null) {
    throw new Error("the link drew no Share…, Copy link or their holder");
  }
  const shareBox = share.getBoundingClientRect();
  const copyBox = copy.getBoundingClientRect();
  expect(copyBox.top).toBeGreaterThanOrEqual(shareBox.bottom - 1);
  expect(shareBox.width).toBeCloseTo(holder.getBoundingClientRect().width, 0);
  expect(copyBox.width).toBeCloseTo(holder.getBoundingClientRect().width, 0);
  expect(getComputedStyle(share).backgroundColor).toBe(accentDrawn());
  expect(getComputedStyle(copy).backgroundColor).not.toBe(accentDrawn());
});
