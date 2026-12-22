// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useSeekAhead } from "./seek-ahead.ts";
import { enter, fire, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { clockText } from "./date-time-text.ts";
import { Timeline } from "./timeline.tsx";
import type { ScrubPictures } from "@orpheum/sdk/trickplay";

/**
 * A 10-minute film's pictures every 10 s, 60 of them, 4 × 5 to a sheet of 160 × 90 px pictures:
 * sheets 0 and 2 made, sheet 1, of 3:20 to 6:40, not yet.
 */
const pictures: ScrubPictures = {
  intervalMs: 10_000,
  pictureWidth: 160,
  pictureHeight: 90,
  columns: 4,
  rows: 5,
  pictureCount: 60,
  sheets: [
    { index: 0, url: "/api/v1/bytes/trickplay/1/a.webp" },
    { index: 2, url: "/api/v1/bytes/trickplay/1/c.webp" },
  ],
};

/**
 * A timeline whose seeks wait for its moves to rest restMs, as a remote's (session-remote.tsx), its
 * film standing at the start.
 */
function RestingTimeline(props: {
  readonly restMs: number;
  readonly onSeek: (positionMs: number) => void;
}): React.JSX.Element {
  const { ahead } = useSeekAhead(props.onSeek);
  return (
    <Timeline
      label="Where"
      positionMs={ahead.shownMs(0)}
      durationMs={600_000}
      onSeek={(positionMs) => {
        ahead.aim(positionMs, props.restMs);
      }}
    />
  );
}

/** The timeline of the 10-minute film with pictures, whose seeks the film makes at once. */
function SeekingTimeline(): React.JSX.Element {
  const [positionMs, setPositionMs] = useState(0);
  return (
    <Timeline
      label="Where"
      positionMs={positionMs}
      durationMs={600_000}
      pictures={pictures}
      onSeek={setPositionMs}
    />
  );
}

/** A touch event at clientX, as Safari on an iPhone sends: the test DOM has no Touch to make one with. */
function touchAt(type: "touchstart" | "touchmove", clientX: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", { value: [{ clientX }] });
  return event;
}

/** A pointer's event at clientX, of a mouse or a finger, leaving for nothing where it leaves. */
function pointerAt(
  type: "pointermove" | "pointerout",
  clientX: number,
  pointerType: string,
): Event {
  return new PointerEvent(type, { bubbles: true, clientX, pointerType, relatedTarget: null });
}

/** Moves a range to value as a drag does: its value set, then its input event. */
async function dragTo(range: HTMLInputElement, value: number): Promise<void> {
  await enter(range, String(value));
}

/**
 * Drags the slider to value at once, waiting for nothing: two such drags fall well inside a settle,
 * where dragTo's wait for the page to go quiet took longer than the rest on a loaded machine and the
 * seek came between them (a flaky make check, 2026-10-27).
 */
function dragNow(range: HTMLInputElement, value: number): void {
  act(() => {
    Reflect.set(HTMLInputElement.prototype, "value", String(value), range);
    range.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a film's timeline (D369 §1)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
  });

  /** The timeline drawn, and its slider. */
  async function drawn(element: React.JSX.Element): Promise<HTMLInputElement> {
    mounted = await mount(element);
    const range = mounted.container.querySelector<HTMLInputElement>('input[type="range"]');
    if (range === null) {
      throw new Error("no slider");
    }
    return range;
  }

  it("is a slider in milliseconds, named, saying where the film stands and its length", async () => {
    const range = await drawn(
      <Timeline label="Where" positionMs={61_000} durationMs={600_000} onSeek={() => undefined} />,
    );
    expect(range.max).toBe("600000");
    expect(range.value).toBe("61000");
    expect(range.getAttribute("aria-label")).toBe("Where");
    expect(range.getAttribute("aria-valuetext")).toBe("1:01");
    expect(mounted?.container.textContent).toBe("1:01 / 10:00");
    expect(range.hasAttribute("data-focus-arrows-are-commands")).toBe(false);
  });

  it("says where alone while the film's length is not known", async () => {
    await drawn(
      <Timeline label="Where" positionMs={5000} durationMs={0} onSeek={() => undefined} />,
    );
    expect(mounted?.container.textContent).toBe("0:05");
  });

  it("seeks at each move of a drag, unless told to wait for it to settle", async () => {
    const seeks: number[] = [];
    const range = await drawn(
      <Timeline
        label="Where"
        positionMs={0}
        durationMs={600_000}
        onSeek={(ms) => seeks.push(ms)}
      />,
    );
    await dragTo(range, 120_000);
    await dragTo(range, 180_000);
    expect(seeks).toEqual([120_000, 180_000]);
  });

  it("seeks once a drag has rested, as a remote's does, showing where it is meanwhile and until the film is there", async () => {
    const seeks: number[] = [];
    const range = await drawn(<RestingTimeline restMs={50} onSeek={(ms) => seeks.push(ms)} />);
    dragNow(range, 120_000);
    dragNow(range, 180_000);
    expect(seeks).toEqual([]);
    expect(mounted?.container.textContent).toBe("3:00 / 10:00");
    await settleUntil(() => seeks.length > 0);
    expect(seeks).toEqual([180_000]);
    // The film still stands at the start: the marker stays where it was sent (the owner, 2026-10-27).
    expect(mounted?.container.textContent).toBe("3:00 / 10:00");
  });

  it("moves to a touch anywhere on it, not only on its thumb, and follows the finger", async () => {
    const seeks: number[] = [];
    const range = await drawn(
      <Timeline
        label="Where"
        positionMs={0}
        durationMs={600_000}
        onSeek={(ms) => seeks.push(ms)}
      />,
    );
    range.getBoundingClientRect = () => new DOMRect(100, 0, 400, 44);
    const start = touchAt("touchstart", 200);
    await fire(range, start);
    await fire(range, touchAt("touchmove", 400));
    expect(seeks).toEqual([150_000, 450_000]);
    expect(start.defaultPrevented).toBe(true); // the page does not scroll under the finger
  });

  // The UI review's "the scrub bar's time" (the UI revamp's first wave, item 10).
  it("shows the time under a mouse's pointer above it, and not a finger's", async () => {
    const range = await drawn(
      <Timeline label="Where" positionMs={0} durationMs={600_000} onSeek={() => undefined} />,
    );
    range.getBoundingClientRect = () => new DOMRect(100, 0, 400, 44);
    const pointed = (): HTMLElement | null =>
      mounted?.container.querySelector<HTMLElement>(".timeline__pointed") ?? null;
    await fire(range, pointerAt("pointermove", 200, "mouse"));
    expect(pointed()?.textContent).toBe("2:30");
    expect(pointed()?.style.insetInlineStart).toBe("25%");
    await fire(range, pointerAt("pointermove", 400, "mouse"));
    expect(pointed()?.textContent).toBe("7:30");
    await fire(range, pointerAt("pointerout", 600, "mouse"));
    expect(pointed()).toBeNull();
    await fire(range, pointerAt("pointermove", 200, "touch"));
    expect(pointed()).toBeNull();
  });

  it("leaves its Left and Right to the player on a television", async () => {
    const range = await drawn(
      <Timeline
        label="Where"
        positionMs={0}
        durationMs={600_000}
        hasArrowsAsCommands
        onSeek={() => undefined}
      />,
    );
    expect(range.hasAttribute("data-focus-arrows-are-commands")).toBe(true);
  });

  it("says a film's times as a player does", () => {
    expect(clockText(0, "en")).toBe("0:00");
    expect(clockText(61_999, "en")).toBe("1:01");
    expect(clockText(3_725_000, "en")).toBe("1:02:05");
  });

  describe("with the film's scrub-bar pictures (trickplay.md §5)", () => {
    /** The timeline of the 10-minute film with pictures, its slider 400 px wide from x 100. */
    async function pictured(): Promise<HTMLInputElement> {
      const range = await drawn(
        <Timeline
          label="Where"
          positionMs={0}
          durationMs={600_000}
          pictures={pictures}
          onSeek={() => undefined}
        />,
      );
      range.getBoundingClientRect = () => new DOMRect(100, 0, 400, 44);
      return range;
    }
    const shown = (): HTMLElement | null =>
      mounted?.container.querySelector<HTMLElement>(".timeline__pointed") ?? null;
    const picture = (): HTMLElement | null =>
      mounted?.container.querySelector<HTMLElement>(".timeline__picture") ?? null;

    it("shows a mouse's place's picture from its sheet's cell, above its time", async () => {
      const range = await pictured();
      // 450 s: picture 45, sheet 2's sixth, its second row's second.
      await fire(range, pointerAt("pointermove", 400, "mouse"));
      expect(shown()?.textContent).toBe("7:30");
      expect(picture()?.style.backgroundImage).toContain("/api/v1/bytes/trickplay/1/c.webp");
      expect(picture()?.style.backgroundPosition).toBe("-160px -90px");
      expect(picture()?.style.width).toBe("160px");
      expect(picture()?.style.height).toBe("90px");
      expect(shown()?.style.insetInlineStart).toBe("300px");
      // 15 s: picture 1, sheet 0's second.
      await fire(range, pointerAt("pointermove", 110, "mouse"));
      expect(picture()?.style.backgroundImage).toContain("a.webp");
      expect(picture()?.style.backgroundPosition).toBe("-160px 0px");
    });

    it("keeps the picture inside the slider at the film's start and its end", async () => {
      const range = await pictured();
      await fire(range, pointerAt("pointermove", 100, "mouse"));
      expect(shown()?.style.insetInlineStart).toBe("80px");
      await fire(range, pointerAt("pointermove", 500, "mouse"));
      expect(shown()?.style.insetInlineStart).toBe("320px");
      // Past the last picture's place, the last picture: 59, sheet 2's twentieth, its last cell.
      expect(picture()?.style.backgroundPosition).toBe("-480px -360px");
    });

    it("shows the time alone where the stretch's sheet is not made, as without pictures", async () => {
      const range = await pictured();
      await fire(range, pointerAt("pointermove", 300, "mouse")); // 5:00, sheet 1
      expect(shown()?.textContent).toBe("5:00");
      expect(shown()?.style.insetInlineStart).toBe("50%");
      expect(picture()).toBeNull();
    });

    it("shows the marker's picture while a finger drags or an arrow steps it, for a while after", async () => {
      const range = await drawn(<SeekingTimeline />);
      range.getBoundingClientRect = () => new DOMRect(100, 0, 400, 44);
      const start = touchAt("touchstart", 400);
      await fire(range, start);
      expect(picture()?.style.backgroundPosition).toBe("-160px -90px");
      await settleUntil(() => picture() === null);
      await fire(range, new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      expect(shown()?.textContent).toBe("7:30");
      expect(picture()?.style.backgroundPosition).toBe("-160px -90px");
    });

    it("shows nothing above itself as a finger or an arrow moves it, with no pictures, as before", async () => {
      const range = await drawn(
        <Timeline label="Where" positionMs={0} durationMs={600_000} onSeek={() => undefined} />,
      );
      range.getBoundingClientRect = () => new DOMRect(100, 0, 400, 44);
      await fire(range, touchAt("touchstart", 400));
      await fire(range, new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      expect(shown()).toBeNull();
    });

    it("sizes the picture by the window as the mouse moves, one narrowed while the film plays", async () => {
      // Pictures made at twice the width shown, so the window's fifth decides (shownPictureWidthPx).
      const sharp: ScrubPictures = { ...pictures, pictureWidth: 320, pictureHeight: 180 };
      vi.stubGlobal("innerWidth", 1200);
      const range = await drawn(
        <Timeline
          label="Where"
          positionMs={0}
          durationMs={600_000}
          pictures={sharp}
          onSeek={() => undefined}
        />,
      );
      range.getBoundingClientRect = () => new DOMRect(100, 0, 400, 44);
      await fire(range, pointerAt("pointermove", 400, "mouse"));
      expect(picture()?.style.width).toBe("240px");
      vi.stubGlobal("innerWidth", 1000);
      await fire(range, pointerAt("pointermove", 410, "mouse"));
      expect(picture()?.style.width).toBe("200px");
    });
  });
});
