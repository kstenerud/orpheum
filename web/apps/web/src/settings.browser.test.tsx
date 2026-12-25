// SPDX-License-Identifier: MPL-2.0

/**
 * Settings' lines as a real browser lays them out (setting-line.css, D844): every kind of setting, a
 * switch, a stepper, a text field and a key, drawn the same way, its label leading and what is set
 * ending on one edge, its info button in one column past that edge on the same line, and no line
 * wider than a reader's line, at a phone's, a laptop's and a television's width.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { SettingRowsView } from "./server-settings.tsx";
import type { Setting } from "./setting-values.ts";
import { KeysView } from "./settings-keys.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** How far layout's rounding may put a box, in px. */
const roundingPx = 2;

/** The line's widest, 40rem, in px. */
const widestLinePx = 640;

function ignore(): void {
  // The layout alone is looked at.
}

/** A setting of a kind, at its starting value. */
function setting(key: string, kind: Setting["kind"], value: unknown): Setting {
  const drawn: Setting = {
    key,
    kind,
    description: key,
    value,
    startingValue: value,
    isModified: false,
    isImportant: true,
    section: "general",
    setAtMs: 1,
  };
  return drawn;
}

const settings: readonly Setting[] = [
  setting("shouldMapPorts", "bool", true),
  { ...setting("backupEveryHours", "integer", 1), minimum: 1, maximum: 168 },
  setting("timeZone", "string", "Europe/Berlin"),
];

/** Each line's widget, what is set, by the line it is on: a switch's track, a stepper, a field. */
const widgets = [
  ".switch__track",
  ".stepper__control",
  ".setting-line__field input",
  ".password-field",
];

describe("a setting's line", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it.each([360, 1280, 1920])(
    "ends every kind's control on one edge, its info button beside it on its line, at %i pixels wide",
    async (width) => {
      await page.viewport(width, 900);
      mounted = await mount(
        withServices(
          <>
            <SettingRowsView
              settings={settings}
              problems={new Map()}
              arrival=""
              onSave={ignore}
              onReset={ignore}
            />
            <KeysView
              problems={new Map()}
              onSave={ignore}
              onRemove={ignore}
              secrets={[
                {
                  name: "tmdbApiKey",
                  description: "TMDB",
                  isSet: false,
                  needsReentry: false,
                  isMadeByServer: false,
                  isInUse: true,
                },
              ]}
            />
          </>,
        ),
      );
      const lines = [...mounted.container.querySelectorAll(".setting-line")];
      expect(lines).toHaveLength(widgets.length);
      const drawn = lines.map((line, index) => {
        const widget = line.querySelector(widgets[index] ?? "");
        const info = line.querySelector('[aria-label^="What "]');
        if (widget === null || info === null) {
          throw new Error(`line ${String(index)} lacks its widget or its info button`);
        }
        return {
          line: line.getBoundingClientRect(),
          widget: widget.getBoundingClientRect(),
          info: info.getBoundingClientRect(),
        };
      });
      const [first] = drawn;
      if (first === undefined) {
        throw new Error("no line drawn");
      }
      for (const each of drawn) {
        // One edge for every control, one column for every info button.
        expect(Math.abs(each.widget.right - first.widget.right)).toBeLessThanOrEqual(roundingPx);
        expect(Math.abs(each.info.left - first.info.left)).toBeLessThanOrEqual(roundingPx);
        // The info button past the control's end, on its line, and at the line's own end.
        expect(each.info.left).toBeGreaterThanOrEqual(each.widget.right);
        expect(each.info.top).toBeLessThan(each.widget.bottom);
        expect(each.info.bottom).toBeGreaterThan(each.widget.top);
        expect(each.line.right - each.info.right).toBeLessThanOrEqual(roundingPx);
        expect(each.line.width).toBeLessThanOrEqual(widestLinePx + roundingPx);
      }
    },
  );
});
