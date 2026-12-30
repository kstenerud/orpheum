// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A card of Home's Continue watching and Next up has no "…" (D808): no badge where a mouse
 * presses, and nothing at a long press of OK or the Menu key where a remote presses.
 */

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cardHoldOpensAfterMs } from "./card-hold.ts";
import { ContinueWatchingView } from "./continue-watching.tsx";
import type { ContinueWatchingRow } from "./continue-watching-hooks.ts";
import { keyEvent, mount, type KeyEventInit, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";

/** A Fire TV's Silk, whose remote's arrows move focus. */
const fireTvSilk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

const metropolis: ContinueWatchingRow = {
  id: 10,
  kind: "movie",
  name: "Metropolis",
  fileId: 3,
  positionMs: 500_000,
  durationMs: 1_000_000,
  fileName: "Metropolis (1927) - 720p.mkv",
};

/** Sends a key's event at what has focus, as a keyboard's or a remote's reaches the page. */
function key(type: "keydown" | "keyup", init: KeyEventInit): void {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      keyEvent(type, { ...init, bubbles: true, cancelable: true }),
    );
  });
}

/** Whether a menu is open on the page: a card's "…" opens a dialog of choices. */
function isDialogOpen(): boolean {
  return document.querySelector("dialog [role='button']") !== null;
}

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(["continueWatching", "nextUp"] as const)("a %s card on Home (D808)", (kind) => {
  it('has no "More for …" button where a mouse presses', async () => {
    mounted = await mount(
      withInputLayer(<ContinueWatchingView kind={kind} rows={[metropolis]} />, testServices()),
    );
    const { container } = mounted;
    expect(container.querySelector(".poster-card__link")).not.toBeNull();
    expect(container.querySelector('[aria-label^="More for"]')).toBeNull();
    expect(container.querySelector(".poster-card__more")).toBeNull();
  });

  it("opens nothing at the Menu key or a long press of OK where a remote presses", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(fireTvSilk);
    const services = testServices(undefined, "/");
    mounted = await mount(
      withInputLayer(<ContinueWatchingView kind={kind} rows={[metropolis]} />, services),
    );
    const link = mounted.container.querySelector<HTMLElement>(".poster-card__link");
    expect(link?.hasAttribute("aria-haspopup")).toBe(false);
    act(() => {
      link?.focus();
    });
    key("keydown", { key: "ContextMenu", code: "ContextMenu" });
    expect(isDialogOpen()).toBe(false);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    key("keydown", { key: "Enter", code: "Enter", keyCode: 13 });
    act(() => {
      vi.advanceTimersByTime(cardHoldOpensAfterMs + 100);
    });
    expect(isDialogOpen()).toBe(false);
  });
});
