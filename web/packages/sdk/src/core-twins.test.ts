// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { readyAheadOfNextChunkPercent } from "./ready-ahead.ts";
import { gatherAfterReflexiveMs } from "./rtc-connect.ts";
import { grantEvery, maxMessageBytes } from "./rtc-request.ts";
import { clientConnections, requestsPerConnection } from "./rtc-transport-link.ts";
import { pingEveryMs } from "./together-connection.ts";
import { togetherProtocolVersion, unknownKeyCode } from "./together.ts";

/** What the test reads of node:fs: the client's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** Reads one of the files of values the core's tests hold its own side to (D642). */
async function sharedFile(pathFromRoot: string): Promise<unknown> {
  const { readFileSync } = await vi.importActual<FileReading>("node:fs");
  return JSON.parse(readFileSync(new URL(`../../../../${pathFromRoot}`, import.meta.url), "utf8"));
}

describe("what the client keeps equal to the core, by the files both sides' tests read (D642)", () => {
  it("starts ready-ahead at the setting's starting value", async () => {
    const starts = await sharedFile("internal/core/settings/testdata/client-starts.json");
    expect(starts).toMatchObject({ readyAheadOfNextChunkPercent });
  });

  it("keeps its transport's bounds to the core's", async () => {
    const limits = await sharedFile("internal/core/rtcapi/testdata/client-limits.json");
    expect(limits).toMatchObject({
      maxMessageBytes,
      clientConnections,
      requestsPerConnection,
      grantEvery,
      gatherAfterReflexiveMs,
    });
  });

  it("speaks the Watch Together version, pings as often, and knows its unknown-key code, as the core does", async () => {
    const together = await sharedFile("internal/core/api/testdata/together-client.json");
    expect(together).toMatchObject({ pingEveryMs, togetherProtocolVersion, unknownKeyCode });
  });
});
