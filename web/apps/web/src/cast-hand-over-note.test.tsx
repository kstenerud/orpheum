// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CastHandOverNote, secondsLeft } from "./cast-hand-over-note.tsx";
import type { HandOverPhase } from "./player-hand-over-phase.ts";
import { buttonNamed, click, mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The note mounted for state, with a spy for each press. */
async function noteOf(state: HandOverPhase): Promise<{
  readonly note: HTMLElement;
  readonly onCancel: ReturnType<typeof vi.fn>;
  readonly onTryAgain: ReturnType<typeof vi.fn>;
  readonly onPickAnother: ReturnType<typeof vi.fn>;
}> {
  const presses = { onCancel: vi.fn(), onTryAgain: vi.fn(), onPickAnother: vi.fn() };
  mounted = await mount(<CastHandOverNote state={state} {...presses} />);
  return { note: mounted.container, ...presses };
}

describe("the seconds a hand-over shows left (R33)", () => {
  it("rounds up, so it starts at 30 and shows 1 in the last second", () => {
    expect([secondsLeft(30_000), secondsLeft(29_001), secondsLeft(1), secondsLeft(0)]).toEqual([
      30, 30, 1, 0,
    ]);
  });

  it("never goes below 0", () => {
    expect(secondsLeft(-500)).toBe(0);
  });
});

describe("the hand-over's note (R33, R34)", () => {
  it("while waiting, names the screen and the seconds, says where it picks up, and is not read aloud each tick", async () => {
    const { note } = await noteOf({
      phase: "waiting",
      screen: "Den TV",
      leftMs: 24_200,
      sentFromPositionMs: 2_712_000,
    });
    expect(note.querySelector(".cast-hand-over-note__title")?.textContent).toBe(
      "Waiting for Den TV · 25 s",
    );
    expect(note.querySelector(".cast-hand-over-note__detail")?.textContent).toBe(
      "Press OK on the Den TV screen's remote. It'll pick up at 45:12.",
    );
    expect(note.querySelector("output")).toBeNull();
  });

  it("where the film was sent to resume at its kept place, does not say where it picks up", async () => {
    const { note } = await noteOf({
      phase: "waiting",
      screen: "Den TV",
      leftMs: 24_200,
      sentFromPositionMs: undefined,
    });
    expect(note.querySelector(".cast-hand-over-note__detail")).toBeNull();
  });

  it("cancels the hand-over on Cancel", async () => {
    const { note, onCancel } = await noteOf({
      phase: "waiting",
      screen: "Den TV",
      leftMs: 9_000,
      sentFromPositionMs: 0,
    });
    await click(buttonNamed(note, "Cancel"));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("unanswered, says so, that the film is still here, and offers Pick another and Try again", async () => {
    const { note, onTryAgain, onPickAnother } = await noteOf({
      phase: "noAnswer",
      screen: "Den TV",
    });
    expect(note.querySelector("output .cast-hand-over-note__title")?.textContent).toBe(
      "Den TV didn't answer",
    );
    expect(note.querySelector(".cast-hand-over-note__detail")?.textContent).toBe(
      "It may be asleep or on another app. You're still watching here.",
    );
    await click(buttonNamed(note, "Try again"));
    await click(buttonNamed(note, "Pick another"));
    expect([onTryAgain.mock.calls.length, onPickAnother.mock.calls.length]).toEqual([1, 1]);
  });

  it("refused, says the screen said no, on the same card", async () => {
    const { note } = await noteOf({ phase: "declined", screen: "Den TV" });
    expect(note.querySelector("output .cast-hand-over-note__title")?.textContent).toBe(
      "Den TV said no.",
    );
    expect(note.querySelector(".cast-hand-over-note__detail")?.textContent).toBe(
      "You're still watching here.",
    );
    expect(buttonNamed(note, "Try again")).toBeDefined();
  });
});
