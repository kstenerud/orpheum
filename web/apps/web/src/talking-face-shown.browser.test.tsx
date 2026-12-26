// SPDX-License-Identifier: MPL-2.0

/**
 * The talking face over the film as a real browser lays it out over the player's overlay (R57): top
 * left of the stage (D796), outside the overlay, so its hiding never hides the face, and fading as the
 * talk ends.
 */

import "./tokens.css";
import "./base.css";
import "./film-player.css";
import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act, createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { browserStorage } from "./browser-storage.ts";
import { fillsWindowClass } from "./film-fullscreen.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { feedSession, noteOthersTalking } from "./session-store.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";

const credential = "talking-face-browser-test";

/** Ann, this tab's person, and Kim, the host, on a device of her own. */
const ann = { id: 1, name: "Ann", joinOrder: 0, isHost: false, devices: [] };
const kim = {
  id: 3,
  name: "Kim",
  joinOrder: 1,
  isHost: true,
  devices: [{ id: 30, role: "video" }],
};

let roster: readonly unknown[] = [ann, kim];
const listeners = new Set<() => void>();

let mounted: Mounted | undefined;
let detach: (() => void) | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  detach?.();
  detach = undefined;
  noteOthersTalking(credential, undefined);
  roster = [ann, kim];
  listeners.clear();
  forgetMembership(browserStorage(), "viewer");
});

/** The overlay over a stage filling the window, drawn for a guest in a session with Kim; the stage. */
async function overlayInASession(): Promise<HTMLElement> {
  await page.viewport(1280, 800);
  keepMembership(browserStorage(), "viewer", { sessionId: 5, credential });
  const video = document.createElement("video");
  const videoRef = createRef<HTMLVideoElement>();
  Reflect.set(videoRef, "current", video);
  mounted = await mount(
    withServices(
      <div className={`film-player__stage ${fillsWindowClass}`}>
        <PlayerOverlay
          videoRef={videoRef}
          readLinkKbps={() => undefined}
          failure={undefined}
          offer={undefined}
          moves={undefined}
        />
      </div>,
    ),
  );
  const stage = mounted.container.querySelector<HTMLElement>(".film-player__stage");
  if (stage === null) {
    throw new Error("no stage drawn");
  }
  stage.prepend(video);
  let snapshot: TogetherSnapshot | undefined;
  const snapshotNow = (): TogetherSnapshot => {
    if (snapshot?.roster !== roster) {
      snapshot = {
        status: "connected",
        memberId: 1,
        isHost: false,
        roster,
      } as unknown as TogetherSnapshot;
    }
    return snapshot;
  };
  // Fed once drawn: each test mount forgets the store (session-store.ts, resetOnEachTestMount).
  act(() => {
    detach = feedSession(credential, {
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      snapshot: snapshotNow,
    });
  });
  return stage;
}

/** The face drawn over the film; it fails the test when there is none. */
function face(): HTMLElement {
  const drawn = document.querySelector<HTMLElement>(".talking-face");
  if (drawn === null) {
    throw new Error("no talking face drawn");
  }
  return drawn;
}

describe("the talking face over the film (R57)", () => {
  it("shows top left of the stage, outside the overlay whose hiding would hide it, then fades", async () => {
    const stage = await overlayInASession();
    expect(document.querySelector(".talking-face")).toBeNull();
    act(() => {
      noteOthersTalking(credential, [3]);
    });
    await expect.poll(() => document.querySelector(".talking-face")).not.toBeNull();
    expect(face().closest(".player-overlay")).toBeNull();
    expect(stage.contains(face())).toBe(true);
    const [box, stageBox] = [face().getBoundingClientRect(), stage.getBoundingClientRect()];
    expect(box.left).toBeLessThan(stageBox.left + 40);
    expect(box.top).toBeLessThan(stageBox.top + 40);
    expect(getComputedStyle(face()).opacity).toBe("1");
    act(() => {
      noteOthersTalking(credential, []);
    });
    await expect.poll(() => Number(getComputedStyle(face()).opacity), { timeout: 3000 }).toBe(0);
  });

  it("shows a status popped up at once, the chip at its own size beside its words (D867 §3)", async () => {
    await overlayInASession();
    act(() => {
      roster = [ann, { ...kim, devices: [], lostAtMs: 1_000 }];
      for (const listener of listeners) {
        listener();
      }
    });
    await expect.poll(() => document.querySelector(".talking-face[data-status]")).not.toBeNull();
    expect(getComputedStyle(face()).opacity).toBe("1");
    expect(getComputedStyle(face()).paddingTop).toBe("0px");
    const chip = face().querySelector<HTMLElement>(".person-chip");
    const icon = chip?.parentElement;
    expect(icon?.getBoundingClientRect().width).toBe(chip?.getBoundingClientRect().width);
  });
});
