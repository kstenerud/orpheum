// SPDX-License-Identifier: MPL-2.0

import type { afterEach, beforeEach, vi } from "vitest";

/**
 * Makes each test of the file it is called in run in a window of a phone's width (device-description.ts's
 * narrow query answered yes, every other no), where the shell draws its bar of tabs (D722 §1). The test
 * file passes vitest's own, which no file but a test's may import.
 */
export function atPhoneWidth(vitest: {
  readonly vi: typeof vi;
  readonly beforeEach: typeof beforeEach;
  readonly afterEach: typeof afterEach;
}): void {
  vitest.beforeEach(() => {
    vitest.vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 599px)",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  vitest.afterEach(() => {
    vitest.vi.unstubAllGlobals();
  });
}
