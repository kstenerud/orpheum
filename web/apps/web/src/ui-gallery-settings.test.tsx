// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { mount, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { GallerySettings } from "./ui-gallery-settings.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

it("draws a sign-in's lapse at most a year, the server's ceiling (D861)", async () => {
  mounted = await mount(withInputLayer(<GallerySettings />));
  const field = mounted.container.querySelector("#setting-sessionIdleExpiryHours input");
  expect(field?.getAttribute("aria-label")).toBe(
    "A sign-in lapses unused after (days), from 1 to 365",
  );
});
