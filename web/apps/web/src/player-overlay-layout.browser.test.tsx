// SPDX-License-Identifier: MPL-2.0

// The player's overlay laid out and driven as each device drives it (D538 §6; player-spec; brief-
// common's browser tests): a finger on a phone upright and on its side, whose overlay stands
// previous, the steps, play and next in the picture's middle; a mouse, the keyboard and a TV remote
// on a computer's screen and a television's. No row wraps, focus shows its ring and never lands on
// nothing as the overlay hides and shows, and the remote's arrows reach every control.

import { PlayItemContext, PlayUpwardContext } from "./play-upward.ts";
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { commandEventName, startInput } from "./input-commands.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { doubleTapWaitMs } from "./player-overlay-state.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { testServices } from "./test-services.tsx";
import { focusedName, isRingShown } from "./test-parts.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import type { Upward } from "./upward.ts";

/** An episode's place, for the overlay's way up, which draws the menus a receiver's has not. */
const episodeUpward: Upward = {
  crumbs: [{ label: "A series", to: { screen: "home" }, isIt: () => false }],
  here: "An episode",
};

/** A phone upright and on its side, held by a finger; a computer's screen and a television's. */
const phones = [
  { width: 360, height: 740 },
  { width: 740, height: 360 },
] as const;
const wide = [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;

/** The size of −10, play and +10 in a phone's centre cluster: a fingertip square and a step more. */
const centrePx = 56;
/** The fingertip square every other control keeps (--size-control). */
const controlPx = 44;
/** Play and pause's size, larger than every other button's (D555 §8). */
const playPx = 64;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.restoreAllMocks();
});

/** Makes the device's pointer a finger, as a phone's is, for what asks (pointer: coarse). */
function heldByAFinger(): void {
  const own = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = own(query);
    if (query === "(pointer: coarse)") {
      Object.defineProperty(list, "matches", { get: () => true });
    }
    return list;
  });
}

/**
 * Puts the film full screen, where alone the overlay draws its way back off a television: in a window
 * the page's own is there (D787, P4).
 */
function inFullScreen(): void {
  vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(() => document.body);
}

/** What the overlay's previous and next were pressed to do, and the film's time they may seek. */
interface Film {
  readonly moved: string[];
  readonly positionSeconds: () => number;
}

/** Draws the overlay over a film filling a screen of the size given, previous and next with it. */
async function drawnOn(
  screen: { readonly width: number; readonly height: number },
  film?: Record<string, unknown>,
): Promise<Film> {
  await page.viewport(screen.width, screen.height);
  const moved: string[] = [];
  let positionSeconds = 100;
  const video = document.createElement("video");
  Object.defineProperty(video, "paused", { get: () => true });
  Object.defineProperty(video, "duration", { get: () => 600 });
  Object.defineProperty(video, "currentTime", {
    get: () => positionSeconds,
    set: (to: number) => {
      positionSeconds = to;
    },
  });
  video.style.display = "block";
  video.style.width = "100%";
  video.style.height = "100%";
  const videoRef = createRef<HTMLVideoElement>();
  Reflect.set(videoRef, "current", video);
  mounted = await mount(
    withInputLayer(
      <PlayUpwardContext value={episodeUpward}>
        <PlayItemContext value={film === undefined ? undefined : 7}>
          <div
            className="film-player__stage"
            style={{ position: "relative", width: "100vw", height: "100vh" }}
          >
            <PlayerOverlay
              videoRef={videoRef}
              readLinkKbps={() => undefined}
              failure={undefined}
              moves={{
                previous: () => {
                  moved.push("previous");
                },
                next: () => {
                  moved.push("next");
                },
              }}
            />
          </div>
        </PlayItemContext>
      </PlayUpwardContext>,
      testServices("token", "/play/4", (request) =>
        Promise.resolve(
          film !== undefined && new URL(request.url).pathname.endsWith("/items/7")
            ? Response.json(film)
            : new Response(null, { status: 404 }),
        ),
      ),
    ),
  );
  overlay().parentElement?.prepend(video);
  return { moved, positionSeconds: () => positionSeconds };
}

