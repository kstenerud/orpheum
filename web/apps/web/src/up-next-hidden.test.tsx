// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UpNext } from "./around-file.ts";
import { forgetAutoplays } from "./still-watching-run.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { hideTheDocument } from "./test-hidden.ts";
import { testServices, withServices } from "./test-services.tsx";
import { UpNextOffer } from "./up-next.tsx";
import { upNextCountdownMs } from "./up-next-offer.ts";

/** The next episode, the third of season 1, which plays file 4. */
const third: UpNext = {
  episode: {
    itemId: 23,
    name: "Third",
    groupNumber: 1,
    numberInGroup: 3,
    fileId: 4,
    isPartway: false,
  },
  ordering: "aired",
};

/** A film of 1200 s that has played to its end, its end told. */
function endedVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperties(video, {
    currentTime: { get: () => 1200 },
    duration: { get: () => 1200 },
    ended: { get: () => true },
  });
  return video;
}

/** Hides the document, as hideTheDocument does, its listeners heard in act; returns the showing. */
function hide(): () => void {
  let showing: () => void = () => undefined;
  act(() => {
    showing = hideTheDocument();
  });
  return showing;
}

/** Shows the document again, telling its listeners. */
function showAgain(show: () => void): void {
  show();
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("Up next in a hidden tab (D341 §3)", () => {
  let mounted: Mounted | undefined;
  let show: (() => void) | undefined;
  let played = 0;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    played = 0;
    forgetAutoplays();
  });

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    show?.();
    show = undefined;
    vi.useRealTimers();
  });

  /** Offers the next episode with autoplay on, over video; returns the page. */
  async function offerOver(video: HTMLVideoElement): Promise<HTMLElement> {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <UpNextOffer
          upNext={third}
          isAutoplayOn
          videoRef={videoRef}
          onPlay={() => {
            played += 1;
          }}
        />,
        testServices(),
      ),
    );
    act(() => {
      video.dispatchEvent(new Event("ended"));
    });
    return mounted.container;
  }

  function waitMs(ms: number): void {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  it("pauses its count while the tab is hidden, and runs on from where it stood as it shows", async () => {
    const page = await offerOver(endedVideo());
    expect(page.textContent).toContain("Plays in 10 s");
    waitMs(3000);
    expect(page.textContent).toContain("Plays in 7 s");
    show = hide();
    waitMs(10 * 60_000);
    expect(played).toBe(0);
    expect(page.textContent).toContain("Plays in 7 s");
    showAgain(show);
    show = undefined;
    waitMs(6000);
    expect(page.textContent).toContain("Plays in 1 s");
    expect(played).toBe(0);
    waitMs(1000);
    expect(played).toBe(1);
  });

  it("does not start the next where the film ends in a hidden tab, until it shows", async () => {
    show = hide();
    const page = await offerOver(endedVideo());
    waitMs(10 * upNextCountdownMs);
    expect(played).toBe(0);
    expect(page.textContent).toContain("Plays in 10 s");
    showAgain(show);
    show = undefined;
    waitMs(upNextCountdownMs);
    expect(played).toBe(1);
  });

  /** Puts video in picture-in-picture, as the browser does, or takes it out (undefined). */
  function showInPictureInPicture(video: HTMLVideoElement | undefined): void {
    if (video === undefined) {
      Reflect.deleteProperty(document, "pictureInPictureElement");
      return;
    }
    Object.defineProperty(document, "pictureInPictureElement", {
      value: video,
      configurable: true,
    });
  }

  it("counts down and plays where the film plays on hidden in picture-in-picture", async () => {
    const video = endedVideo();
    showInPictureInPicture(video);
    try {
      show = hide();
      await offerOver(video);
      waitMs(upNextCountdownMs);
      expect(played).toBe(1);
    } finally {
      showInPictureInPicture(undefined);
    }
  });

  it("stands as picture-in-picture closes in a hidden tab, nothing of the player left", async () => {
    const video = endedVideo();
    showInPictureInPicture(video);
    try {
      show = hide();
      const page = await offerOver(video);
      waitMs(3000);
      expect(page.textContent).toContain("Plays in 7 s");
      showInPictureInPicture(undefined);
      act(() => {
        video.dispatchEvent(new Event("leavepictureinpicture"));
      });
      waitMs(10 * upNextCountdownMs);
      expect(played).toBe(0);
      expect(page.textContent).toContain("Plays in 7 s");
    } finally {
      showInPictureInPicture(undefined);
    }
  });
});
