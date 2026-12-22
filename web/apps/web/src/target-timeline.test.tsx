// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { endsAtSaidEveryMs } from "./ends-at.ts";
import { i18n } from "./i18n.ts";
import type { PlayerSource } from "./playback-target.ts";
import { TargetTimeline } from "./target-timeline.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(async () => {
  vi.useRealTimers();
  mounted?.unmount();
  mounted = undefined;
  await i18n.changeLanguage("en");
});

/** A film standing positionMs into an hour's length. */
function filmAt(positionMs: number, durationMs = 3_600_000): PlayerSource {
  return {
    positionMs,
    durationMs,
    isPaused: true,
    isReady: true,
    playOrPause: () => undefined,
    seekTo: () => undefined,
  };
}

/** What the times under the timeline say of when the film ends, none where they say nothing of it. */
function endsOf(): string | null {
  return mounted?.container.querySelector(".timeline__ends")?.textContent ?? null;
}

/** The whole line of times under the timeline. */
function timesOf(): string | null {
  return mounted?.container.querySelector(".timeline__times--under")?.textContent ?? null;
}

/** That the device's pointer is a finger's, as a phone's or a tablet's is. */
function heldByAFinger(): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(pointer: coarse)",
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

/** That the browser shows something full screen, as the player's stage is in full screen. */
function inFullScreen(): void {
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => document.body,
  });
}

describe("when the film ends, by the timeline's position where no bar says it (P10)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "fullscreenElement");
  });

  it("says it in full screen in one line with the position, in the bar's wording, in the person's chosen language, not the browser's (the code audit of 2026-11-21, finding 9)", async () => {
    inFullScreen();
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(timesOf()).toMatch(/^0:00 \/ 1:00:00 · Ends /u);
    await act(async () => {
      await i18n.changeLanguage("ar-EG");
    });
    expect(endsOf()).toMatch(/[٠-٩]/u); // the chosen language's digits, where the browser's are 0-9
  });

  it("says a paused film's end later as the clock moves on under it", async () => {
    inFullScreen();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(2026, 0, 1, 20, 0, 0));
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(endsOf()).toContain("9:00");
    vi.setSystemTime(new Date(2026, 0, 1, 20, 20, 0));
    act(() => {
      vi.advanceTimersByTime(endsAtSaidEveryMs);
    });
    expect(endsOf()).toContain("9:20");
  });

  it("says no end while the film's length is not known", async () => {
    inFullScreen();
    mounted = await mount(<TargetTimeline target={filmAt(0, 0)} timesClassName="x" />);
    expect(endsOf()).toBeNull();
  });

  it("says it for a finger in full screen as for a mouse, needing no hover or focus", async () => {
    heldByAFinger();
    inFullScreen();
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(endsOf()).toMatch(/^ · Ends /u);
  });

  it("says it on a television, which draws no bar", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(endsOf()).toMatch(/^ · Ends /u);
  });

  it("says nothing of it in the window, where the bar says it, the position alone", async () => {
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(endsOf()).toBeNull();
    expect(timesOf()).toBe("0:00 / 1:00:00");
  });
});

describe("the timeline of a film whose seeks are not taken (R24)", () => {
  it("takes no seek where the target's seeks are not taken, though its page says it is not disabled, as a phone's pad does", async () => {
    const target = { ...filmAt(60_000), canSeek: false };
    mounted = await mount(<TargetTimeline target={target} isDisabled={false} />);
    expect(mounted.container.querySelector<HTMLInputElement>(".timeline__range")?.disabled).toBe(
      true,
    );
  });

  it("takes a seek where its page says it is not disabled and its seeks are taken", async () => {
    mounted = await mount(<TargetTimeline target={filmAt(60_000)} isDisabled={false} />);
    expect(mounted.container.querySelector<HTMLInputElement>(".timeline__range")?.disabled).toBe(
      false,
    );
  });
});
