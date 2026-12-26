// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { PersonChip, personColourCount, personColourOf, PersonRow } from "./person-chip.tsx";
import { chipLetter } from "./person-letter.ts";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("a person's letters and colour (D740 §2, D757)", () => {
  it("gives one letter, a capital, even where first letters are the same (D757)", () => {
    expect(["dan", "Karl", "Kim", "  eve "].map(chipLetter)).toEqual(["D", "K", "K", "E"]);
  });

  it("gives one wide letter alone", () => {
    expect(["鶴子", "김민"].map(chipLetter)).toEqual(["鶴", "김"]);
  });

  it("keeps a letter whole as a reader sees it: an accent written apart, a joined emoji", () => {
    expect(chipLetter("e\u0301mile")).toBe("E\u0301");
    expect(chipLetter("👩‍👩‍👧 Sam")).toBe("👩‍👩‍👧");
  });

  it("gives a question mark for an empty name", () => {
    expect(["", "   "].map(chipLetter)).toEqual(["?", "?"]);
  });

  it("gives each of eight who join one after another a colour of their own, the ninth the first's again", () => {
    const colours = [0, 1, 2, 3, 4, 5, 6, 7].map(personColourOf);
    expect(personColourCount).toBe(8);
    expect(new Set(colours).size).toBe(personColourCount);
    expect(colours.every((colour) => colour >= 1 && colour <= personColourCount)).toBe(true);
    expect(personColourOf(0)).toBe(1);
    expect(personColourOf(8)).toBe(personColourOf(0));
  });
});

/** The chip drawn alone, as props give it. */
async function chipOf(props: Parameters<typeof PersonChip>[0]): Promise<HTMLElement | null> {
  mounted = await mount(<PersonChip {...props} />);
  return mounted.container.querySelector<HTMLElement>(".person-chip");
}

describe("PersonChip", () => {
  it("shows the letters in the colour of the join order, hidden from a screen reader", async () => {
    const chip = await chipOf({ letters: "Ka", joinOrder: 2 });
    expect(chip?.textContent).toBe("Ka");
    expect(chip?.dataset["colour"]).toBe(String(personColourOf(2)));
    expect(chip?.getAttribute("aria-hidden")).toBe("true");
    expect(chip?.hasAttribute("data-talking")).toBe(false);
    expect(chip?.hasAttribute("data-invited")).toBe(false);
  });

  it("carries the weak-signal mark while the person's connection is poor, and not otherwise (D740 §10)", async () => {
    const poor = await chipOf({ letters: "A", joinOrder: 0, isLinkPoor: true });
    expect(poor?.querySelector(".weak-signal-icon")).not.toBeNull();
    expect(poor?.textContent).toBe("A");
    mounted?.unmount();
    const fine = await chipOf({ letters: "A", joinOrder: 0 });
    expect(fine?.querySelector(".weak-signal-icon")).toBeNull();
  });

  it("is ringed while the person talks", async () => {
    const chip = await chipOf({ letters: "A", joinOrder: 0, isTalking: true });
    expect(chip?.hasAttribute("data-talking")).toBe(true);
  });

  it("is the dashed chip, uncoloured, for one invited whose join order is not known yet", async () => {
    const chip = await chipOf({ letters: "G", joinOrder: undefined, isInvited: true });
    expect(chip?.hasAttribute("data-invited")).toBe(true);
    expect(chip?.hasAttribute("data-colour")).toBe(false);
  });
});

describe("PersonRow", () => {
  it("draws the chip, the name, and what more is said under it", async () => {
    mounted = await mount(
      <PersonRow chip={<PersonChip letters="B" joinOrder={1} />} detail="Can play and pause">
        Bo
      </PersonRow>,
    );
    const row = mounted.container.querySelector(".person-row");
    expect(row?.querySelector(".person-chip")?.textContent).toBe("B");
    expect(row?.querySelector(".person-row__name")?.textContent).toBe("Bo");
    expect(row?.querySelector(".person-row__detail")?.textContent).toBe("Can play and pause");
  });

  it("has no line under the name where nothing more is said", async () => {
    mounted = await mount(<PersonRow chip={null}>Bo</PersonRow>);
    expect(mounted.container.querySelector(".person-row__detail")).toBeNull();
  });
});
