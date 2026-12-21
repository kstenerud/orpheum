// SPDX-License-Identifier: MPL-2.0

/**
 * A pop-up's size and place as a real browser lays them out (popover.tsx, popover.css): as wide as
 * its widest entry, between 16rem and 24rem (D538) inside the screen, a longer entry wrapping
 * (the owner, 2026-11-03: the banner's menu "is too narrow, and causes word wrap"); clear of a
 * little room at every edge of the screen ("a (very small) margin at the edge of the screen that
 * popups aren't allowed to cover"); and 🔈's grown out of its button, its speaker where the button
 * was and the slider above it.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { createRef, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { DropDown } from "./drop-down.tsx";
import { ListOption } from "./list-box.tsx";
import type { PlayerSound } from "./playback-target.ts";
import { PlayerMenus } from "./player-menus.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

/**
 * The room a pop-up keeps from the screen's edge (tokens.css's --screen-edge-room, 0.5rem), where a
 * headless browser has no safe area beside it.
 */
const screenEdgeRoomPx = 8;

/** A menu's least width and its widest, 16rem and 24rem (D538, D408 §7). */
const narrowestPx = 256;
const widestPx = 384;
/** How far layout's rounding may put a box. */
const roundingPx = 1;

/** An entry far longer than half a computer's screen. */
const longEntry =
  "An entry so very long that no pop-up should widen to hold it on one line, however wide the screen it opens on may happen to be";

/** A film's sound at half, which the test never sets. */
const sound: PlayerSound = {
  volume: 0.5,
  isMuted: false,
  canSetVolume: true,
  setVolume: () => undefined,
  setMuted: () => undefined,
};

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.restoreAllMocks();
});

/** An element's box, or a failure where it is not drawn. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

/** The open pop-up. */
function popUp(): HTMLDialogElement {
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (dialog === null) {
    throw new Error("no pop-up is open");
  }
  return dialog;
}

/** A drop-down menu at a spot on the screen, its entries those given. */
function menuAt(spot: Readonly<Record<string, string>>, entries: readonly string[]): ReactNode {
  return withInputLayer(
    <div style={{ position: "fixed", ...spot }}>
      <DropDown
        label="Menu"
        opener={<span>Menu</span>}
        openerClassName="test-opener"
        openerNaming={{ "aria-label": "Menu" }}
        isFromItsTop
      >
        {entries.map((entry) => (
          <ListOption key={entry} onChoose={() => undefined}>
            {entry}
          </ListOption>
        ))}
      </DropDown>
    </div>,
  );
}

/** Expects box inside the screen less the room at each of its edges. */
function expectClearOfTheEdges(box: DOMRect, width: number, height: number): void {
  expect(box.left).toBeGreaterThanOrEqual(screenEdgeRoomPx - roundingPx);
  expect(box.top).toBeGreaterThanOrEqual(screenEdgeRoomPx - roundingPx);
  expect(box.right).toBeLessThanOrEqual(width - screenEdgeRoomPx + roundingPx);
  expect(box.bottom).toBeLessThanOrEqual(height - screenEdgeRoomPx + roundingPx);
}

describe("a pop-up's width, laid out by a real browser", () => {
  // The owner, 2026-11-03: it "shouldn't widen unnecessarily for an extremely long item (that could
  // word-wrap to look nicer)"; at most 24rem (D538).
  it("caps a menu with a very long entry at 24rem, the entry wrapping", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(menuAt({ left: "40%", top: "30%" }, ["Home", longEntry]));
    await userEvent.click(page.getByRole("button", { name: "Menu" }));
    expect(Math.abs(boxOf(popUp()).width - widestPx)).toBeLessThanOrEqual(roundingPx);
    const [short, long] = [...popUp().querySelectorAll(".list-box__option")];
    expect(boxOf(long).height).toBeGreaterThan(boxOf(short).height * 1.5);
  });

  // On a phone's screen narrower than 24rem and its edges' room, the room wins.
  it("caps it at the room a phone's screen has, inside the room at its edges", async () => {
    await page.viewport(360, 740);
    mounted = await mount(menuAt({ right: "0px", top: "0px" }, ["Home", longEntry]));
    await userEvent.click(page.getByRole("button", { name: "Menu" }));
    const box = boxOf(popUp());
    expect(Math.abs(box.width - (360 - 2 * screenEdgeRoomPx))).toBeLessThanOrEqual(roundingPx);
    expectClearOfTheEdges(box, 360, 740);
  });

  // D538 (D408 §7): a menu of short entries is never narrower than 16rem, at every width.
  for (const width of [360, 1280, 1920]) {
    it(`keeps a menu of short entries 16rem wide at ${String(width)}px`, async () => {
      await page.viewport(width, 740);
      mounted = await mount(menuAt({ left: "0px", top: "0px" }, ["Home", "Films"]));
      await userEvent.click(page.getByRole("button", { name: "Menu" }));
      expect(Math.abs(boxOf(popUp()).width - narrowestPx)).toBeLessThanOrEqual(roundingPx);
    });
  }
});

