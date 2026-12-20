// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";
import "./now-playing-words.ts";

import { describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import { stopConsequence } from "./now-playing-close.tsx";

describe("the words of a host's close, asked first (D766 §B12)", () => {
  it("says one other's name with is, and many with are, count being all of them", () => {
    const t = i18n.getFixedT("en");
    expect(stopConsequence(t, { names: ["Ada"], count: 2 })).toBe(
      "Ada is watching with you. Closing stops the film for all 2 of you and ends the session.",
    );
    expect(stopConsequence(t, { names: ["Ada", "Grace"], count: 3 })).toBe(
      "Ada and Grace are watching with you. Closing stops the film for all 3 of you and ends the session.",
    );
  });
});
