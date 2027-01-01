// SPDX-License-Identifier: MPL-2.0

// The castee's Play page as a real browser lays it out (D548 §1, §5, §6, §8), drawn at a phone
// upright, a phone on its side, a tablet and a computer: upright, one column with the pad at the
// bottom under the offer area, the pad's buttons at their sizes, Mute pressed on the status ground;
// else the player's own overlay over the castee's picture (P20); nothing past the screen, and no ⤢
// (the owner, 2026-11-26: "Never offer the fullscreen mode button when casting").

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, catNext, pausedAt, receiverSays, welcome } from "./test-castee.tsx";
import type { Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
});

/** The parts of the castee's page, by their selectors. */
const bar = ".castee-play__top";
const offer = ".castee-play__stage";
const timeline = ".castee-play__page .phone-player__panel > .remote-pad__timeline";
const pad = ".castee-play__page .phone-player__panel > .remote-pad";
const buttons = ".castee-play__page .phone-player__panel > .remote-pad__menus";
const overlay = ".castee-play__stage > .player-overlay";
const overlayRow = `${overlay} .player-overlay__buttons`;
const picture = ".castee-play__picture";

/** The castee's Play page on film 4 in a window width × height, its receiver saying the film's level, muted. */
async function casteeAt(width: number, height: number): Promise<HTMLElement> {
  const drawn = await drawnAt(width, height);
  return drawn.mounted.container;
}

/** casteeAt's page on answers too, with the sockets a test speaks for the castee on. */
async function drawnAt(
  width: number,
  height: number,
  answers: Parameters<typeof castingRemote>[0] = {},
): Promise<Awaited<ReturnType<typeof castingRemote>>> {
  await page.viewport(width, height);
  const drawn = await castingRemote(answers, [], { remote: CasteePlay, onPlayHere: vi.fn() });
  mounted = drawn.mounted;
  await receiverSays(drawn.sockets.session, {
    delivery: "direct",
    sound: {
      audioTracks: [],
      channels: [{ channel: "film", level: 0.5, isMuted: true }],
    },
  });
  // The row is drawn, waiting, before the castee says its sound: upright, Mute pressed is the sound
  // said; over the picture, whose sound is 🔊's menu, Play taking a press is.
  const container = drawn.mounted.container;
  await expect
    .poll(() =>
      container.querySelector(overlay) === null
        ? container.querySelector(`${pad} [aria-label="Mute"]`)?.getAttribute("aria-pressed")
        : String(
            container
              .querySelector(`${overlayRow} [aria-label="Play"]`)
              ?.getAttribute("aria-disabled") !== "true",
          ),
    )
    .toBe("true");
  // The pointer a test before left where this window's timeline now is rests off it: when the film
  // ends shows under it on a mouse's hover (R52), which this page's layout is not read with.
  const slider = drawn.mounted.container.querySelector(`${timeline} input[type="range"]`);
  if (slider !== null) {
    await userEvent.unhover(slider);
  }
  return drawn;
}

/** Where part (a selector under the page) is drawn; it fails the test when there is none. */
function boxOf(container: HTMLElement, part: string): DOMRect {
  const element = container.querySelector(part);
  if (element === null) {
    throw new Error(`no ${part}`);
  }
  return element.getBoundingClientRect();
}

/** A pad button's drawn width, by its name. */
function padSize(container: HTMLElement, name: string): number {
  return boxOf(container, `${pad} [aria-label="${name}"]`).width;
}

/**
 * That every part sits inside the window, so none is scrolled to, nothing above the picture while a
 * film plays (P15), and there is no overlay nor ⤢.
 */
function expectAllInside(container: HTMLElement, width: number, height: number): void {
  expect(container.querySelector(bar)).toBeNull();
  for (const part of [offer, timeline, pad, buttons]) {
    const box = boxOf(container, part);
    expect(box.left, part).toBeGreaterThanOrEqual(0);
    expect(box.right, part).toBeLessThanOrEqual(width + 0.5);
    expect(box.bottom, part).toBeLessThanOrEqual(height + 0.5);
  }
  expect(container.querySelector(".player-overlay")).toBeNull();
  expect(container.querySelector('[aria-label="Full screen"]')).toBeNull();
}

