// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";
import "./chromecast-connecting.css";
import "./play-castee.css";
import "./remote-pad.css";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CastSign } from "./cast-sign.tsx";
import { ActionPill } from "./pill.tsx";
import { PadMenus } from "./remote-pad.tsx";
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

  // The cast's page drew its words alone, then Cancel a moment later, as its session was told: the
  // words moved up to make room.
  it("keeps its words where they are as Cancel comes under them", async () => {
    await page.viewport(1280, 800);
    const sign = (hasCancel: boolean): JSX.Element => (
      // A phone on its side: a picture too short for Cancel's line to fit under the centre.
      <div style={{ position: "relative", width: "20rem", height: "6rem" }}>
        <CastSign where="castee-play__centre" words="Loading on the television…" hasSpinner>
          {hasCancel ? (
            <ActionPill isDangerous onPress={() => undefined}>
              Cancel
            </ActionPill>
          ) : null}
        </CastSign>
      </div>
    );
    const topOf = async (hasCancel: boolean): Promise<number> => {
      mounted = await mount(sign(hasCancel));
      const top = mounted.container.querySelector(".cast-sign .pill")?.getBoundingClientRect().top;
      mounted.unmount();
      mounted = undefined;
      if (top === undefined) {
        throw new Error("no sign drawn");
      }
      return top;
    };
    expect(await topOf(true)).toBe(await topOf(false));
  });

  // A castee says its menus a moment after its page opens: the row, empty, was a few pixels high,
  // and grew under the pad.
  it("has a menus' row as high as a button before it holds one", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(<PadMenus menus={null} />);
    const row = mounted.container.querySelector<HTMLElement>(".remote-pad__menus");
    if (row === null) {
      throw new Error("no row drawn");
    }
    const style = getComputedStyle(row);
    const inside =
      row.getBoundingClientRect().height -
      Number.parseFloat(style.paddingTop) -
      Number.parseFloat(style.paddingBottom);
    expect(inside).toBeGreaterThanOrEqual(44);
  });
});
