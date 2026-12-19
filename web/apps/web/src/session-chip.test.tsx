// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionChip, type SessionChipState } from "./session-chip.tsx";
import { buttonNamed, click, mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The chip drawn for state: its name, its words and whether it is lit. */
async function chipOf(
  state: SessionChipState,
  isCompact = false,
): Promise<{ name: string | null; words: string; isLit: boolean; isCompact: boolean }> {
  mounted = await mount(
    <SessionChip state={state} isCompact={isCompact} onPress={() => undefined} />,
  );
  const chip = mounted.container.querySelector(".session-chip");
  const result = {
    name: chip?.getAttribute("aria-label") ?? null,
    words: chip?.textContent ?? "",
    isLit: chip?.classList.contains("session-chip--lit") === true,
    isCompact: chip?.classList.contains("session-chip--compact") === true,
  };
  mounted.unmount();
  mounted = undefined;
  return result;
}

describe("the output chip (R13)", () => {
  it("says This device, unlit, while the film plays here", async () => {
    expect(await chipOf({ kind: "output", output: { where: "here" } })).toEqual({
      name: "Playing on: This device",
      words: "This device",
      isLit: false,
      isCompact: false,
    });
  });

  it("names the screen being handed to, lit", async () => {
    const chip = await chipOf({
      kind: "output",
      output: { where: "handingOver", screen: "Den TV" },
    });
    expect([chip.words, chip.isLit]).toEqual(["→ Den TV…", true]);
  });

  it("names the screen it plays on, lit", async () => {
    const chip = await chipOf({ kind: "output", output: { where: "another", screen: "Den TV" } });
    expect([chip.name, chip.words, chip.isLit]).toEqual(["Playing on: Den TV", "Den TV", true]);
  });
});

describe("the company chip (R13)", () => {
  it("says Alone, unlit, with no one else", async () => {
    const chip = await chipOf({ kind: "company", company: { who: "alone" } });
    expect([chip.name, chip.words, chip.isLit]).toEqual(["Watching with: Alone", "Alone", false]);
  });

  it("counts the others, lit", async () => {
    const chip = await chipOf({ kind: "company", company: { who: "with", count: 2 } });
    expect([chip.words, chip.isLit]).toEqual(["With 2", true]);
  });

  it("says an invite waits, lit", async () => {
    const chip = await chipOf({ kind: "company", company: { who: "invited" } });
    expect([chip.words, chip.isLit]).toEqual(["Invited · waiting", true]);
  });

  it("names a guest's host, lit", async () => {
    const chip = await chipOf({ kind: "company", company: { who: "guest", host: "Sam" } });
    expect([chip.words, chip.isLit]).toEqual(["With Sam", true]);
  });
});

describe("a chip", () => {
  it("draws the phone's smaller pill where compact", async () => {
    expect((await chipOf({ kind: "company", company: { who: "alone" } }, true)).isCompact).toBe(
      true,
    );
  });

  it("opens its section on a press", async () => {
    const onPress = vi.fn();
    mounted = await mount(
      <SessionChip state={{ kind: "company", company: { who: "alone" } }} onPress={onPress} />,
    );
    await click(buttonNamed(mounted.container, "Watching with: Alone"));
    expect(onPress).toHaveBeenCalledOnce();
  });
});