function overlay(): HTMLElement {
  const found = mounted?.container.querySelector<HTMLElement>(".player-overlay");
  if (found === null || found === undefined) {
    throw new Error("no overlay drawn");
  }
  return found;
}

function button(label: string): HTMLButtonElement {
  const found = overlay().querySelector<HTMLButtonElement>(
    `:is(button, [role=button])[aria-label="${label}"]`,
  );
  if (found === null) {
    throw new Error(`no ${label} drawn`);
  }
  return found;
}

/** Shows the overlay as a mouse moved over the page does, then waits out its shield (VQ347). */
async function shown(): Promise<void> {
  for (const screenX of [5, 50]) {
    act(() => {
      (document.querySelector(".player-overlay") ?? document.body).dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerType: "mouse",
          screenX,
          screenY: 5,
        }),
      );
    });
  }
  await expect.poll(() => overlay().getAttribute("data-shown")).toBe("full");
  // eslint-disable-next-line no-restricted-syntax -- waits out the shield's hold, the product's timer
  await new Promise((done) => setTimeout(done, 600));
}

/** A finger's tap on a button, its touch and then its click, as a phone's browser sends them. */
function tapped(target: HTMLElement): void {
  const box = target.getBoundingClientRect();
  const init = {
    bubbles: true,
    pointerType: "touch",
    pointerId: 7,
    isPrimary: true,
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
  };
  act(() => {
    target.dispatchEvent(new PointerEvent("pointerdown", init));
    target.dispatchEvent(new PointerEvent("pointerup", init));
    target.click();
  });
}

/** The buttons of one of the overlay's rows, as drawn. */
function rowButtons(row: string): HTMLButtonElement[] {
  return [...overlay().querySelectorAll<HTMLButtonElement>(`${row} [role=button]`)].filter(
    (each) => each.getBoundingClientRect().width > 0,
  );
}

/** Whether every box stands centred on one line, inside the screen's width. */
function isOneRowOnScreen(boxes: readonly DOMRect[]): boolean {
  const middleOf = (box: DOMRect): number => box.top + box.height / 2;
  const middle = boxes[0] === undefined ? 0 : middleOf(boxes[0]);
  return boxes.every(
    (box) =>
      Math.abs(middleOf(box) - middle) < 2 && box.left >= 0 && box.right <= window.innerWidth,
  );
}

describe("the player's overlay on a touch phone (D538 §6, player-spec)", () => {
  for (const screen of phones) {
    const at = `${String(screen.width)}×${String(screen.height)}`;

    it(`stands previous, the steps, play and next in the picture's middle, the rest in one row, at ${at}`, async () => {
      heldByAFinger();
      await drawnOn(screen);
      await shown();
      await expect.poll(() => overlay().getAttribute("data-layout")).toBe("phone");
      const cluster = ["Previous episode", "Back 10 s", "Play", "Forward 10 s", "Next episode"].map(
        (label) => button(label).getBoundingClientRect(),
      );
      expect(isOneRowOnScreen(cluster)).toBe(true);
      const middle = (cluster[2]!.left + cluster[2]!.right) / 2;
      expect(Math.abs(middle - window.innerWidth / 2)).toBeLessThan(2);
      // Midway between the top row and the scrub bar, not the screen's middle: on its side a
      // phone's laid them over the scrub bar (the owner, 2026-11-23).
      const height = (cluster[2]!.top + cluster[2]!.bottom) / 2;
      const topRow = overlay().querySelector(".player-overlay__top")!.getBoundingClientRect();
      const scrubRow = overlay().querySelector(".player-overlay__scrub")!.getBoundingClientRect();
      expect(Math.abs(height - (topRow.bottom + scrubRow.top) / 2)).toBeLessThan(2);
      expect(cluster.slice(1, 4).map((box) => Math.round(box.width))).toEqual([
        centrePx,
        playPx,
        centrePx,
      ]);
      expect([cluster[0], cluster[4]].map((box) => Math.round(box!.width))).toEqual([
        controlPx,
        controlPx,
      ]);
      const trailing = rowButtons(".player-controls__trailing").map((each) =>
        each.getBoundingClientRect(),
      );
      expect(trailing.map((box) => Math.round(box.width))).toContain(controlPx);
      expect(isOneRowOnScreen(trailing)).toBe(true);
      expect(trailing[0]!.top).toBeGreaterThan(cluster[2]!.bottom);
    });

    it(`waits a moment on a tap of next before it moves, and makes two quick taps a seek, at ${at}`, async () => {
      heldByAFinger();
      const film = await drawnOn(screen);
      await shown();
      await expect.poll(() => overlay().getAttribute("data-layout")).toBe("phone");
      tapped(button("Next episode"));
      expect(film.moved).toEqual([]);
      await expect.poll(() => film.moved).toEqual(["next"]);
      tapped(button("Previous episode"));
      tapped(button("Previous episode"));
      // eslint-disable-next-line no-restricted-syntax -- waits out the double-tap window, the product's timer, to prove nothing more happens
      await new Promise((done) => setTimeout(done, doubleTapWaitMs * 2));
      expect(film.moved).toEqual(["next"]);
      expect(film.positionSeconds()).toBe(90);
      expect(overlay().getAttribute("data-shown")).toBe("full");
    });
  }

  it("moves at once on a mouse's click of next, on a phone too", async () => {
    heldByAFinger();
    const film = await drawnOn(phones[0]);
    await shown();
    await userEvent.click(button("Next episode"));
    expect(film.moved).toEqual(["next"]);
  });
});

