// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";
import { afterEach, describe, expect, it } from "vitest";

import { ChromecastEntry } from "./chromecast-entry.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("ChromecastEntry", () => {
  it("names Chromecast alone, the one picker Chrome offers, never AirPlay (the owner, 2026-12-18)", async () => {
    mounted = await mount(
      withServices(<ChromecastEntry isStale={false} onCast={() => undefined} />),
    );
    expect(mounted.container.textContent).toBe("Find Chromecast…");
  });
});
