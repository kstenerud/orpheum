// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { reachOf } from "./take-over.ts";

describe("where a film taken over resumes (D872 §3, §4, D873 §2)", () => {
  it("resumes on this screen a film the other device played on its own", () => {
    expect(reachOf(undefined, false, false)).toBe("here");
  });

  it("follows on an Orpheum receiver this device reaches, and warns for one it does not", () => {
    expect(reachOf({ kind: "orpheum", name: "Attic TV", isReachable: true }, false, false)).toBe(
      "follows",
    );
    expect(reachOf({ kind: "orpheum", name: "Attic TV", isReachable: false }, true, true)).toBe(
      "unreachable",
    );
  });

  it("follows a Google Cast receiver whose cast follows, from any browser (D871 §6)", () => {
    const chromecast = { kind: "googleCast", name: "Chromecast 2", isReachable: true } as const;
    expect(reachOf(chromecast, false, false)).toBe("follows");
  });

  it("casts again to a Google Cast receiver only from a browser that casts to one, by its name", () => {
    const chromecast = { kind: "googleCast", name: "Chromecast 2", isReachable: false } as const;
    expect(reachOf(chromecast, true, false)).toBe("googleCast");
    expect(reachOf(chromecast, false, true)).toBe("unreachable");
    expect(reachOf({ ...chromecast, name: "" }, true, false)).toBe("unreachable");
  });

  it("casts again to AirPlay only from a browser that offers it", () => {
    const airPlay = { kind: "airPlay", isReachable: false } as const;
    expect(reachOf(airPlay, false, true)).toBe("airPlay");
    expect(reachOf(airPlay, true, false)).toBe("unreachable");
  });
});