/** A Fire TV stick's Silk, which says its pointer is a finger's and its page 960 × 540. */
const silk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

describe("the player's overlay on a television whose browser says a finger points (the owner, 2026-11-28)", () => {
  it("keeps every button in one row along the film's bottom, as a television's, never a phone's middle", async () => {
    heldByAFinger();
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
    await drawnOn({ width: 960, height: 540 });
    await shown();
    expect(overlay().hasAttribute("data-layout")).toBe(false);
    const boxes = rowButtons(".player-overlay__buttons").map((each) =>
      each.getBoundingClientRect(),
    );
    expect(isOneRowOnScreen(boxes)).toBe(true);
  });

  // The owner, 2026-12-22, on the test Fire TV: the times stood level with the poster's second line,
  // and "should be horizontally aligned to the poster".
  // The owner, 2026-12-22: their middles one looked low, the space under each to the track unequal.
  it("stands the times on the way back's poster's foot, their bottoms one", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
    await drawnOn(
      { width: 640, height: 360 },
      { id: 7, kind: "film", name: "Film 3", year: 2019, genres: ["Drama"], art: {} },
    );
    await shown();
    await expect.poll(() => overlay().querySelector(".player-back__poster")).not.toBeNull();
    const bottomOf = (selector: string): number => {
      const box = overlay().querySelector(selector)?.getBoundingClientRect();
      if (box === undefined || box.height === 0) {
        throw new Error(`no ${selector} drawn`);
      }
      return box.bottom;
    };
    expect(
      Math.abs(bottomOf(".player-overlay__times") - bottomOf(".player-back__poster")),
    ).toBeLessThanOrEqual(1);
  });

  it("keeps an arrow that finds nothing its way, which Silk would else move by its own search", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
    await drawnOn({ width: 960, height: 540 });
    const input = startInput({ goBack: () => false });
    const left: boolean[] = [];
    const heard = (event: KeyboardEvent): void => {
      // Read once every listener has run.
      // eslint-disable-next-line no-restricted-syntax -- reads once every listener has run: an order, not a speed
      setTimeout(() => left.push(!event.defaultPrevented), 0);
    };
    window.addEventListener("keydown", heard, true);
    try {
      await shown();
      const up = overlay().querySelector<HTMLElement>(".player-overlay__up");
      up?.focus();
      // Nothing is left of the way back at the overlay's bottom-left (D792).
      await userEvent.keyboard("{ArrowLeft}");
      expect(document.activeElement).toBe(up);
      await expect.poll(() => left).toEqual([false]);
    } finally {
      window.removeEventListener("keydown", heard, true);
      input.stop();
    }
  });
});

/** How far the focus ring reaches past what it rings (--focus-ring-room). */
const ringRoomPx = 6;

