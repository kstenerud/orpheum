// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { insetPercentKey } from "./display-calibration.ts";
import { DisplayCalibrationView } from "./display-calibration-view.tsx";
import {
  buttonWithText,
  click,
  fire,
  keyEvent,
  mount,
  servedBy,
  settleUntil,
  type Mounted,
} from "./test-dom.tsx";
import { television } from "./test-fixtures.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { ThisDevice } from "./this-device.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

/** The view, open, and what its closing was told. */
async function openView(): Promise<{ readonly view: Mounted; readonly onClose: () => void }> {
  const onClose = vi.fn();
  mounted = await mount(withInputLayer(<DisplayCalibrationView onClose={onClose} />));
  return { view: mounted, onClose };
}

/** A key pressed where focus is, as a keyboard or a remote presses it. */
async function press(key: string, keyCode?: number): Promise<KeyboardEvent> {
  const event = keyEvent("keydown", {
    key,
    ...(keyCode === undefined ? {} : { keyCode }),
    bubbles: true,
    cancelable: true,
  });
  await fire(document.activeElement, event);
  return event;
}

/** What the view says of its trial value, and its frame's inset. */
function shown(view: Mounted): readonly [string | null | undefined, string | undefined] {
  const frame = view.container.querySelector<HTMLElement>(".display-calibration__frame");
  return [view.container.querySelector("output")?.textContent, frame?.style.inset];
}

/** The button of the view saying text. */
function button(view: Mounted, text: string): HTMLElement | undefined {
  return buttonWithText(view.container, text);
}

describe("the display calibration (the owner, 2026-12-23)", () => {
  it("covers the whole screen, an arrow at each corner of its frame, focus starting on OK", async () => {
    const { view } = await openView();
    const dialog = view.container.querySelector("dialog");
    expect(dialog?.classList.contains("modal-dialog--whole-screen")).toBe(true);
    expect(dialog?.getAttribute("aria-label")).toBe("Calibrate display");
    expect(view.container.querySelectorAll(".display-calibration__corner svg")).toHaveLength(4);
    expect(view.container.textContent).toContain(
      "Press Up or Down until the arrows' tips just touch the edges of your screen.",
    );
    expect(document.activeElement?.textContent).toBe("OK");
    expect(shown(view)).toEqual(["At the edges", "calc(0 * 1vh) calc(0 * 1vw)"]);
  });

  it("moves its arrows in at Down and out at Up, wherever focus is, from 0 to 10, nothing else moving", async () => {
    const { view } = await openView();
    const down = await press("ArrowDown");
    expect(down.defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe("OK");
    await press("ArrowDown");
    await press("ArrowDown");
    await press("ArrowDown");
    await press("ArrowDown");
    expect(shown(view)).toEqual(["2.5% in from each edge", "calc(2.5 * 1vh) calc(2.5 * 1vw)"]);
    expect(document.documentElement.style.getPropertyValue("--display-inset-x")).toBe("");
    expect(localStorage.getItem(insetPercentKey)).toBeNull();
    await press("ArrowUp");
    expect(shown(view)[0]).toBe("2% in from each edge");
    for (let each = 0; each < 6; each += 1) {
      await press("ArrowUp");
    }
    expect(shown(view)[0]).toBe("At the edges");
    for (let each = 0; each < 25; each += 1) {
      await press("ArrowDown");
    }
    expect(shown(view)[0]).toBe("10% in from each edge");
  });

  it("moves its arrows by its own buttons for a mouse or a finger, and Reset puts them at the edges", async () => {
    const { view } = await openView();
    await click(button(view, "Arrows in"));
    await click(button(view, "Arrows in"));
    expect(shown(view)[0]).toBe("1% in from each edge");
    await click(button(view, "Arrows out"));
    expect(shown(view)[0]).toBe("0.5% in from each edge");
    await click(button(view, "Arrows in"));
    await click(button(view, "Reset"));
    expect(shown(view)).toEqual(["At the edges", "calc(0 * 1vh) calc(0 * 1vw)"]);
  });

  it("keeps the value at OK, applied to the whole page, and closes", async () => {
    const { view, onClose } = await openView();
    await press("ArrowDown");
    await press("ArrowDown");
    await press("ArrowDown");
    await click(button(view, "OK"));
    expect(localStorage.getItem(insetPercentKey)).toBe("1.5");
    expect(document.documentElement.style.getPropertyValue("--display-inset-x")).toBe(
      "calc(1.5 * 1vw)",
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes at Cancel, Escape and a remote's Back, the value kept as it was", async () => {
    localStorage.setItem(insetPercentKey, "2");
    for (const close of ["Cancel", "Escape", "Back"] as const) {
      const { view, onClose } = await openView();
      expect(shown(view)[0]).toBe("2% in from each edge");
      await press("ArrowDown");
      if (close === "Cancel") {
        await click(button(view, "Cancel"));
      } else if (close === "Escape") {
        await fire(
          view.container.querySelector("dialog"),
          new Event("cancel", { cancelable: true }),
        );
      } else {
        await press("XF86Back", 10_009);
      }
      expect(onClose, close).toHaveBeenCalledOnce();
      expect(localStorage.getItem(insetPercentKey), close).toBe("2");
      view.unmount();
      mounted = undefined;
    }
  });
});

describe("This device's Display", () => {
  it("says this device's inset and opens the calibration at Calibrate display", async () => {
    localStorage.setItem(insetPercentKey, "1.5");
    const services = servedBy({
      "GET /me": [404, undefined],
      "GET /me/devices": [200, { devices: [television({ isThisDevice: true })] }],
    });
    services.session.signIn("token", { deviceId: 1 });
    mounted = await mount(withInputLayer(<ThisDevice />, services));
    const page = mounted.container;
    await settleUntil(() => page.textContent.includes("Calibrate display"));
    expect(page.textContent).toContain(
      "If this screen cuts off the edges of the picture, calibrate it so menus and subtitles stay in view.",
    );
    expect(page.textContent).toContain("1.5% in from each edge");
    expect(page.querySelector(".modal-dialog--whole-screen")).toBeNull();
    await click(buttonWithText(page, "Calibrate display"));
    expect(page.querySelector(".modal-dialog--whole-screen")).not.toBeNull();
    await press("ArrowDown");
    await click(buttonWithText(page, "OK"));
    expect(page.querySelector(".modal-dialog--whole-screen")).toBeNull();
    expect(page.textContent).toContain("2% in from each edge");
  });
});
