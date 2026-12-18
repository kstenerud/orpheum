// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { i18n } from "./i18n.ts";
import { destinationText, type PlayGoes } from "./play-goes.ts";

/** A Play that goes nowhere but here, no session hosted. */
const here: PlayGoes = { castTo: undefined, castFileId: 0, isHosting: false, withNames: [] };

describe("the Play button's right part's words (D740 §1)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("says on this device, and on this TV on a television (D740's board 41)", () => {
    const t = i18n.t.bind(i18n);
    expect(destinationText(t, here)).toBe("on this device");
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    expect(destinationText(t, here)).toBe("on this TV");
    expect(destinationText(t, { ...here, isHosting: true })).toBe("on this TV · together");
    expect(destinationText(t, { ...here, castTo: "Bedroom TV" })).toBe("on Bedroom TV");
  });
});
