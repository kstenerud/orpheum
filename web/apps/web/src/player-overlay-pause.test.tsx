// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlayerOverlay } from "./player-overlay.tsx";
import { fullShownForMs } from "./player-overlay-state.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { movedTheMouse, playingVideo, press } from "./test-overlay.ts";
import { withServices } from "./test-services.tsx";

// D701 (the owner, 2026-12-13): a pause shows no overlay, a brief mark over the picture instead;
// what shows the overlay pauses nothing; the overlay hides on its time while playing, never paused (R54); and a
// mouse shows it only over the frame it is drawn over.
describe("the full-screen overlay and a pause (D701)", () => {
  let mounted: Mounted | undefined;
  let pageNowMs = 0;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Draws the overlay over video in a stage beside a page's bar, hidden, at pageNowMs 0. */
  async function drawn(video: HTMLVideoElement): Promise<void> {
    pageNowMs = 0;
    vi.spyOn(performance, "now").mockImplementation(() => pageNowMs);
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <div>
          <nav className="page-bar">The page's bar</nav>
          <div className="film-player__stage">
            <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </div>
        </div>,
      ),
    );
    mounted.container.querySelector(".film-player__stage")?.prepend(video);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    press("back");
  }

  function shown(): string | null | undefined {
    return mounted?.container.querySelector(".player-overlay")?.getAttribute("data-shown");
  }

  function mark(): Element | null | undefined {
    return mounted?.container.querySelector(".pause-mark");
  }

  /** A mouse's click on target. */
  function clicked(target: Element): void {
    act(() => {
      target.dispatchEvent(
        new PointerEvent("click", { bubbles: true, detail: 1, pointerType: "mouse" }),
      );
    });
  }

  /** A finger's tap on target, with the click it makes. */
  function tapped(target: Element): void {
    const touch = { bubbles: true, pointerType: "touch", pointerId: 1, clientX: 5, clientY: 5 };
    act(() => {
      target.dispatchEvent(new PointerEvent("pointerdown", touch));
      target.dispatchEvent(new PointerEvent("pointerup", touch));
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    });
  }

  /** Lets the page's clock reach nowMonoMs, the overlay looking at its time on the way. */
  function at(nowMonoMs: number): void {
    pageNowMs = nowMonoMs;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }

  // D701 §5, the owner, 2026-12-13: "If it's on the periphery, outside of the video frame the
  // overlay sits on top of, we don't trigger."
  it("shows at a mouse's move over the frame it is drawn over, and not at one beside it (D701 §5)", async () => {
    await drawn(playingVideo());
    movedTheMouse(mounted?.container.querySelector(".page-bar") ?? document.body);
    expect(shown()).toBe("hidden");
    movedTheMouse(mounted?.container.querySelector("video") ?? document.body);
    expect(shown()).toBe("full");
  });

  it("shows at a mouse's click on the frame it is drawn over, and not at one beside it (D712 §1)", async () => {
    await drawn(playingVideo());
    clicked(mounted?.container.querySelector(".page-bar") ?? document.body);
    expect(shown()).toBe("hidden");
    clicked(mounted?.container.querySelector(".film-player__stage") ?? document.body);
    expect(shown()).toBe("full");
  });

  it("shows nothing at a finger's tap beside the frame it is drawn over (D712 §1)", async () => {
    await drawn(playingVideo());
    tapped(mounted?.container.querySelector(".page-bar") ?? document.body);
    expect(shown()).toBe("hidden");
  });

  it("shows at OK and at an arrow wherever focus is on the page (D712 §2)", async () => {
    await drawn(playingVideo());
    const bar = mounted?.container.querySelector(".page-bar") ?? document.body;
    press("select", bar);
    expect(shown()).toBe("full");
  });

  it("pauses nothing as OK, an arrow or a mouse's move shows it (D701 §1)", async () => {
    const video = playingVideo();
    await drawn(video);
    expect(press("select")).toBe(true);
    expect(shown()).toBe("full");
    press("back");
    press("up");
    expect(shown()).toBe("full");
    press("back");
    movedTheMouse(mounted?.container.querySelector("video") ?? document.body);
    expect(shown()).toBe("full");
    expect(video.paused).toBe(false);
    expect(mark()).toBeNull();
  });

  // R54 (D753 §1) strikes D701 §3, by which it hid on its time while the film was paused too.
  it("stays while the film is paused, and hides on its time once it plays again (R54)", async () => {
    const video = playingVideo();
    await drawn(video);
    press("select");
    act(() => {
      video.pause();
    });
    at(fullShownForMs * 3);
    expect(shown()).toBe("full");
    expect(video.paused).toBe(true);
    act(() => {
      void video.play();
    });
    at(fullShownForMs * 3 + fullShownForMs - 100);
    expect(shown()).toBe("full");
    at(fullShownForMs * 4 + 100);
    expect(shown()).toBe("hidden");
  });

  // The owner, 2026-12-13: "The pause pill should show even with the overlay present".
  it("marks a pause made while all of it shows too (D701 §2)", async () => {
    const video = playingVideo();
    await drawn(video);
    press("select");
    press("select"); // OK on the scrub bar pauses
    expect(video.paused).toBe(true);
    expect(shown()).toBe("full");
    expect(mark()).not.toBeNull();
  });

  it("marks a pause made by another device, the overlay hidden, its word said and unseen (D701 §2)", async () => {
    const video = playingVideo();
    await drawn(video);
    act(() => {
      video.pause(); // a Watch Together host's, or the cast's sender
    });
    expect(shown()).toBe("hidden");
    // No word shows: "Paused" is the said words alone, the icon all there is to see.
    expect(mark()?.querySelector("output > .pause-mark__said")?.textContent).toBe("Paused");
    expect(mark()?.querySelector("output > svg")).not.toBeNull();
    expect(mark()?.querySelector(".pill__words")).toBeNull();
    expect(mark()?.querySelector("output")).not.toBeNull(); // said, as the Pill says it
  });
});
