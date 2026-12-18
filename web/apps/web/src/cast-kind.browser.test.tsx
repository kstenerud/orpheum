// SPDX-License-Identifier: MPL-2.0

/**
 * Cast's menu's marks and its separator as a real browser lays them out (cast.css, D465 §3): each
 * mark the size of a list's tool icon with a space before its name, and between the person's devices
 * and Chromecast a quiet rule, spaced as the list's entries are; and the Play button's picker's own
 * choices around the devices (D740 §1).
 */

import "./tokens.css";
import "./base.css";
import "./cast.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { CastDialog } from "./cast-dialog.tsx";
import { CastKindMark } from "./cast-kind.tsx";
import { FindDevicesIcon } from "./icons.tsx";
import { LiveProvider } from "./live.tsx";
import { resumes } from "./router.ts";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

/** A mark's side: 1.125rem at the browser's 16 px root. */
const markSidePx = 18;

/** The space between a mark and its name: --space-2, 0.5rem. */
const markSpacePx = 8;

/** The room above and below the separator: --space-3, 0.75rem. */
const separatorRoomPx = 12;

/** How far layout's rounding may put a box. */
const roundingPx = 1;

/** Where element is drawn; it fails the test when there is none. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("Cast's menu's marks", () => {
  it.each([
    { name: "the laurel", mark: <CastKindMark kind="orpheum" /> },
    { name: "the Cast icon", mark: <CastKindMark kind="chromecast" /> },
    { name: "the magnifying glass", mark: <FindDevicesIcon /> },
  ])("draws $name a tool icon's size, a space before the name beside it", async ({ mark }) => {
    mounted = await mount(
      <button type="button">
        {mark}
        <span>Living room</span>
      </button>,
    );
    const drawn = boxOf(mounted.container.querySelector(".cast-kind"));
    const name = boxOf(mounted.container.querySelector("span"));
    expect(Math.abs(drawn.width - markSidePx)).toBeLessThanOrEqual(roundingPx);
    expect(Math.abs(drawn.height - markSidePx)).toBeLessThanOrEqual(roundingPx);
    expect(Math.abs(name.left - drawn.right - markSpacePx)).toBeLessThanOrEqual(roundingPx);
  });

  it("separates Chromecast from the person's devices by a single quiet rule, spaced as the entries are", async () => {
    mounted = await mount(<hr className="cast-to__separator" />);
    const rule = mounted.container.querySelector("hr");
    if (rule === null) {
      throw new Error("no separator drawn");
    }
    const style = getComputedStyle(rule);
    expect(style.borderTopWidth).toBe("1px");
    expect(style.borderTopStyle).toBe("solid");
    expect(style.borderBottomWidth).toBe("0px");
    expect(style.borderLeftWidth).toBe("0px");
    expect(Number.parseFloat(style.marginTop)).toBe(separatorRoomPx);
    expect(Number.parseFloat(style.marginBottom)).toBe(separatorRoomPx);
  });
});

describe("the Play button's picker's own choices (D740 §1)", () => {
  // This device and Watch together, each its name over what it does, the current one marked at the
  // row's end.
  it("draws each choice its name over what it does, in the muted colour, its mark at the end beside both", async () => {
    const live = fakeTogetherServer();
    const services = servedBy({ "GET /me/devices": [200, { devices: [] }] }, [], "token");
    services.navigation.go({ screen: "play", fileId: 4, start: resumes });
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastDialog
            onClose={() => undefined}
            together={{ isOn: true, onPick: () => undefined }}
          />
        </LiveProvider>,
        { ...services, openTogetherSocket: live.openSocket },
      ),
    );
    await live.accept();
    await live.say({ type: "sending" });
    const choices = [...document.querySelectorAll<HTMLElement>("dialog .cast-picker__choice")];
    expect(choices).toHaveLength(2);
    for (const choice of choices) {
      const partOf = (name: string): Element | null =>
        choice.querySelector(`.cast-picker__${name}`);
      const row = boxOf(choice);
      const name = boxOf(partOf("name"));
      const what = boxOf(partOf("what"));
      const mark = boxOf(partOf("mark"));
      expect(Math.abs(row.width - boxOf(choice.closest(".cast-picker")).width)).toBeLessThanOrEqual(
        roundingPx,
      );
      expect(what.top).toBeGreaterThanOrEqual(name.bottom - roundingPx);
      expect(Math.abs(what.left - name.left)).toBeLessThanOrEqual(roundingPx);
      expect(mark.left).toBeGreaterThan(Math.max(name.right, what.right));
      const besideBoth = (name.top + what.bottom) / 2;
      expect(Math.abs(mark.top + mark.height / 2 - besideBoth)).toBeLessThanOrEqual(roundingPx + 1);
      const whatSays = getComputedStyle(partOf("what") ?? choice);
      expect([whatSays.color, whatSays.fontWeight]).toEqual([
        computedAs("color", "var(--color-muted)"),
        "400",
      ]);
      expect(getComputedStyle(partOf("mark") ?? choice).color).toBe(
        computedAs("color", "var(--color-accent)"),
      );
    }
  });
});
