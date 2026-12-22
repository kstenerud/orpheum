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

/** What the time under the timeline says of when the film ends, shown on hover or focus. */
function hoverOf(): string | null {
  return mounted?.container.querySelector(".timeline__ends")?.textContent ?? null;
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

describe("the time under the overlay's timeline (R52)", () => {
  it("says when the film ends on hover, in the person's chosen language, not the browser's (the code audit of 2026-11-21, finding 9)", async () => {
    await i18n.changeLanguage("ar-EG");
    mounted = await mount(<TargetTimeline target={filmAt(3_540_000)} timesClassName="x" />);
    expect(hoverOf()).toContain("Ends:");
    expect(hoverOf()).toMatch(/[٠-٩]/u); // the chosen language's digits, where the browser's are 0-9
  });

  it("says a paused film's end later as the clock moves on under it", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(2026, 0, 1, 20, 0, 0));
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(hoverOf()).toContain("9:00");
    vi.setSystemTime(new Date(2026, 0, 1, 20, 20, 0));
    act(() => {
      vi.advanceTimersByTime(endsAtSaidEveryMs);
    });
    expect(hoverOf()).toContain("9:20");
  });

  it("says no end while the film's length is not known", async () => {
    mounted = await mount(<TargetTimeline target={filmAt(0, 0)} timesClassName="x" />);
    expect(hoverOf()).toBeNull();
  });
});

describe("when the film ends, by the device (R52, R42)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is written under the times, where a television, having no hover, shows it at the slider's focus", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(mounted.container.querySelector(".timeline__ends")?.textContent).toMatch(/^Ends: /u);
  });

  it("is written for a pointer that rests, as no title on the times, which let the pointer through, would show", async () => {
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(mounted.container.querySelector(".timeline__ends")?.textContent).toMatch(/^Ends: /u);
    expect(
      mounted.container.querySelector(".timeline__times--under")?.getAttribute("title"),
    ).toBeNull();
  });

  it("is not written for a finger, which neither rests nor, on a phone, is told the end (R42)", async () => {
    heldByAFinger();
    mounted = await mount(<TargetTimeline target={filmAt(0)} timesClassName="x" />);
    expect(mounted.container.querySelector(".timeline__ends")).toBeNull();
  });
});
