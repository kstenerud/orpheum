// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// A Watch Together guest's question to leave, asked by full screen's × (P17, P18), holds the overlay
// shown as a menu does. Hidden on its time while asked, the overlay hid the open question with it, a
// modal dialog drawn nowhere, and every touch was refused, the film playing on (the owner,
// 2026-12-22: "the screen no longer responds to touches and I'm completely stuck").

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlayLeavingContext, PlayUpwardContext } from "./play-upward.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { fullShownForMs } from "./player-overlay-state.ts";
import { buttonWithText, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { movedTheMouse, playingVideo } from "./test-overlay.ts";
import { withServices } from "./test-services.tsx";

const noPageAbove = { crumbs: [], here: "The group's film" };

const leaving = {
  membership: { sessionId: 1, credential: "viewer-credential" },
  onLeft: (): void => undefined,
};

describe("a guest's question to leave over the full-screen film (P18)", () => {
  let mounted: Mounted | undefined;
  let pageNowMs = 0;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    Reflect.deleteProperty(document, "fullscreenElement");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Draws a guest's overlay over a playing video in a full-screen stage, at pageNowMs 0. */
  async function drawnInFullScreen(): Promise<void> {
    pageNowMs = 0;
    vi.spyOn(performance, "now").mockImplementation(() => pageNowMs);
    const video = playingVideo();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <PlayUpwardContext value={noPageAbove}>
          <PlayLeavingContext value={leaving}>
            <div className="film-player__stage">
              <PlayerOverlay
                videoRef={videoRef}
                readLinkKbps={() => undefined}
                failure={undefined}
              />
            </div>
          </PlayLeavingContext>
        </PlayUpwardContext>,
        servedBy({}),
      ),
    );
    const stage = mounted.container.querySelector(".film-player__stage");
    stage?.prepend(video);
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => stage });
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  }

  function shown(): string | null | undefined {
    return mounted?.container.querySelector(".player-overlay")?.getAttribute("data-shown");
  }

  /** Lets the page's clock reach nowMonoMs, the overlay looking at its time on the way. */
  function at(nowMonoMs: number): void {
    pageNowMs = nowMonoMs;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }

  /** A press on element, its effects run, with no wait for answers (the timers are the test's). */
  function pressed(element: Element | null | undefined): void {
    if (!(element instanceof HTMLElement)) {
      throw new Error("nothing to press");
    }
    act(() => {
      element.click();
    });
  }

  function question(): HTMLDialogElement | null {
    return document.querySelector<HTMLDialogElement>("dialog[open]");
  }

  it("stays shown while it is asked, and hides on its time once Keep watching closes it", async () => {
    await drawnInFullScreen();
    movedTheMouse(mounted?.container.querySelector("video") ?? document.body);
    expect(shown()).toBe("full");
    pressed(mounted?.container.querySelector("button.player-back"));
    expect(question()?.textContent).toContain("Leave Watch Together?");
    at(fullShownForMs * 4);
    expect(shown()).toBe("full");
    expect(question()).not.toBeNull();
    pressed(buttonWithText(question() ?? document.body, "Keep watching"));
    expect(question()).toBeNull();
    at(fullShownForMs * 8);
    expect(shown()).toBe("hidden");
  });
});
