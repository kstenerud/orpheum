// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { linkShareForQuality } from "./moving-down.ts";

/** What the test reads of node:fs: the client's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** Reads one of the files of values the core's tests hold its own side to (D642). */
async function sharedFile(pathFromRoot: string): Promise<unknown> {
  const { readFileSync } = await vi.importActual<FileReading>("node:fs");
  return JSON.parse(readFileSync(new URL(`../../../../${pathFromRoot}`, import.meta.url), "utf8"));
}

describe("the share of the link a quality may take before the settings are read", () => {
  it("is the setting's starting value, by the file the core's tests read too (D642)", async () => {
    const starts = await sharedFile("internal/core/settings/testdata/client-starts.json");
    expect(starts).toMatchObject({ linkShareForQuality });
  });
});
