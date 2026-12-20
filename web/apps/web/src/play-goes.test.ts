// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { isFilmOn, type PlayGoes } from "./play-goes.ts";

/** Nothing on: no cast from this device, no session this tab is in playing anything. */
const nothing: PlayGoes = { castTo: undefined, castFileId: 0, sessionFileId: 0 };

describe("whether a film is on now, as the one Play reads it (D755 §3)", () => {
  it("is on while cast from this device, or while the session this tab is in plays it", () => {
    expect(isFilmOn(nothing, 4)).toBe(false);
    expect(isFilmOn({ ...nothing, castTo: "Bedroom TV", castFileId: 4 }, 4)).toBe(true);
    expect(isFilmOn({ ...nothing, castTo: "Bedroom TV", castFileId: 8 }, 4)).toBe(false);
    expect(isFilmOn({ ...nothing, sessionFileId: 4 }, 4)).toBe(true);
    expect(isFilmOn({ ...nothing, sessionFileId: 8 }, 4)).toBe(false);
  });

  it("is not on by a film a cast was once of, its receiver gone", () => {
    expect(isFilmOn({ ...nothing, castFileId: 4 }, 4)).toBe(false);
  });
});
