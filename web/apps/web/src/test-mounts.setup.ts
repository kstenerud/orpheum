// SPDX-License-Identifier: MPL-2.0

/**
 * Every test file that draws a tree, unit and browser alike, starts each test with none left up by
 * the one before (test-mounts.ts). Registered before a file's own hooks, so it runs after them.
 */
import { afterEach } from "vitest";

import { takeDownLeftMounts } from "./test-mounts.ts";

afterEach(() => {
  takeDownLeftMounts();
});
