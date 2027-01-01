// SPDX-License-Identifier: MPL-2.0

import type { afterEach, beforeEach, vi } from "vitest";

import { applyDisplayCalibrationHere } from "./display-calibration.ts";

/**
 * An LG television's user agent, webOS's: a television's (device-description.ts) and no Fire TV's, which
 * differs from the rest in what its Silk asks (local-network-note.ts).
 */
const televisionAgent =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36 WebAppManager";

/** Makes the test that calls it run on a television from here on, until the answer's mockRestore. */
function onTelevisionNow(mock: typeof vi): { mockRestore: () => void } {
  return mock.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(televisionAgent);
}

/**
 * Makes each test of the file it is called in run on a television (layout-decision.ts's television form
 * answered yes), where the shell draws a television's navigation (D722 §11), at the margins a
 * television's start sets (D814 §1). The test file passes vitest's own, which no file but a test's
 * may import.
 */
export function onTelevision(vitest: {
  readonly vi: typeof vi;
  readonly beforeEach: typeof beforeEach;
  readonly afterEach: typeof afterEach;
}): void {
  let agent: { mockRestore: () => void } | undefined;
  vitest.beforeEach(() => {
    agent = onTelevisionNow(vitest.vi);
    applyDisplayCalibrationHere();
  });
  vitest.afterEach(() => {
    agent?.mockRestore();
    applyDisplayCalibrationHere();
  });
}
