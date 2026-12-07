// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import { charactersIn, firstCharacters, lastCharacters } from "./characters.ts";

/** What the test reads of node:fs: the SDK's own types know no Node, as it runs in a browser. */
interface FileReading {
  readonly readFileSync: (file: URL, encoding: "utf8") => string;
}

/**
 * The texts Go's internal/platform/chars counts and cuts too: each its piece so many times, its
 * characters, and how many of its pieces a cut to most keeps from its start and from its end.
 */
interface TextVectors {
  readonly texts: readonly {
    readonly name: string;
    readonly piece: string;
    readonly times: number;
    readonly characters: number;
    readonly most: number;
    readonly first: number;
    readonly last: number;
  }[];
}

const vectors = JSON.parse(
  (await vi.importActual<FileReading>("node:fs")).readFileSync(
    new URL("../../../../internal/platform/chars/testdata/characters.json", import.meta.url),
    "utf8",
  ),
) as TextVectors;

describe("text bounded by characters, as the core bounds it", () => {
  it("counts each text's characters as the vectors the core's chars reads say", () => {
    expect(vectors.texts.length).toBeGreaterThan(0);
    for (const vector of vectors.texts) {
      expect(charactersIn(vector.piece.repeat(vector.times)), vector.name).toBe(vector.characters);
    }
  });

  it("cuts each text to its first and last characters as the vectors say, never inside one", () => {
    for (const vector of vectors.texts) {
      const text = vector.piece.repeat(vector.times);
      expect(firstCharacters(text, vector.most), vector.name).toBe(
        vector.piece.repeat(vector.first),
      );
      expect(lastCharacters(text, vector.most), vector.name).toBe(vector.piece.repeat(vector.last));
    }
  });
});
