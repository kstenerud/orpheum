// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";
import type { components } from "./gen/api.ts";
import { believedCreditsStartMs, creditsStartOf } from "./up-next-lead.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/** The vectors Go's internal/core/library reads too, for CreditsStartOf and believesItsCredits. */
interface CreditsVectors {
  readonly creditsStart: readonly {
    readonly name: string;
    readonly segments: readonly components["schemas"]["SegmentBody"][];
    readonly creditsStartMs?: number;
  }[];
  readonly believed: readonly {
    readonly name: string;
    readonly durationMs: number;
    readonly creditsStartMs?: number;
    readonly believedCreditsStartMs?: number;
  }[];
}

const vectors = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/core/library/testdata/credits-rule.json", import.meta.url),
    "utf8",
  ),
) as CreditsVectors;

describe("the credits rule, twin of the server's", () => {
  it("starts a file's credits at its latest credits segment, as Go's CreditsStartOf (D615 §1)", () => {
    expect(vectors.creditsStart.length).toBeGreaterThan(0);
    for (const vector of vectors.creditsStart) {
      expect(creditsStartOf(vector.segments), vector.name).toBe(vector.creditsStartMs);
    }
  });

  it("believes credits from half of a file on, as Go's FileEnd.believesItsCredits (D615 §4)", () => {
    expect(vectors.believed.length).toBeGreaterThan(0);
    for (const vector of vectors.believed) {
      const ending = {
        positionMs: 0,
        durationMs: vector.durationMs,
        hasEnded: false,
        creditsStartMs: vector.creditsStartMs,
      };
      expect(believedCreditsStartMs(ending), vector.name).toBe(vector.believedCreditsStartMs);
    }
  });
});