/** That nothing scrolls: the menus' bottom is in the window, and the card is 9rem tall or more. */
function expectFits(container: HTMLElement, height: number): void {
  expect(boxOf(container, buttons).bottom).toBeLessThanOrEqual(height + 0.5);
  expect(boxOf(container, offer).height).toBeGreaterThanOrEqual(144 - 0.5);
}

/** That the offer area, or the part of it given, is drawn 16:9. */
function expectSixteenByNine(container: HTMLElement, part = offer): void {
  const box = boxOf(container, part);
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
}

/**
 * That the stage is the window's whole, as the player's is in a window (play.css, D774 §9), square,
 * and the castee's picture 16:9 in its middle, as large as the window lets it, the overlay's row at
 * the window's foot: before, the stage was a rounded card inside the page's margins, the overlay's
 * row lying over the card's foot (the owner, 2027-01-01).
 */
function expectStageIsTheWindow(container: HTMLElement, width: number, height: number): void {
  const stage = boxOf(container, offer);
  expect([stage.left, stage.top, stage.right, stage.bottom]).toEqual([0, 0, width, height]);
  const stageElement = container.querySelector(offer);
  expect(stageElement === null ? "" : getComputedStyle(stageElement).borderRadius).toBe("0px");
  expectSixteenByNine(container, picture);
  const drawn = boxOf(container, picture);
  expect(Math.max(drawn.width - width, drawn.height - height)).toBeCloseTo(0, 0);
  expect(Math.abs(drawn.left - (width - drawn.right))).toBeLessThan(1);
  expect(Math.abs(drawn.top - (height - drawn.bottom))).toBeLessThan(1);
  expect(height - boxOf(container, overlayRow).bottom).toBeLessThan(48);
}

/** A pad button's icon's colour, by its name: the pad's buttons are bare icons (R43). */
function inkOf(container: HTMLElement, name: string): string {
  const button = container.querySelector(`${pad} [aria-label="${name}"]`);
  return button === null ? "" : getComputedStyle(button).color;
}

/** The buttons' row's buttons as drawn, in their order. */
function rowButtonsOf(container: HTMLElement): HTMLElement[] {
  return [
    ...container.querySelectorAll<HTMLElement>(`${buttons} :is([role=button], button)`),
  ].filter((button) => button.getBoundingClientRect().width > 0);
}

/**
 * The overlay's row's buttons as drawn, where they are; within, a selector of a part of the row and
 * a space, the buttons of that part alone.
 */
function overlayButtonsOf(container: HTMLElement, within = ""): DOMRect[] {
  return [
    ...container.querySelectorAll<HTMLElement>(`${overlayRow} ${within}:is([role=button], button)`),
  ]
    .map((button) => button.getBoundingClientRect())
    .filter((box) => box.width > 0);
}

/** A box's middle across. */
function middleOf(box: DOMRect): number {
  return box.left + box.width / 2;
}

/**
 * That the buttons' row stands centred under pause, within 1 px (P13): its first and last as far
 * either side, and of three the middle one under it. A menu with nothing in it is not drawn, and the
 * receiver here says no tracks, so the row holds what this receiver offers.
 */
function expectRowCentredUnderPause(container: HTMLElement): void {
  const row = rowButtonsOf(container).map((button) => middleOf(button.getBoundingClientRect()));
  expect(row.length).toBeGreaterThan(0);
  const play = middleOf(boxOf(container, `${pad} [aria-label="Play"]`));
  expect(Math.abs((row[0]! + row.at(-1)!) / 2 - play), row.join(" ")).toBeLessThan(1);
  if (row.length % 2 === 1) {
    expect(Math.abs(row[(row.length - 1) / 2]! - play)).toBeLessThan(1);
  }
}

/** Where each of the page's buttons is drawn, a line each, as the test reads that none moved. */
function buttonPlaces(container: HTMLElement): string {
  return [
    ...container.querySelectorAll<HTMLElement>(
      `${pad} :is([role=button], button), ${buttons} :is([role=button], button)`,
    ),
  ]
    .map((button) => {
      const box = button.getBoundingClientRect();
      return `${button.ariaLabel ?? ""} ${String(box.left)},${String(box.top)}`;
    })
    .join("\n");
}

