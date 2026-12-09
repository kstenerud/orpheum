// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { FrameTimingNote } from "./frame-timing-note.tsx";
import { framesTimed } from "./frame-timing.ts";
import { click, mount, type Mounted } from "./test-dom.tsx";

/** A playing video, and the handing of its next frame, index, as its browser would say of it. */
function framedVideo(): {
  readonly video: HTMLVideoElement;
  readonly show: (index: number) => void;
} {
  let next: VideoFrameRequestCallback | undefined;
  const video = document.createElement("video");
  Object.defineProperty(video, "paused", { value: false });
  Object.defineProperty(video, "seeking", { value: false });
  Object.defineProperty(video, "requestVideoFrameCallback", {
    value: (callback: VideoFrameRequestCallback): number => {
      next = callback;
      return 1;
    },
  });
  return {
    video,
    show: (index) => {
      const nowMs = 1000 + index * 40;
      video.currentTime = index * 0.04 + 0.48;
      const callback = next;
      next = undefined;
      callback?.(nowMs, {
        expectedDisplayTime: nowMs + 20,
        presentationTime: nowMs + 4,
        mediaTime: index * 0.04,
        presentedFrames: 1,
        width: 1280,
        height: 720,
      });
    },
  };
}

/** The note under a page that draws again at each press of its button, as a player's does. */
function RedrawnPage(props: { readonly video: HTMLVideoElement }): React.JSX.Element {
  const [draws, setDraws] = useState(0);
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setDraws(draws + 1);
        }}
      >
        {draws}
      </button>
      <FrameTimingNote video={props.video} />
    </div>
  );
}

describe("the line saying how late a video's picture is", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("times one unbroken sample while its page draws again mid-sample", async () => {
    const { video, show } = framedVideo();
    mounted = await mount(<RedrawnPage video={video} />);
    const note = (): string => mounted?.container.querySelector("p")?.textContent ?? "";
    const waiting = note();
    const showFrames = (from: number, to: number): void => {
      act(() => {
        for (let index = from; index < to; index += 1) {
          show(index);
        }
      });
    };
    showFrames(0, framesTimed / 2);
    await click(mounted.container.querySelector("button"));
    showFrames(framesTimed / 2, framesTimed);
    expect(note()).not.toBe(waiting);
    expect(note()).toContain("500");
  });
});
