// SPDX-License-Identifier: MPL-2.0

/**
 * The display calibration as a real browser lays it out: the dialog's whole-screen look covers the
 * window edge to edge, with no box of its own, at a phone's size and a television's, since its
 * frame is measured from the screen's edges (modal-dialog.css's .modal-dialog--whole-screen).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { DisplayCalibrationView } from "./display-calibration-view.tsx";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

describe("the display calibration's whole screen", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it.each([
    [360, 740],
    [1920, 1080],
  ])(
    "covers the whole window, edge to edge and square-cornered, at %i×%i",
    async (width, height) => {
      await page.viewport(width, height);
      mounted = await mount(withInputLayer(<DisplayCalibrationView onClose={() => undefined} />));
      const find = (): HTMLElement | null =>
        document.querySelector<HTMLElement>(".modal-dialog--whole-screen");
      await settleUntil(() => find() !== null);
      const dialog = find();
      if (dialog === null) {
        throw new Error("no whole-screen dialog drawn");
      }
      const box = dialog.getBoundingClientRect();
      expect([box.left, box.top, box.width, box.height]).toEqual([0, 0, width, height]);
      const look = getComputedStyle(dialog);
      expect([look.borderTopWidth, look.borderTopLeftRadius, look.paddingTop]).toEqual([
        "0px",
        "0px",
        "0px",
      ]);
    },
  );
});
