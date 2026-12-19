// SPDX-License-Identifier: MPL-2.0

// The bar of what plays elsewhere as a real browser lays it out (D722 §6, now-playing.css): the
// tests of what it says draw it with no layout, and only a browser shows whether its buttons and its
// timeline fit inside it.

import "./tokens.css";
import "./base.css";
import "./i18n.ts";
import "./app-shell.css";
import "./browse.css";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { LiveProvider } from "./live.tsx";
import { shellClassOf } from "./navigation-places.ts";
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

  /**
   * The bar in the frame's place for it, the frame in form with an alphabet rail in its page, a
   * cast on and its session welcomed.
   */
  async function castingBar(form: "rail" | "tabs" = "rail"): Promise<HTMLElement> {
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
        <div className={shellClassOf[form]}>
          <main className="app-shell__main">
            <ol className="alphabet-rail" />
          </main>
          <LiveProvider>
            <CastsKeptOnEveryPage />
            <NowPlayingPlace form={form} hasLastPlayed={false} />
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
    await settleUntil(
      () => container.querySelector(".now-playing :is(input[type=range], progress)") !== null,
    );
    const bar = container.querySelector<HTMLElement>(".now-playing");
    if (bar === null) {
      throw new Error("no bar drawn");
    }
    return bar;
  }

  // Staging, 2026-12-15, a desktop's Chromium: the buttons and the timeline under them stood 100 px
  // tall in a bar of 80, the timeline's lower half and its times cut off at the window's foot.
  it("holds its buttons, its line of how far and the film's poster whole, none past its edges (D740's slice 7)", async () => {
    await page.viewport(1280, 800);
    const bar = await castingBar();
    const box = bar.getBoundingClientRect();
    expect(box.bottom).toBe(800);
    const parts = [
      ...bar.querySelectorAll<HTMLElement>(
        ".icon-button, progress, .now-playing__thumb, .now-playing__open, .session-chip",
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

  // Staging, 2026-12-15, the Pixel 3a's Chrome: with a cast on, the alphabet's W, X and Y stood
  // under the bar, out of sight and out of a finger's reach.
  it.each([
    ["rail", 1280, 800],
    ["tabs", 392, 675],
  ] as const)("leaves the alphabet rail ending above it, the frame in %s", async (form, w, h) => {
    await page.viewport(w, h);
    const bar = await castingBar(form);
    const alphabet = document.querySelector<HTMLElement>(".alphabet-rail");
    expect(alphabet?.getBoundingClientRect().height).toBeGreaterThan(200);
    expect(alphabet?.getBoundingClientRect().bottom).toBeLessThan(bar.getBoundingClientRect().top);
  });
});
