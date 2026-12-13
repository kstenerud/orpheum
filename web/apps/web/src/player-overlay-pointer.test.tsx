// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlayerOverlay } from "./player-overlay.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { playingVideo, shownByAMouse } from "./test-overlay.ts";
import { withServices } from "./test-services.tsx";

/**
 * A device whose main pointer turns from a mouse's to a finger's as the test says (turnToAFinger),
 * as a tablet's does as its keyboard and trackpad come off, telling the page that asked.
 */
function aPointerThatTurns(): { readonly turnToAFinger: () => void } {
  let isFinger = false;
  const heard = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: coarse)" && isFinger,
    media: query,
    addEventListener: (_type: string, changed: () => void) => {
      heard.add(changed);
    },
    removeEventListener: (_type: string, changed: () => void) => {
      heard.delete(changed);
    },
  }));
  return {
    turnToAFinger: () => {
      isFinger = true;
      act(() => {
        for (const changed of heard) {
          changed();
        }
      });
    },
  };
}

describe("the phone overlay's previous and next as the device's pointer changes (D650 §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("wait for a second tap once the pointer became a finger's while the player was open", async () => {
    const pointer = aPointerThatTurns();
    const video = playingVideo();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    const moved: string[] = [];
    mounted = await mount(
      withServices(
        <div className="film-player__stage">
          <PlayerOverlay
            videoRef={videoRef}
            readLinkKbps={() => undefined}
            failure={undefined}
            moves={{ next: () => moved.push("next") }}
          />
        </div>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
    shownByAMouse(); // hidden as the player opens (D418 §1)
    expect(mounted.container.querySelector(".player-overlay")?.getAttribute("data-layout")).toBe(
      "phone",
    );
    pointer.turnToAFinger();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const next = mounted.container.querySelector(
      ':is(button, [role=button])[aria-label="Next episode"]',
    );
    const init = { bubbles: true, pointerType: "touch", pointerId: 7 };
    act(() => {
      next?.dispatchEvent(new PointerEvent("pointerdown", init));
      next?.dispatchEvent(new PointerEvent("pointerup", init));
      next?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    });
    // A finger's tap on a phone's next waits for a second, which would make it a double tap's seek.
    expect(moved).toEqual([]);
  });
});
