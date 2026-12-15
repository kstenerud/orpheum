// SPDX-License-Identifier: MPL-2.0

// The bar of what plays elsewhere as a real browser lays it out (D722 §6, now-playing.css): the
// tests of what it says draw it with no layout, and only a browser shows whether its buttons and its
// timeline fit inside it.

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { LiveProvider } from "./live.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { cast, filmReads, sending, welcome } from "./test-castee.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

describe("the bar of what plays elsewhere, laid out (D722 §6)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  /** The wide bar in the frame's place for it, a cast on and its session welcomed. */
  async function castingBar(): Promise<HTMLElement> {
    const services = servedBy(
      {
        "GET /me/casts": [200, { casts: [cast] }],
        "GET /me/devices": [200, { devices: [] }],
        ...filmReads,
      },
      [],
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <div className="app-shell--rail">
          <LiveProvider>
            <CastsKeptOnEveryPage />
            <NowPlayingPlace form="rail" />
          </LiveProvider>
        </div>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    const { container } = mounted;
    await sockets.live.accept();
    await sockets.live.say({ type: "devices", deviceIds: [1, 2] });
    await sockets.live.say({ type: "sending", sending });
    await settleUntil(() => container.querySelector(".now-playing") !== null);
    await sockets.session.accept();
    await sockets.session.say(welcome);
    await settleUntil(() => container.querySelector(".now-playing input[type=range]") !== null);
    const bar = container.querySelector<HTMLElement>(".now-playing");
    if (bar === null) {
      throw new Error("no bar drawn");
    }
    return bar;
  }

  // Staging, 2026-12-15, a desktop's Chromium: the buttons and the timeline under them stood 100 px
  // tall in a bar of 80, the timeline's lower half and its times cut off at the window's foot.
  it("holds its buttons, its timeline and the film's poster whole, none past its edges", async () => {
    await page.viewport(1280, 800);
    const bar = await castingBar();
    const box = bar.getBoundingClientRect();
    expect(box.bottom).toBe(800);
    const parts = [
      ...bar.querySelectorAll<HTMLElement>(
        ".icon-button, input[type=range], .timeline, .now-playing__thumb, .now-playing__sign",
      ),
    ];
    expect(parts.length).toBeGreaterThanOrEqual(6);
    for (const part of parts) {
      const at = part.getBoundingClientRect();
      expect(at.height, part.className).toBeGreaterThan(0);
      expect(at.top, part.className).toBeGreaterThanOrEqual(box.top);
      expect(at.bottom, part.className).toBeLessThanOrEqual(box.bottom);
    }
  });
});
