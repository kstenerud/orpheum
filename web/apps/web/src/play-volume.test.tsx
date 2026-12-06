// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, Profiler } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resumes } from "./router.ts";
import { forgetFilmVolumeRead, setFilmVolume } from "./film-volume.ts";
import { Play } from "./play.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.localStorage.clear();
  forgetFilmVolumeRead();
});

/** File fileId's Play page, played alone, in no session and cast to nothing; its video. */
async function videoOfFilePlayedAlone(fileId: number): Promise<HTMLVideoElement> {
  const services = servedBy({
    "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
    [`GET /files/${String(fileId)}/waits`]: [200, {}],
    [`GET /files/${String(fileId)}/up-next`]: [200, {}],
    [`GET /files/${String(fileId)}/trickplay`]: [404, {}],
    "POST /playback/t/report": [204, null],
    "PUT /playback/t/wants": [204, null],
    "DELETE /playback/t": [204, null],
  });
  services.session.signIn("token", { deviceId: 5 });
  services.navigation.go({ screen: "play", fileId, start: resumes });
  mounted = await mount(withServices(<Play fileId={fileId} start={resumes} />, services));
  const shown = mounted;
  await settleUntil(() => shown.container.querySelector("video") !== null);
  const video = shown.container.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  return video;
}

describe("the volume a film plays at, alone (the owner, 2026-11-26)", () => {
  it("is the device's, which the film before was turned down to, not full again", async () => {
    setFilmVolume(0.3);
    const first = await videoOfFilePlayedAlone(2);
    expect(first.volume).toBe(0.3);
    first.volume = 0.6; // turned up at the player's own slider
    act(() => {
      first.dispatchEvent(new Event("volumechange"));
    });
    mounted?.unmount();
    const next = await videoOfFilePlayedAlone(4);
    expect(next.volume).toBe(0.6);
  });
});

describe("the video, handed up to the page that follows it (the UI audit of 2026-11-28)", () => {
  // The page is handed its video as the video is placed, in the commit that draws it (play.tsx's
  // UnderTheVideo), so no painted frame has the page without it: the film's volume, which the page
  // sets on its video, is already the device's in the microtasks after that commit, before any paint.
  // Mounted outside act(), which would run every effect before anything is seen. Handed up by a
  // passive effect, as it was, this held only while another update in the same commit made React
  // run the passive effects early.
  it("is the page's before the frame that first draws it is painted", async () => {
    setFilmVolume(0.3);
    const services = servedBy({
      "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "POST /playback/t/report": [204, null],
      "PUT /playback/t/wants": [204, null],
      "DELETE /playback/t": [204, null],
    });
    services.session.signIn("token", { deviceId: 5 });
    services.navigation.go({ screen: "play", fileId: 2, start: resumes });
    const volumesAsFirstSeen: number[] = [];
    const container = document.createElement("div");
    document.body.append(container);
    // Told as each commit ends; the frame it drew is painted no sooner than the microtasks after it.
    const onCommit = (): void => {
      const video = container.querySelector("video");
      if (video !== null && volumesAsFirstSeen.length === 0) {
        volumesAsFirstSeen.push(Number.NaN);
        queueMicrotask(() => {
          volumesAsFirstSeen[0] = video.volume;
        });
      }
    };
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    const root = createRoot(container);
    try {
      root.render(
        <Profiler id="play" onRender={onCommit}>
          {withServices(<Play fileId={2} start={resumes} />, services)}
        </Profiler>,
      );
      await vi.waitFor(() => {
        expect(volumesAsFirstSeen).toHaveLength(1);
        expect(volumesAsFirstSeen[0]).not.toBeNaN();
      });
    } finally {
      root.unmount();
      container.remove();
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }
    expect(volumesAsFirstSeen).toEqual([0.3]);
  });
});