/**
 * That no "Ends: ‹time›" line is drawn: the line went with ConvenienceArea's ends (R42), the end time
 * now shown under the timeline's times on hover or focus alone (R52), so the text drawn, not the text
 * held, is read. Nothing is above the picture while a film plays (P15).
 */
function expectNoEndsLine(container: HTMLElement): void {
  expect(container.querySelector(bar)).toBeNull();
  expect(container.querySelector(".convenience-area__ends")).toBeNull();
  expect(container.innerText).not.toMatch(/Ends: /u);
}

/**
 * That the time sits close under the timeline's track at its end (the owner, 2026-11-26: "directly
 * under the scrub bar on the right-hand side, right up close so that there's just enough clearance
 * for the position gadget to not overlap"): its end a step in from the slider's, its top no more than
 * 12 px under the track's middle, clear of the thumb's half of 8 px.
 */
function expectTimeCloseUnderAtItsEnd(container: HTMLElement): void {
  const range = boxOf(container, `${timeline} input[type="range"]`);
  const time = boxOf(container, `${timeline} .remote-pad__time`);
  const middle = range.top + range.height / 2;
  expect(Math.abs(time.right - (range.right - 8))).toBeLessThan(1.5);
  expect(time.left).toBeGreaterThan(range.left + range.width / 2);
  expect(time.top - middle).toBeGreaterThanOrEqual(7.5);
  expect(time.top - middle).toBeLessThanOrEqual(12);
}

