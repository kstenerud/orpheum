// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import type { DeviceDescription } from "./device-description.ts";
import { layoutOf } from "./layout-decision.ts";
import { declarationsOf, sourcesHere } from "./test-sources.ts";

/** A device described (D914 §1): a computer's wide window unless named otherwise. */
function described(device: Partial<DeviceDescription>): DeviceDescription {
  return {
    kind: "computer",
    input: "mouse",
    isUpright: false,
    isNarrow: false,
    isShort: false,
    ...device,
  };
}

/** A phone pressed by a finger, upright or on its side, in a window that is so. */
const phoneUpright = described({ kind: "phone", input: "touch", isUpright: true, isNarrow: true });
const phoneOnItsSide = described({ kind: "phone", input: "touch", isShort: true });

describe("the layout (D914 §2)", () => {
  it("is a television's whatever the width, a phone's at a phone's width, a tablet's on a tablet, else a desk's, a phone on its side a desk's (D722 §1)", () => {
    const television = described({ kind: "television", input: "remote" });
    expect(layoutOf(television).form).toBe("television");
    expect(layoutOf({ ...television, isNarrow: true }).form).toBe("television");
    expect(layoutOf(described({ isNarrow: true })).form).toBe("phone");
    expect(layoutOf(described({})).form).toBe("desk");
    expect(layoutOf(phoneUpright).form).toBe("phone");
    expect(layoutOf(phoneOnItsSide).form).toBe("desk");
    expect(layoutOf(described({ kind: "tablet", input: "touch" })).form).toBe("tablet");
    expect(layoutOf(described({ kind: "tablet", input: "touch", isNarrow: true })).form).toBe(
      "phone",
    );
  });

  it("fills the stage on a television and on a phone on its side alone (R58)", () => {
    expect(layoutOf(described({ kind: "television", input: "remote" })).isStageFilled).toBe(true);
    expect(layoutOf(phoneOnItsSide).isStageFilled).toBe(true);
    expect(layoutOf(phoneUpright).isStageFilled).toBe(false);
    expect(layoutOf(described({ isShort: true })).isStageFilled).toBe(false);
    expect(layoutOf(described({ kind: "tablet", input: "touch" })).isStageFilled).toBe(false);
  });

  it("lays the player's controls under the picture held upright or at a phone's width, whatever presses it (D555 §8, R42)", () => {
    expect(layoutOf(phoneUpright).hasControlsUnderThePicture).toBe(true);
    expect(layoutOf(described({ isNarrow: true })).hasControlsUnderThePicture).toBe(true);
    expect(layoutOf(phoneOnItsSide).hasControlsUnderThePicture).toBe(false);
    expect(layoutOf(described({})).hasControlsUnderThePicture).toBe(false);
  });

  it("shows Manage's list alone in a window as narrow or as short as a phone's (D722 §9)", () => {
    expect(layoutOf(phoneUpright).isListAlone).toBe(true);
    expect(layoutOf(phoneOnItsSide).isListAlone).toBe(true);
    expect(layoutOf(described({ isShort: true })).isListAlone).toBe(true);
    expect(layoutOf(described({})).isListAlone).toBe(false);
  });

  it("sizes the posters for the device's screen, not its window", () => {
    expect(layoutOf(described({ isNarrow: true })).posters).toBe("desktop");
    expect(layoutOf(phoneOnItsSide).posters).toBe("phone");
    expect(layoutOf(described({ kind: "tablet", input: "touch" })).posters).toBe("tablet");
    expect(layoutOf(described({ kind: "television", input: "remote" })).posters).toBe("television");
  });
});

/**
 * The media queries of the device a stylesheet may still ask, each with why the root's two
 * attributes do not answer it. Neither is a form of the interface: both are sizes.
 */
const allowedDeviceQueries: ReadonlySet<string> = new Set([
  // A wide window's larger posters and gaps: a step of size within a desk's form.
  "tokens.css: @media (min-width: 1200px)",
  // The player's controls drawn closer in a short window, a phone's on its side or a small one's.
  "page-controls.css: @media (height < 46rem)",
]);

/** What a media query of the device asks of: the pointer, hovering, or the window's size. */
const asksTheDevice = /hover|pointer|width|height|orientation|aspect-ratio/u;

/** A selector's alternatives, split at its outermost commas. */
function alternativesOf(selector: string): string[] {
  const found: string[] = [];
  let depth = 0;
  let current = "";
  for (const character of selector) {
    if (character === "," && depth === 0) {
      found.push(current.trim());
      current = "";
      continue;
    }
    depth += Number(character === "(") - Number(character === ")");
    current += character;
  }
  return [...found, current.trim()];
}

/** The media queries of the device a rule stands in that are not the allowed ones, as written. */
function ownQueriesOf(within: readonly string[]): string[] {
  return within
    .map((at) => at.replaceAll(/\s+/gu, " "))
    .filter((at) => at.startsWith("@media") && asksTheDevice.test(at));
}

/** A selector's alternatives that take a look under a pointer whatever presses. */
function ungatedHoversOf(selector: string): string[] {
  return alternativesOf(selector).filter(
    (alternative) => alternative.includes(":hover") && !alternative.includes("[data-input="),
  );
}

/** Each place a stylesheet asks the device for itself, as "file: what it wrote". */
function ownDeviceQuestions(sheets: readonly (readonly [string, string])[]): string[] {
  const found = new Set<string>();
  for (const [name, text] of sheets) {
    for (const declaration of declarationsOf(text)) {
      const asked = [...ownQueriesOf(declaration.within), ...ungatedHoversOf(declaration.selector)];
      for (const question of asked.map((written) => `${name}: ${written}`)) {
        found.add(question);
      }
    }
  }
  return [...found].filter((question) => !allowedDeviceQueries.has(question));
}

describe("one answer to which device (D734)", () => {
  it("leaves the pointer, hovering and a phone's width to the root's attributes in every stylesheet", () => {
    const sheets = sourcesHere(".css");
    expect(sheets.length).toBeGreaterThan(40);
    expect(ownDeviceQuestions(sheets)).toEqual([]);
  });

  it("finds a stylesheet asking for itself, so the check above can fail", () => {
    expect(
      ownDeviceQuestions([
        ["a.css", "@media (hover: hover) { .a { color: red; } }"],
        ["b.css", "@media (max-width: 599px) { .b { color: red; } }"],
        ["c.css", '.c:hover, :where([data-input="mouse"]) .d:hover { color: red; }'],
        ["d.css", "@media (prefers-reduced-motion: reduce) { .e { color: red; } }"],
        ["e.css", "@container (width < 36rem) { .f { color: red; } }"],
        ["tokens.css", "@media (min-width: 1200px) { :root { color: red; } }"],
      ]),
    ).toEqual([
      "a.css: @media (hover: hover)",
      "b.css: @media (max-width: 599px)",
      "c.css: .c:hover",
    ]);
  });
});
