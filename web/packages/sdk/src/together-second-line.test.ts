// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { readTogetherMessage } from "./together.ts";

describe("reading a group's second line", () => {
  it("reads the second line of what plays, an episode's show and numbers and a film's year and genres (D787 §9)", () => {
    const read = (fields: string): unknown => {
      const result = readTogetherMessage(
        `{"type":"group","seq":3,"group":{"state":"playing","positionMs":0,"rate":1,"fileId":2,${fields}}}`,
      );
      return result.outcome === "read" && result.message.type === "group"
        ? result.message.group
        : result;
    };
    expect(read('"showName":"Brass Arena","seasonNumber":1,"episodeNumber":4')).toMatchObject({
      showName: "Brass Arena",
      seasonNumber: 1,
      episodeNumber: 4,
    });
    expect(read('"year":1995,"genres":["Crime","Drama"]')).toMatchObject({
      year: 1995,
      genres: ["Crime", "Drama"],
    });
    expect(read('"genres":"Crime"')).toMatchObject({ outcome: "refused" });
  });
});