describe("the castee's Play page laid out as the remote (the owner, 2026-11-26)", () => {
  it("draws no line of when the film ends under the way up, upright, on its side and on a computer (R42)", async () => {
    expectNoEndsLine(await casteeAt(390, 844));
    mounted?.unmount();
    expectNoEndsLine(await casteeAt(780, 360));
    mounted?.unmount();
    expectNoEndsLine(await casteeAt(1280, 800));
  });

  it("draws the time close under the timeline's track at its end, upright", async () => {
    expectTimeCloseUnderAtItsEnd(await casteeAt(390, 844));
    mounted?.unmount();
    expectTimeCloseUnderAtItsEnd(await casteeAt(360, 587));
  });

  it("lays a phone upright out as one column, the panel at the bottom under the offer area, Play 60 px and the others 48 px (R43), Mute pressed in the status blue", async () => {
    const upright = await casteeAt(360, 780);
    expectAllInside(upright, 360, 780);
    expectFits(upright, 780);
    expectSixteenByNine(upright);
    const offerBox = boxOf(upright, offer);
    const timelineBox = boxOf(upright, timeline);
    const padBox = boxOf(upright, pad);
    const buttonsBox = boxOf(upright, buttons);
    // The slider's room for a finger reaches over the card's foot, its track under it (the owner, 2026-11-26).
    expect(timelineBox.top + timelineBox.height / 2).toBeGreaterThanOrEqual(offerBox.bottom);
    expect(padBox.top).toBeGreaterThanOrEqual(timelineBox.bottom);
    expect(buttonsBox.top).toBeGreaterThanOrEqual(padBox.bottom);
    // The room left over goes between the picture and the panel, the panel a step and a half above
    // the page's foot and its last buttons two steps clear of it (P12).
    expect(780 - boxOf(upright, ".phone-player__panel").bottom).toBeCloseTo(12, 0);
    const lowest = Math.max(
      ...rowButtonsOf(upright).map((each) => each.getBoundingClientRect().bottom),
    );
    expect(780 - lowest).toBeCloseTo(24, 0);
    expect(buttonsBox.bottom).toBeLessThanOrEqual(780);
    expect(offerBox.top).toBeLessThan(16.5);
    expect(offerBox.left).toBeCloseTo(16, 0);
    expect(padSize(upright, "Play")).toBeCloseTo(60, 0);
    expect(padSize(upright, "Back 10 s")).toBeCloseTo(48, 0);
    expect(padSize(upright, "Volume up")).toBeCloseTo(48, 0);
    // Polled: the row waited, drawn, until the castee said its sound, and its colour eases over.
    await expect.poll(() => inkOf(upright, "Mute") === inkOf(upright, "Volume up")).toBe(false);
    expect(inkOf(upright, "Mute")).not.toBe(inkOf(upright, "Volume up"));
    expectRowCentredUnderPause(upright);
  });

  for (const [width, height, what] of [
    [780, 360, "a phone on its side"],
    [1024, 768, "a tablet"],
    [1280, 800, "a computer"],
  ] as const) {
    it(`draws the player's own overlay and its row over the castee's picture on ${what}, shown, the stage the window's whole, no panel and no ⤢ (P20)`, async () => {
      const side = await casteeAt(width, height);
      expect(side.querySelector(bar)).toBeNull();
      expect(side.querySelector(".phone-player__panel")).toBeNull();
      expect(side.querySelector(".remote-pad")).toBeNull();
      expect(side.querySelector(`${overlay}[data-shown="full"]`)).not.toBeNull();
      expect(side.querySelector('[aria-label="Full screen"]')).toBeNull();
      expectStageIsTheWindow(side, width, height);
      const stage = boxOf(side, offer);
      // The row the player draws, with the castee's fewer menus: one line inside the picture. Where
      // the pill it now carries (D913 §2) runs it past the picture's end, the overlay takes the
      // phone's layout (overlay-measure.ts), its steps and play in the picture's middle above the
      // line, the rest the line.
      const isPhone = side.querySelector(overlay)?.getAttribute("data-layout") === "phone";
      const row = overlayButtonsOf(side, isPhone ? ".player-controls__trailing " : "");
      expect(row.length).toBeGreaterThan(isPhone ? 2 : 3);
      if (isPhone) {
        expect(boxOf(side, `${overlayRow} [aria-label="Play"]`).bottom).toBeLessThan(row[0]!.top);
      }
      const middle = row[0]!.top + row[0]!.height / 2;
      for (const box of row) {
        expect(Math.abs(box.top + box.height / 2 - middle)).toBeLessThan(2);
        expect(box.left).toBeGreaterThanOrEqual(stage.left);
        expect(box.right).toBeLessThanOrEqual(stage.right + 0.5);
        expect(box.bottom).toBeLessThanOrEqual(stage.bottom + 0.5);
      }
    });
  }

  // The bar of what plays is on every page (D752 §2), fixed along the window's foot: a page it
  // covered had the menus' row behind it, Settings out of reach (make check, 2026-12-19).
  it("ends above the bar of what plays, its menus' row clear of the room the bar takes", async () => {
    document.documentElement.style.setProperty("--now-playing-room", "64px");
    try {
      const wide = await casteeAt(1280, 720);
      expect(boxOf(wide, overlayRow).bottom).toBeLessThanOrEqual(720 - 64 + 0.5);
    } finally {
      document.documentElement.style.removeProperty("--now-playing-room");
    }
  });

  it("keeps the picture a third or more of the width on a short phone on its side, as a browser's bars leave it", async () => {
    const short = await casteeAt(740, 300);
    expectStageIsTheWindow(short, 740, 300);
    const pictureBox = boxOf(short, picture);
    expect(pictureBox.height).toBeGreaterThanOrEqual(144 - 0.5);
    expect(boxOf(short, overlayRow).bottom).toBeLessThanOrEqual(300 + 0.5);
    expect(pictureBox.width).toBeGreaterThanOrEqual(740 * 0.3);
  });

  it("names the film cast in the overlay's way back as the player does, its poster and its title, not the bare ‹ and the page above (P9)", async () => {
    const wide = await casteeAt(1280, 800);
    const way = overlay;
    await expect
      .poll(() => wide.querySelector(`${way} .player-back__title`)?.textContent)
      .toBe("Metropolis");
    expect(wide.querySelector(`${way} .player-back__poster`)).not.toBeNull();
  });

  it("fits a phone upright with its browser's bars, nothing to scroll to", async () => {
    const bars = await casteeAt(390, 660);
    expectAllInside(bars, 390, 660);
    expectFits(bars, 660);
    expectSixteenByNine(bars);
    expect(padSize(bars, "Play")).toBeCloseTo(52, 0);
    expect(boxOf(bars, offer).width).toBeCloseTo(390 - 32, 0);
  });

  // P14: a phone 360 wide with its browser's bars and the bar of what plays, 587 px in all.
  it("fits a phone 360 wide with its browser's bars and the bar, nothing scrolled, no button under 44 px, the panel 12 above the bar and its last buttons 24 clear (P12–P14)", async () => {
    document.documentElement.style.setProperty("--now-playing-room", "49px");
    try {
      const phone = await casteeAt(360, 587);
      const scroller = phone.querySelector<HTMLElement>(".castee-play")!;
      expect(scroller.scrollHeight).toBe(scroller.clientHeight);
      const all = [
        ...phone.querySelectorAll<HTMLElement>(".castee-play :is(button, [role=button])"),
      ].filter((each) => each.getBoundingClientRect().width > 0);
      expect(all.length).toBeGreaterThan(3);
      for (const each of all) {
        const box = each.getBoundingClientRect();
        expect(Math.min(box.width, box.height), each.ariaLabel ?? "").toBeGreaterThanOrEqual(43.5);
      }
      expect(padSize(phone, "Back 10 s")).toBeCloseTo(44, 0);
      expect(padSize(phone, "Play")).toBeCloseTo(52, 0);
      const panel = boxOf(phone, ".phone-player__panel");
      expect(panel.left).toBeCloseTo(16, 0);
      expect(360 - panel.right).toBeCloseTo(16, 0);
      expect(587 - 49 - panel.bottom).toBeCloseTo(12, 0);
      const lowest = Math.max(
        ...rowButtonsOf(phone).map((each) => each.getBoundingClientRect().bottom),
      );
      expect(587 - 49 - lowest).toBeCloseTo(24, 0);
      expectRowCentredUnderPause(phone);
    } finally {
      document.documentElement.style.removeProperty("--now-playing-room");
    }
  });

  it("offers Up next in the picture's bottom-right corner, its words without the still, moving no button, its press not the picture's (P21)", async () => {
    const drawn = await drawnAt(360, 587, { "GET /files/4/up-next": [200, catNext] });
    const container = drawn.mounted.container;
    const before = buttonPlaces(container);
    await drawn.sockets.session.say({ type: "group", seq: 4, group: pausedAt(575_000) });
    await expect
      .poll(() => container.querySelector(".offer-card .offer-card__take"))
      .not.toBeNull();
    const card = container.querySelector<HTMLElement>(".offer-card")!;
    const picture = boxOf(container, offer);
    const box = card.getBoundingClientRect();
    expect(box.left, `${JSON.stringify(box)} in ${JSON.stringify(picture)}`).toBeGreaterThanOrEqual(
      picture.left,
    );
    expect(box.top, `${JSON.stringify(box)} in ${JSON.stringify(picture)}`).toBeGreaterThanOrEqual(
      picture.top,
    );
    expect(picture.right - box.right).toBeCloseTo(12, 0);
    expect(picture.bottom - box.bottom).toBeCloseTo(12, 0);
    const still = card.querySelector(".offer-card__still");
    expect(still === null || still.getBoundingClientRect().width === 0).toBe(true);
    for (const each of card.querySelectorAll<HTMLElement>("button, [role=button]")) {
      const at = each.getBoundingClientRect();
      const hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
      expect(hit !== null && each.contains(hit), each.ariaLabel ?? each.textContent).toBe(true);
    }
    expect(buttonPlaces(container)).toBe(before);
  });

  it("takes a press on the start's Cancel, though its sign over the picture takes none (D569 §5)", async () => {
    await page.viewport(390, 844);
    const drawn = await castingRemote({}, [], {
      remote: CasteePlay,
      onPlayHere: vi.fn(),
      welcome: { ...welcome, group: { ...welcome.group, state: "playing" } },
    });
    mounted = drawn.mounted;
    await drawn.sockets.live.say({ type: "devices", deviceIds: [1], receivingDeviceIds: [] });
    const cancel = (): HTMLElement | undefined =>
      [
        ...drawn.mounted.container.querySelectorAll<HTMLElement>(".castee-play__centre button"),
      ].find((each) => each.textContent === "Cancel");
    await expect.poll(cancel).toBeDefined();
    const box = cancel()?.getBoundingClientRect();
    const hit =
      box === undefined
        ? null
        : document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    expect(hit !== null && cancel()?.contains(hit) === true).toBe(true);
    // Under the sign, on a line of its own (the owner, 2026-11-28), not beside it.
    const sign = drawn.mounted.container
      .querySelector(".castee-play__centre .pill")
      ?.getBoundingClientRect();
    expect(box?.top).toBeGreaterThanOrEqual(sign?.bottom ?? Infinity);
  });
});
