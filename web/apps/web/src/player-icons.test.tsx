// SPDX-License-Identifier: MPL-2.0

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SubtitlesIcon } from "./player-icons.tsx";

describe("the Audio & subtitles icon (the owner, 2027-01-01, design A2b)", () => {
  it("is a speech bubble, the oval with its two lines cut out, its point a shape of its own", () => {
    const paths = [...renderToStaticMarkup(<SubtitlesIcon />).matchAll(/<path([^>]*)>/gu)].map(
      (match) => match[1] ?? "",
    );
    const attribute = (path: string | undefined, name: string): string | null =>
      new RegExp(`\\b${name}="([^"]*)"`, "u").exec(path ?? "")?.[1] ?? null;
    expect(paths.map((path) => attribute(path, "fill-rule"))).toEqual(["evenodd", null]);
    // The oval and the lines cut out of it, evenodd.
    expect(attribute(paths[0], "d")).toBe(
      "M12 2a10 8 0 1 1 0 16 10 8 0 1 1 0-16zM6.5 6.5v2h11v-2zm2.5 4.5v2h6v-2z",
    );
    // The point, down to the left: in the oval's path, evenodd cut a hole where the two overlap.
    expect(attribute(paths[1], "d")).toBe("M4.2 13.9 4.8 22.4 10.7 17.3z");
  });
});
