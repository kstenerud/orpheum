// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { drawPageCaption, type CaptionLook } from "./page-caption.ts";
import { nthLineKey, simpleLineKey, type SimpleLine } from "./subtitle-styling.ts";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** A video on the page whose box and picture are both 1000 by 500. */
function sizedVideoOnPage(): HTMLVideoElement {
  const video = document.createElement("video");
  document.body.append(video);
  for (const [name, value] of Object.entries({
    clientWidth: 1000,
    clientHeight: 500,
    videoWidth: 1000,
    videoHeight: 500,
  })) {
    Object.defineProperty(video, name, { value });
  }
  return video;
}

/** A cue of "sign", a second long from startTime, as a <track> loads it. */
function signFrom(startTime: number): object {
  return {
    getCueAsHTML: () => {
      const parts = document.createDocumentFragment();
      parts.append("sign");
      return parts;
    },
    text: "sign",
    startTime,
    endTime: startTime + 1,
  };
}

/** A line placed by its top left at a share of the picture's width, a fifth of the way down. */
function placedAcross(x: number): SimpleLine {
  return { kind: "drawn", at: { x, y: 0.2, alignment: 7 }, shown: undefined };
}

describe("cues of the same words and length (the owner, 2026-12-13)", () => {
  it("are each drawn at their own line's place, by their order among the track's cues", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    const key = simpleLineKey(100, "sign");
    const look: CaptionLook = {
      className: "test-caption",
      simple: new Map([
        [key, placedAcross(0.1)],
        [nthLineKey(key, 1), placedAcross(0.3)],
        [nthLineKey(key, 2), placedAcross(0.5)],
      ]),
    };
    const cues = [signFrom(1), signFrom(2), signFrom(3)];
    const track = Object.assign(new EventTarget(), { activeCues: null as object[] | null, cues });
    const video = sizedVideoOnPage();
    drawPageCaption(video, track, look);
    const leftOfTheOneShown = (cue: object | undefined): number => {
      // The video stands at the start of the cue shown, as the browser shows it then (D708).
      const startTime: unknown = cue === undefined ? 0 : Reflect.get(cue, "startTime");
      Object.defineProperty(video, "currentTime", { value: startTime, configurable: true });
      track.activeCues = cue === undefined ? [] : [cue];
      track.dispatchEvent(new Event("cuechange"));
      const [line] = document.querySelectorAll<HTMLElement>(".test-caption--placed");
      return Number.parseFloat(line?.style.left ?? "");
    };
    expect(cues.map(leftOfTheOneShown)).toEqual([100, 300, 500]);
  });
});