/** The screen's corners, a button pressed against each. */
const corners = [
  { name: "top left", spot: { left: "0px", top: "0px" } },
  { name: "top right", spot: { right: "0px", top: "0px" } },
  { name: "bottom left", spot: { left: "0px", bottom: "0px" } },
  { name: "bottom right", spot: { right: "0px", bottom: "0px" } },
] as const;

/** A computer's screen and a phone's. */
const screens = [
  { name: "a computer's", width: 1280, height: 800 },
  { name: "a phone's", width: 400, height: 740 },
] as const;

describe.each(screens)("a pop-up on $name screen", ({ width, height }) => {
  it.each(corners)(
    "keeps clear of the room at every edge, its button at the $name",
    async ({ spot }) => {
      await page.viewport(width, height);
      mounted = await mount(menuAt(spot, ["Home", "Settings", longEntry, "Sign out"]));
      await userEvent.click(page.getByRole("button", { name: "Menu" }));
      expectClearOfTheEdges(boxOf(popUp()), width, height);
      await userEvent.keyboard("{Escape}");
      mounted.unmount();
      mounted = await mount(
        withInputLayer(
          <div style={{ position: "fixed", ...spot }}>
            <PlayerMenus
              videoRef={createRef()}
              shown={["sound"]}
              sound={sound}
              onOpenChange={() => undefined}
            />
          </div>,
        ),
      );
      // Opened as a mouse opens it, by resting on it (R53). The mouse is already where the menu's
      // button was, so 🔈 may have opened under it, its speaker over the button taking a press.
      await userEvent.hover(page.getByRole("button", { name: "Volume" }), { force: true });
      await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
      expectClearOfTheEdges(boxOf(popUp()), width, height);
    },
  );
});

/** 🔈 at a spot on the screen, opened. */
async function volumeOpenedAt(spot: Readonly<Record<string, string>>): Promise<{
  readonly opener: DOMRect;
  readonly speaker: DOMRect;
  readonly slider: DOMRect;
}> {
  mounted = await mount(
    withInputLayer(
      <div style={{ position: "fixed", ...spot }}>
        <PlayerMenus
          videoRef={createRef()}
          shown={["sound"]}
          sound={sound}
          onOpenChange={() => undefined}
        />
      </div>,
    ),
  );
  // Pressed where the mouse is not (click(), not userEvent's): a mouse moved onto 🔈 opens it by
  // resting there (R53), its speaker then over the button and taking the press.
  document.querySelector<HTMLElement>('[aria-haspopup][aria-label="Volume"]')?.click();
  await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
  return {
    // Measured open: the page's scrollbar's room, kept while a pop-up is open (modal-layer.css),
    // may move it.
    opener: boxOf(document.querySelector('[aria-haspopup][aria-label="Volume"]')),
    speaker: boxOf(popUp().querySelector(':is(button, [role=button])[aria-label="Mute"]')),
    slider: boxOf(popUp().querySelector(".volume-range")),
  };
}

