// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { airPlayHere } from "./airplay-here.ts";
import { Play } from "./play.tsx";
import { resumes } from "./router.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

const onLadder = {
  url: "/api/v1/bytes/media/chunks/t/master.m3u8",
  startBitRateKbps: 1_896,
  qualityKbps: 1200,
  height: 480,
  isBelowTheLowest: false,
  isStartHeldByNodeSpeed: false,
  soundCarriedGainDb: 0,
  isReady: true,
  filmPictureKbps: 4000,
  linkSharePercent: 70,
  steadiness: 0,
};

describe("the Play page's film on its ladder, in Safari (D473)", () => {
  let mounted: Mounted | undefined;

  beforeEach(() => {
    // Safari's AirPlay, as the page finds it.
    vi.stubGlobal("WebKitPlaybackTargetAvailabilityEvent", Event);
    Object.defineProperty(HTMLMediaElement.prototype, "webkitShowPlaybackTargetPicker", {
      value: () => undefined,
      configurable: true,
    });
  });

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLMediaElement.prototype, "webkitShowPlaybackTargetPicker");
  });

  it("is offered to AirPlay, for Cast's menu to reach, though the player's controls are the app's own", async () => {
    // The lead's walk on an iPhone, 2026-11-29: Cast's menu offered no AirPlay on any film, since the
    // page's player has none of the browser's controls (D369 §2) and AirPlay was the player's "with
    // controls" alone, which only a test composed.
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({
          "POST /playback": [200, directDecision({ onLadder })],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/availability": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "POST /playback/t/report": [200, {}],
        }),
      ),
    );
    expect(airPlayHere()?.mediaToken).toBe("t");
  });
});
