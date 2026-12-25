// SPDX-License-Identifier: MPL-2.0

/**
 * A setting's row as a real browser draws it: a yes-or-no setting's switch leaves room at its end for
 * the setting's info button, on the same line, as a number's field does (settings.css's row), at a
 * phone's, a laptop's and a television's width.
 */

import "./i18n.ts";
import "./tokens.css";
import "./base.css";

import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";

import { SettingRowsView } from "./server-settings.tsx";
import type { Setting } from "./setting-values.ts";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** Where the mounted element `selector` finds is drawn; the test fails when there is none. */
function boxOf(selector: string): DOMRect {
  const element = mounted?.container.querySelector(selector);
  if (element === null || element === undefined) {
    throw new Error(`nothing drawn at ${selector}`);
  }
  return element.getBoundingClientRect();
}

/** A yes-or-no setting, at its starting value. */
const yesOrNo: Setting = {
  key: "shouldMapPorts",
  kind: "bool",
  description: "open a port on the router",
  value: true,
  startingValue: true,
  isModified: false,
  isImportant: true,
  section: "remoteAccess",
  setAtMs: 1,
};

it.each([360, 1280, 1920])(
  "draws a yes-or-no setting's info button on its switch's line, at %i pixels wide",
  async (width) => {
    await page.viewport(width, 800);
    mounted = await mount(
      <SettingRowsView
        settings={[yesOrNo]}
        problems={new Map()}
        arrival=""
        onSave={() => undefined}
        onReset={() => undefined}
      />,
    );
    const control = boxOf(".settings__row .switch");
    const info = boxOf('.settings__row [aria-label^="What "]');
    // On one line: the info button starts above the switch's foot, and after its end.
    expect(info.top).toBeLessThan(control.bottom);
    expect(info.left).toBeGreaterThanOrEqual(control.right);
  },
);
