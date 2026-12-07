// SPDX-License-Identifier: MPL-2.0

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

import { isClientKey } from "./client-keys.ts";

/** The web's source folders: every app's and every package's, which all run on the client's origin. */
function sourceFolders(): string[] {
  const web = path.join(import.meta.dirname, "..", "..", "..");
  return ["apps", "packages"].flatMap((kind) =>
    readdirSync(path.join(web, kind)).map((name) => path.join(web, kind, name, "src")),
  );
}

/** Every `orpheum.` key named in the source files under folder, its subfolders' too. */
function keysNamedIn(folder: string): string[] {
  const named: string[] = [];
  for (const file of readdirSync(folder, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/u.test(file) || /\.test\.tsx?$/u.test(file)) {
      continue;
    }
    const source = readFileSync(path.join(folder, file), "utf8");
    for (const [, key] of source.matchAll(/["'`](orpheum\.[A-Za-z][A-Za-z.]*)["'`]/gu)) {
      if (key !== undefined && !key.endsWith(".")) {
        named.push(key);
      }
    }
  }
  return named;
}

it("keeps every key the client's source names, so a new one is never cleared at the next start", () => {
  const named = new Set(sourceFolders().flatMap(keysNamedIn));
  expect(named.size).toBeGreaterThan(5);
  // The player's, outside the app's folder, which the scan of the app alone missed (D494).
  expect(named).toContain("orpheum.pictureBufferLimit");
  expect([...named].filter((key) => !isClientKey(key))).toEqual([]);
});

it("keeps the picture buffer's limit a device learnt, which it learns only by a stall (D494)", () => {
  expect(isClientKey("orpheum.pictureBufferLimit")).toBe(true);
});

it("clears what an older release kept, and nothing of another's", () => {
  expect(isClientKey("orpheum.discovery.core")).toBe(false);
  expect(isClientKey("orpheum.audioOutput")).toBe(false);
  expect(isClientKey("orpheum.together.audioOutput")).toBe(false);
  expect(isClientKey("orpheum.core.k7xq2.session")).toBe(true);
  expect(isClientKey("orpheum.loader.core")).toBe(true);
  expect(isClientKey("orpheum.together.viewer")).toBe(true);
});
