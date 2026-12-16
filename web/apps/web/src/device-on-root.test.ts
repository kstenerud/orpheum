// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { deviceForm } from "./device-on-root.ts";
import { declarationsOf, sourcesHere } from "./test-sources.ts";

describe("a device's form", () => {
  it("is a television's whatever the width, a phone's at a phone's width, else a desk's", () => {
    expect(deviceForm({ isTelevision: true, isPhoneWidth: false })).toBe("television");
    expect(deviceForm({ isTelevision: true, isPhoneWidth: true })).toBe("television");
    expect(deviceForm({ isTelevision: false, isPhoneWidth: true })).toBe("phone");
    expect(deviceForm({ isTelevision: false, isPhoneWidth: false })).toBe("desk");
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
