// SPDX-License-Identifier: MPL-2.0

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, it } from "vitest";

import { isClientKey } from "./client-keys.ts";
import { renamedKeys } from "./renamed-keys.ts";
import { createSession, ownOriginPrefix } from "./session.ts";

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
  expect(named).toContain("orpheum.pictureBufferEvidence");
  // A key's old name, which the mover alone names, is moved and cleared (renamed-keys.test.ts).
  const oldNames = new Set(renamedKeys.map(({ from }) => from));
  expect([...named].filter((key) => !isClientKey(key) && !oldNames.has(key))).toEqual([]);
});

it("keeps what a device has shown of its picture buffer, which it shows only by playing (D494, D651)", () => {
  expect(isClientKey("orpheum.pictureBufferEvidence")).toBe(true);
});

it("keeps every key a session on the core's own origin writes, its prefix joined to each in code", () => {
  const items = new Map<string, string>();
  const session = createSession(
    {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
      removeItem: (key) => {
        items.delete(key);
      },
    },
    ownOriginPrefix,
  );
  session.signIn("token", { deviceId: 3, deviceSecret: "proof", locator: "locator" });
  session.noteKnownAs("person", true);
  expect(items.size).toBeGreaterThan(4);
  expect([...items.keys()].filter((key) => !isClientKey(key))).toEqual([]);
});

it("clears what an older release kept, and nothing of another's", () => {
  expect(isClientKey("orpheum.discovery.core")).toBe(false);
  expect(isClientKey("orpheum.audioOutput")).toBe(false);
  expect(isClientKey("orpheum.together.audioOutput")).toBe(false);
  // The site a check once named (D781 §4): the dead ends' is the start's alone now (D807 §5).
  expect(isClientKey("orpheum.together.namedSite")).toBe(false);
  expect(isClientKey("orpheum.core.k7xq2.session")).toBe(true);
  expect(isClientKey("orpheum.loader.core")).toBe(true);
  expect(isClientKey("orpheum.together.viewer")).toBe(true);
});
