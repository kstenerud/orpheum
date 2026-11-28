// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";
import "./chromecast-connecting.css";
import "./play-castee.css";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CastSign } from "./cast-sign.tsx";
import { ActionPill } from "./pill.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

describe("a cast's sign in a picture's centre (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // The film's picture drew its own sign, Cancel beside the words; the cast's page then drew
  // another, Cancel under them: one start laid out two ways, one after the other.
  it.each(["chromecast-connecting", "castee-play__centre"] as const)(
    "puts Cancel on the line under its words, centred, as the %s",
    async (where) => {
      await page.viewport(1280, 800);
      mounted = await mount(
        <div style={{ position: "relative", width: "60rem", height: "30rem" }}>
          <CastSign where={where} words="Connecting to the television…" hasSpinner>
            <ActionPill isDangerous onPress={() => undefined}>
              Cancel
            </ActionPill>
          </CastSign>
        </div>,
      );
      const words = mounted.container.querySelector(".cast-sign .pill")?.getBoundingClientRect();
      const cancel = mounted.container.querySelector(".cast-sign button")?.getBoundingClientRect();
      if (words === undefined || cancel === undefined) {
        throw new Error("no sign drawn");
      }
      expect(cancel.top).toBeGreaterThanOrEqual(words.bottom);
      expect(
        Math.abs(cancel.left + cancel.width / 2 - (words.left + words.width / 2)),
      ).toBeLessThan(1);
    },
  );
});
