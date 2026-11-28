// SPDX-License-Identifier: MPL-2.0

/**
 * The one note in a picture's centre, as a real browser lays it out at a phone's width and a wide
 * one: as wide as its words up to the picture less one side room, wrapping downward, never past the
 * picture; and each note over a film placed by it (the owner, 2026-11-28).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { JSX, ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { CastSign } from "./cast-sign.tsx";
import { CentreNote } from "./centre-note.tsx";
import { Pill } from "./pill.tsx";
import { ReopeningNote } from "./reopening-note.tsx";
import { StartRefusedShown } from "./start-refused-shown.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

/** The side room either side of a note: --space-3. */
const room = 12;

const long =
  "Words long enough that no phone's picture holds them on one line, so they wrap onto more";

/** A picture as wide as the window, the film's shape, holding what is given. */
function Picture(props: { readonly children: ReactNode }): JSX.Element {
  return (
    <div className="test-picture" style={{ position: "relative", aspectRatio: "16 / 9" }}>
      {props.children}
    </div>
  );
}

function box(mounted: Mounted, selector: string): DOMRect {
  const found = mounted.container.querySelector(selector);
  if (found === null) {
    throw new Error(`no ${selector} drawn`);
  }
  return found.getBoundingClientRect();
}

describe("a note in a picture's centre (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it.each([360, 1280])("centres a short note in the picture at %ipx", async (width) => {
    await page.viewport(width, 800);
    mounted = await mount(
      <Picture>
        <CentreNote className="test-note">
          <Pill>Volume 70 %</Pill>
        </CentreNote>
      </Picture>,
    );
    const picture = box(mounted, ".test-picture");
    const words = box(mounted, ".test-note .pill");
    expect(
      Math.abs(words.left + words.width / 2 - (picture.left + picture.width / 2)),
    ).toBeLessThan(1);
    expect(
      Math.abs(words.top + words.height / 2 - (picture.top + picture.height / 2)),
    ).toBeLessThan(1);
  });

  it.each([360, 1280])("wraps long words downward inside the side room at %ipx", async (width) => {
    await page.viewport(width, 800);
    mounted = await mount(
      <Picture>
        <CentreNote className="test-short">
          <Pill>Paused</Pill>
        </CentreNote>
        <CentreNote className="test-long">
          <Pill>{width === 360 ? long : `${long}, ${long}, ${long}`}</Pill>
        </CentreNote>
      </Picture>,
    );
    const picture = box(mounted, ".test-picture");
    const short = box(mounted, ".test-short .pill");
    const words = box(mounted, ".test-long .pill");
    expect(words.left).toBeGreaterThanOrEqual(picture.left + room - 0.5);
    expect(words.right).toBeLessThanOrEqual(picture.right - room + 0.5);
    expect(words.height).toBeGreaterThan(short.height);
    // Its first line where a one-line note's is: it grows downward.
    expect(Math.abs(words.top - short.top)).toBeLessThan(1);
  });

  // Each drew its own place, the cast's page's with no side room at all, so long words met the
  // picture's edges there.
  it.each(["castee-play__centre", "chromecast-connecting"] as const)(
    "keeps a cast's sign as the %s inside the side room on a phone",
    async (where) => {
      await page.viewport(360, 800);
      mounted = await mount(
        <Picture>
          <CastSign where={where} words={long} hasSpinner>
            {null}
          </CastSign>
        </Picture>,
      );
      const picture = box(mounted, ".test-picture");
      const words = box(mounted, ".cast-sign .pill");
      expect(words.left).toBeGreaterThanOrEqual(picture.left + room - 0.5);
      expect(words.right).toBeLessThanOrEqual(picture.right - room + 0.5);
    },
  );

  it("places the reopening's note and the start refused's line as one note", async () => {
    await page.viewport(360, 800);
    mounted = await mount(
      <Picture>
        <ReopeningNote />
        <StartRefusedShown isShown />
      </Picture>,
    );
    const notes = mounted.container.querySelectorAll(".centre-note");
    expect(notes).toHaveLength(2);
    const picture = box(mounted, ".test-picture");
    for (const selector of [".play__reopening .pill", ".player-overlay-refused .pill"]) {
      const words = box(mounted, selector);
      expect(words.left).toBeGreaterThanOrEqual(picture.left + room - 0.5);
      expect(
        Math.abs(words.left + words.width / 2 - (picture.left + picture.width / 2)),
      ).toBeLessThan(1);
    }
  });
});
