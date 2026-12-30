// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { generatedLine, tokensCss, valueLines } from "./tokens-css.ts";
import { sourceHere } from "./test-sources.ts";
import { tokenSheet } from "./tokens.ts";

describe("tokens.css is written from tokens.ts (audit-client-2026-12-30.md §2.3 (c))", () => {
  it("is what tokens.ts writes, so neither is edited without the other", () => {
    expect(tokensCss()).toBe(sourceHere("tokens.css"));
  });

  it("says under its licence that it is written, not edited", () => {
    expect(sourceHere("tokens.css").split("\n")[1]).toBe(generatedLine);
  });

  it("holds every token of :root as data a native theme can read", () => {
    const root = tokenSheet.blocks[0]?.rules[0];
    expect(root?.selectors).toEqual([":root"]);
    const values = new Map(
      (root?.runs ?? []).flatMap((run) =>
        run.declarations.map((each) => [each.name, each.value] as const),
      ),
    );
    expect(values.get("--color-accent")).toBe("#ffa891");
    expect(values.get("--layer-dialog")).toBe("400");
    expect(values.get("--space-4")).toBe("1rem");
    expect([...values.keys()].filter((name) => name.startsWith("--"))).toHaveLength(
      values.size - 1,
    );
  });
});

describe("a value too long for its line breaks as Prettier breaks it", () => {
  it("keeps a value that fits on one line", () => {
    expect(valueLines("calc(var(--a) * 2)", { indent: "  ", head: "--b: ", tail: ";" })).toEqual([
      "  --b: calc(var(--a) * 2);",
    ]);
  });

  it("puts a long call's arguments a line each, breaking each that is still too long", () => {
    const long = "x".repeat(90);
    expect(
      valueLines(`max(var(--a), clamp(${long}, b))`, { indent: "  ", head: "--c: ", tail: ";" }),
    ).toEqual([
      "  --c: max(",
      "    var(--a),",
      "    clamp(",
      `      ${long},`,
      "      b",
      "    )",
      "  );",
    ]);
  });

  it("leaves a long value that is not one call on its line", () => {
    const long = `calc(${"1px + ".repeat(20)}1px) calc(1px)`;
    expect(valueLines(long, { indent: "", head: "--d: ", tail: ";" })).toEqual([`--d: ${long};`]);
  });
});