/** What in the overlay a ring around `ringed` stands over: each control and line of words it reaches. */
function coveredByTheRingOf(ringed: Element): string[] {
  const own = ringed.getBoundingClientRect();
  const stood = [...overlay().querySelectorAll<HTMLElement>("button, a, .timeline__times")].filter(
    (each) => {
      const box = each.getBoundingClientRect();
      return (
        each !== ringed &&
        !ringed.contains(each) &&
        box.width > 0 &&
        getComputedStyle(each).visibility !== "hidden" &&
        box.left < own.right + ringRoomPx &&
        box.right > own.left - ringRoomPx &&
        box.top < own.bottom + ringRoomPx &&
        box.bottom > own.top - ringRoomPx
      );
    },
  );
  return stood.map((each) => each.getAttribute("aria-label") ?? each.className);
}

describe("the focus ring on the overlay's controls (the owner, 2026-11-28)", () => {
  for (const screen of [{ width: 960, height: 540 }, ...wide]) {
    const at = `${String(screen.width)}×${String(screen.height)}`;

    it(`stands over no other control and no line of words, at ${at}`, async () => {
      inFullScreen();
      await drawnOn(screen);
      await shown();
      const ringed = [
        ...overlay().querySelectorAll<HTMLElement>(".player-overlay__up"),
        ...rowButtons(".player-overlay__buttons"),
      ];
      expect(ringed.length).toBeGreaterThan(5);
      expect(overlay().querySelector(".timeline__times")?.textContent).not.toBe("");
      for (const each of ringed) {
        expect([
          each.getAttribute("aria-label") ?? each.className,
          coveredByTheRingOf(each),
        ]).toEqual([each.getAttribute("aria-label") ?? each.className, []]);
      }
    });

    it(`keeps the way back's words as far from its ring as its arrow, at ${at}`, async () => {
      inFullScreen();
      await drawnOn(screen);
      await shown();
      const up = overlay().querySelector<HTMLElement>(".player-overlay__up");
      const words = up?.querySelector(".player-overlay__title")?.getBoundingClientRect();
      const box = up?.getBoundingClientRect();
      expect((box?.right ?? 0) - (words?.right ?? 0)).toBeGreaterThanOrEqual(8);
    });
  }
});

/** Whether what has the focus is in part (a selector). */
function isFocusIn(part: string): boolean {
  return (document.activeElement?.closest(part) ?? null) !== null;
}

/** Where what has the focus is drawn. */
function focusedBox(): DOMRect {
  return document.activeElement!.getBoundingClientRect();
}

describe("a remote's arrows over a phone's overlay, its steps and play in the picture's middle (the owner, 2026-11-28)", () => {
  // D913 §2: the way back is the overlay's in a window too, above the timeline where the row has no
  // room, so Up from the scrub bar reaches it before the middle.
  it("go where the controls are drawn: Up from the scrub bar to the way back above it and on to the middle, Down to the menus under it (D913 §2)", async () => {
    heldByAFinger();
    await drawnOn(phones[1]);
    const input = startInput({ goBack: () => false });
    try {
      await shown();
      await expect.poll(() => overlay().getAttribute("data-layout")).toBe("phone");
      const scrub = overlay().querySelector<HTMLElement>(".player-overlay__scrub input")!;
      scrub.focus();
      const scrubTop = scrub.getBoundingClientRect().top;
      await userEvent.keyboard("{ArrowDown}");
      expect(isFocusIn(".player-controls__trailing")).toBe(true);
      expect(focusedBox().top).toBeGreaterThan(scrubTop);
      scrub.focus();
      await userEvent.keyboard("{ArrowUp}");
      expect(isFocusIn(".player-overlay__up")).toBe(true);
      const backTop = focusedBox().top;
      expect(focusedBox().bottom).toBeLessThanOrEqual(scrubTop);
      await userEvent.keyboard("{ArrowUp}");
      expect(isFocusIn(".player-controls__centre")).toBe(true);
      expect(focusedBox().bottom).toBeLessThanOrEqual(backTop);
    } finally {
      input.stop();
    }
  });
});