/** A box's centre. */
function centreOf(box: DOMRect): { x: number; y: number } {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

describe("🔈's pop-up, laid out by a real browser", () => {
  // The owner, 2026-11-03: "the speaker icon inside the slider ends up physically at a similar
  // location to the button it spawned from ... clicking it expanded the control such that the
  // slider is above the button".
  it("grows out of its button: its speaker over the button, the button's size, the slider above", async () => {
    await page.viewport(1280, 800);
    const { opener, speaker, slider } = await volumeOpenedAt({ right: "64px", bottom: "32px" });
    expect(Math.abs(centreOf(speaker).x - centreOf(opener).x)).toBeLessThanOrEqual(roundingPx);
    expect(Math.abs(centreOf(speaker).y - centreOf(opener).y)).toBeLessThanOrEqual(roundingPx);
    expect(speaker.width).toBeCloseTo(opener.width, 0);
    expect(speaker.height).toBeCloseTo(opener.height, 0);
    expect(slider.bottom).toBeLessThanOrEqual(speaker.top + roundingPx);
    // Focus opens on the speaker, where the button was.
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Mute");
    expectClearOfTheEdges(boxOf(popUp()), 1280, 800);
  });

  it("opens below its button's top as any pop-up, where there is no room above it", async () => {
    await page.viewport(1280, 800);
    const { opener } = await volumeOpenedAt({ right: "64px", top: "16px" });
    const box = boxOf(popUp());
    expect(Math.abs(box.top - opener.top)).toBeLessThanOrEqual(roundingPx);
    expect(box.bottom).toBeGreaterThan(opener.bottom);
    expectClearOfTheEdges(box, 1280, 800);
  });

  // flakes.md F6: opened by resting on it, a render a browser may paint before passive effects run,
  // it was drawn, and measured, one frame at the screen's corner before it was laid at its button.
  it("is laid at its button in the task that opens it, opened by resting the mouse on it", async () => {
    await page.viewport(400, 740);
    mounted = await mount(
      withInputLayer(
        <div style={{ position: "fixed", left: "0px", top: "0px" }}>
          <PlayerMenus
            videoRef={createRef()}
            shown={["sound"]}
            sound={sound}
            onOpenChange={() => undefined}
          />
        </div>,
      ),
    );
    const placedAsOpened: (string | null)[] = [];
    // A mutation observer's callback runs at the end of the task that opened it, before any frame.
    const watched = new MutationObserver((records) => {
      for (const { target } of records) {
        if (target instanceof HTMLDialogElement && target.open) {
          placedAsOpened.push(target.getAttribute("data-placed"));
        }
      }
    });
    watched.observe(document.body, { attributes: true, attributeFilter: ["open"], subtree: true });
    try {
      await userEvent.hover(page.getByRole("button", { name: "Volume" }), { force: true });
      await expect.poll(() => placedAsOpened.length).toBeGreaterThan(0);
    } finally {
      watched.disconnect();
    }
    // On a phone's screen it lies over its button (layPartOverOpener); null had it unplaced.
    expect(placedAsOpened).toEqual(["over"]);
  });
});

// R5 of ui-audit-2026-11-04.md: a pop-up closed any way gives focus back to the button that opened it.
describe("a pop-up closed", () => {
  it("gives focus back to its button, closed by Back, by a press outside and by choosing", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(menuAt({ left: "40px", top: "40px" }, ["One", "Two"]));
    const opener = document.querySelector<HTMLElement>(".test-opener");
    const opened = async (): Promise<void> => {
      opener?.focus();
      // Opened by click(), not by Enter: the browser's own Enter click is not what this test is of,
      // and Firefox now and then never dispatches it (idiosyncrasies.md, "Firefox now and then
      // drops the click of an Enter on a button").
      opener?.click();
      await expect.poll(() => document.activeElement?.closest("dialog[open]")).not.toBeNull();
    };
    await opened();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(document.activeElement).toBe(opener);
    await opened();
    document
      .querySelector("dialog[open]")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 1270, clientY: 790 }));
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(document.activeElement).toBe(opener);
    await opened();
    // Down moves to the second item; it is chosen by click(), not by Enter, for the reason above.
    const first = document.activeElement;
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => document.activeElement).not.toBe(first);
    (document.activeElement as HTMLElement | null)?.click();
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
