// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NowPlayingPlace } from "./now-playing-place-code.tsx";

describe("the bar's place while its code comes (flakes.md F20)", () => {
  it("is marked as code loading, so a page's markup is taken only once the bar has come", () => {
    const markup = renderToString(<NowPlayingPlace form="rail" hasFilm={false} />);
    expect(markup).toContain("data-screen-loading");
    expect(markup).not.toContain('class="now-playing');
  });
});
