// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { groupName, placeCode, type PlaceWords } from "./episode-place.ts";

/** Words that show which of them was used, and with what. */
const words: PlaceWords = {
  episodeCode: (season, number) => `code ${String(season)}/${String(number)}`,
  episode: (number) => `run ${String(number)}`,
  groupPlace: (group, number) => `${group} at ${String(number)}`,
  part: (number) => `part ${String(number)}`,
  specials: "specials",
  season: (season) => `season ${String(season)}`,
};

describe("an episode's place, in the words it is given", () => {
  const place = { groupNumber: 2, numberInGroup: 3 };

  it("is its code in aired, and where no ordering is named", () => {
    expect(placeCode(words, "aired", place)).toBe("code 2/3");
    expect(placeCode(words, undefined, place)).toBe("code 2/3");
  });

  it("is its number alone in an ordering of one run", () => {
    expect(placeCode(words, "absolute", { ...place, isOnlyGroup: true })).toBe("run 3");
  });

  it("is its group's name and its number in it in another ordering, the group a part where unnamed", () => {
    expect(placeCode(words, "dvd", { ...place, groupName: "Disc 2" })).toBe("Disc 2 at 3");
    expect(placeCode(words, "dvd", place)).toBe("part 2 at 3");
  });
});

describe("a group's name, in the words it is given", () => {
  it("is a season in aired, season 0 the specials", () => {
    expect(groupName(words, "aired", { number: 2 })).toBe("season 2");
    expect(groupName(words, undefined, { number: 0 })).toBe("specials");
  });

  it("is the ordering's own name in another, else a part", () => {
    expect(groupName(words, "dvd", { number: 2, name: "Disc 2" })).toBe("Disc 2");
    expect(groupName(words, "dvd", { number: 0 })).toBe("part 0");
  });
});