describe("the player's overlay on a computer's screen and a television's (D538 §6)", () => {
  for (const screen of wide) {
    const at = `${String(screen.width)}×${String(screen.height)}`;

    it(`keeps every button in one row along the film's bottom at ${at}`, async () => {
      await drawnOn(screen);
      await shown();
      expect(overlay().hasAttribute("data-layout")).toBe(false);
      const boxes = rowButtons(".player-overlay__buttons").map((each) =>
        each.getBoundingClientRect(),
      );
      expect(boxes.length).toBeGreaterThan(5);
      expect(isOneRowOnScreen(boxes)).toBe(true);
    });

    it(`stands the times under the track a hair clear of its knob at ${at}`, async () => {
      await drawnOn(screen);
      await shown();
      const range = overlay().querySelector(".timeline__range")?.getBoundingClientRect();
      const times = overlay().querySelector(".player-overlay__times")?.getBoundingClientRect();
      if (range === undefined || times === undefined) {
        throw new Error("no track or times drawn");
      }
      // The knob, 16 px, centred on the track, and a hair, 4 px, under it.
      expect(times.top - (range.top + range.height / 2)).toBeGreaterThanOrEqual(8 + 4 - 0.5);
    });

    // D555 §8: on a computer and in full screen the overlay as it was, with a larger play and pause.
    it(`draws play larger than every other button of its row at ${at}`, async () => {
      await drawnOn(screen);
      await shown();
      const play = button("Play").getBoundingClientRect();
      expect([Math.round(play.width), Math.round(play.height)]).toEqual([playPx, playPx]);
      // The chips are worded pills, the bar's (R13), and no icon button.
      const others = rowButtons(".player-overlay__buttons").filter(
        (each) => each.getAttribute("aria-label") !== "Play" && !each.matches(".session-chip"),
      );
      expect(others.length).toBeGreaterThan(4);
      for (const other of others) {
        expect(Math.round(other.getBoundingClientRect().width)).toBe(controlPx);
      }
      const icon = button("Play").querySelector("svg")?.getBoundingClientRect();
      expect(Math.round(icon?.width ?? 0)).toBe(32);
    });

    it(`walks every control by the keyboard, each ringed, and focus lands on something as it hides, at ${at}`, async () => {
      await drawnOn(screen);
      await shown();
      overlay().querySelector<HTMLElement>("a[href], button, [role=button], input")?.focus();
      // The first is walked too: in a window it is the scrub bar, the way back being the page's.
      const walked = new Set<string>([String(focusedName())]);
      for (let step = 0; step < 20; step += 1) {
        await userEvent.keyboard("{Tab}");
        if (!overlay().contains(document.activeElement)) {
          break;
        }
        expect(isRingShown()).toBe(true);
        walked.add(String(focusedName()));
      }
      for (const label of ["Next episode", "Full screen", "Where the film stands"]) {
        expect(walked).toContain(label);
      }
      // Back hides it, and focus leaves what hid for the film, never for nothing (D411).
      button("Play").focus();
      act(() => {
        document.body.dispatchEvent(
          new CustomEvent(commandEventName, {
            detail: { command: "back", source: "key" },
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      expect(overlay().getAttribute("data-shown")).toBe("hidden");
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement?.tagName).toBe("VIDEO");
    });

    it(`reaches every button of its row and the scrub bar by a remote's arrows, and OK presses one, at ${at}`, async () => {
      const film = await drawnOn(screen);
      const input = startInput({ goBack: () => false });
      try {
        await shown();
        button("Play").focus();
        const reached = new Set<string>();
        const walkRow = async (): Promise<void> => {
          for (let step = 0; step < 12; step += 1) {
            await userEvent.keyboard("{ArrowLeft}");
          }
          for (let step = 0; step < 16; step += 1) {
            expect(document.activeElement).not.toBe(document.body);
            reached.add(String(focusedName()));
            await userEvent.keyboard("{ArrowRight}");
          }
        };
        await walkRow();
        const buttons = rowButtons(".player-overlay__buttons").map((each) =>
          each.getAttribute("aria-label"),
        );
        for (const label of buttons) {
          expect(reached).toContain(String(label));
        }
        await userEvent.keyboard("{ArrowUp}");
        expect(focusedName()).toBe("Where the film stands");
        expect(isRingShown()).toBe(true);
        await userEvent.keyboard("{ArrowDown}");
        expect(
          overlay().querySelector(".player-overlay__buttons")?.contains(document.activeElement),
        ).toBe(true);
        button("Next episode").focus();
        await userEvent.keyboard("{Enter}");
        expect(film.moved).toEqual(["next"]);
      } finally {
        input.stop();
      }
    });
  }
});

/** Whether no two boxes overlap. */
function isNoneOver(boxes: readonly DOMRect[]): boolean {
  return boxes.every((one, at) =>
    boxes
      .slice(at + 1)
      .every(
        (other) =>
          one.right <= other.left + 0.5 ||
          other.right <= one.left + 0.5 ||
          one.bottom <= other.top + 0.5 ||
          other.bottom <= one.top + 0.5,
      ),
  );
}

describe("the overlay's way back off a television (D787, P4, P6–P8)", () => {
  // D913 §2: no bar is drawn on a Play page, so the way back is the overlay's in a window too.
  it("draws it in a window as in full screen, no bar being drawn on a Play page (D913 §2)", async () => {
    await drawnOn({ width: 1440, height: 900 });
    await shown();
    expect(overlay().querySelector(".player-overlay__up")).not.toBeNull();
  });

  it("stands first in the buttons' row in full screen where the row has room, the transport kept at its middle", async () => {
    inFullScreen();
    await drawnOn({ width: 1440, height: 900 });
    await shown();
    await expect
      .poll(() => overlay().querySelector(".player-controls__start .player-overlay__up"))
      .not.toBeNull();
    const row = overlay().querySelector(".player-overlay__buttons")?.getBoundingClientRect();
    const centre = overlay().querySelector(".player-controls__centre")?.getBoundingClientRect();
    const middleOf = (box: DOMRect | undefined): number =>
      box === undefined ? Number.NaN : box.left + box.width / 2;
    expect(Math.abs(middleOf(centre) - middleOf(row))).toBeLessThanOrEqual(1);
    const boxes = [
      ...rowButtons(".player-overlay__buttons"),
      ...overlay().querySelectorAll<HTMLElement>(".player-overlay__up"),
    ].map((each) => each.getBoundingClientRect());
    expect(isOneRowOnScreen(boxes)).toBe(true);
    expect(isNoneOver(boxes)).toBe(true);
  });

  for (const screen of [
    { width: 780, height: 360, layout: null },
    { width: 667, height: 375, layout: "phone" },
  ]) {
    const at = `${String(screen.width)}×${String(screen.height)}`;

    it(`goes above the timeline in full screen where the row has no room, nothing over another, at ${at}`, async () => {
      inFullScreen();
      await drawnOn(screen);
      await shown();
      await expect
        .poll(() => overlay().querySelector(".player-overlay__back .player-overlay__up"))
        .not.toBeNull();
      expect(overlay().querySelector(".player-controls__start")).toBeNull();
      const up = overlay().querySelector(".player-overlay__up")?.getBoundingClientRect();
      const track = overlay()
        .querySelector(".player-overlay__scrub .timeline")
        ?.getBoundingClientRect();
      expect((up?.bottom ?? Number.NaN) <= (track?.top ?? Number.NaN) + 0.5).toBe(true);
      const row = rowButtons(".player-overlay__buttons").map((each) =>
        each.getBoundingClientRect(),
      );
      const boxes = [
        ...row,
        ...[
          ...overlay().querySelectorAll<HTMLElement>(".player-overlay__up, .player-overlay__times"),
        ].map((each) => each.getBoundingClientRect()),
      ];
      expect(isNoneOver(boxes)).toBe(true);
      expect(boxes.every((box) => box.left >= 0 && box.right <= window.innerWidth)).toBe(true);
      // One row, or a phone's: play and its steps in the picture's middle, the rest along its foot.
      expect(overlay().getAttribute("data-layout")).toBe(screen.layout);
      expect(isOneRowOnScreen(row)).toBe(screen.layout === null);
    });
  }
});
