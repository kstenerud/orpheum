// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlayerHandOver } from "./player-hand-over.tsx";
import { HandOverCard } from "./player-hand-over-code.tsx";
import { castTakenWithinMs } from "./session-output.ts";
import { closeSessionPanel, useSessionSheetOpen } from "./session-panel-open.ts";
import { endHandOver, playHereFrom, readSessionOutput, startHandOver } from "./session-store.ts";
import {
  buttonNamed,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  mounted?.unmount();
  mounted = undefined;
});

/**
 * Lets the card's code come on the real clock: it loads after the player's (player-hand-over-code.tsx),
 * once a file, and a load begun under the test's clock waited on it for good.
 */
async function cardCodeCome(): Promise<void> {
  const drawn = await mount(
    withServices(
      <HandOverCard
        castId={1}
        phase={{ phase: "declined", screen: "Den TV" }}
        onPick={() => undefined}
        whileLoading={null}
      />,
      servedBy({}),
    ),
  );
  await settleUntil(() => titleOf(drawn.container) !== undefined);
  drawn.unmount();
}

/**
 * The card mounted in a player whose server answers a cast's end, what it hears kept in heard; the
 * clock the test's from then on, the mount having settled on the real one, the card's code come.
 */
async function cardOf(
  heard: Heard[] = [],
  card: JSX.Element = <PlayerHandOver shows="every" />,
): Promise<HTMLElement> {
  await cardCodeCome();
  vi.spyOn(performance, "now").mockImplementation(() => Date.now());
  mounted = await mount(withServices(card, servedBy({ "POST /me/casts/7/end": [200, {}] }, heard)));
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  return mounted.container;
}

/** The session sheet's section as opened now, written out where the test reads it. */
function SheetSeen(): JSX.Element {
  return <output className="sheet-seen">{useSessionSheetOpen()?.section}</output>;
}

/** The card's title, or undefined where none shows. */
function titleOf(card: HTMLElement): string | undefined {
  return card.querySelector(".cast-hand-over-note__title")?.textContent ?? undefined;
}

/** Moves the clock on by ms, the card drawn again. */
async function waitMs(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("the hand-over's card in the player (R33, R34, D752 §12)", () => {
  it("counts down the 30 s from when it was asked, the film playing here meanwhile", async () => {
    const card = await cardOf();
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    const before = readSessionOutput();
    expect(titleOf(card)).toBeUndefined();
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
    });
    await waitMs(0); // the card is drawn
    expect(titleOf(card)).toBe("Waiting for Den TV · 30 s");
    await waitMs(10_000);
    expect(titleOf(card)).toBe("Waiting for Den TV · 20 s");
    expect([readSessionOutput().round, readSessionOutput().back]).toEqual([
      before.round,
      before.back,
    ]);
  });

  it("says the screen did not answer at 30 s, the film still here where it played", async () => {
    const card = await cardOf();
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    const before = readSessionOutput();
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
    });
    await waitMs(castTakenWithinMs);
    expect(titleOf(card)).toBe("Den TV didn't answer");
    const after = readSessionOutput();
    expect([after.where.kind, after.round, after.back]).toEqual([
      "here",
      before.round,
      before.back,
    ]);
  });

  it("says the screen said no, the film still here", async () => {
    const card = await cardOf();
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    const before = readSessionOutput();
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
      endHandOver(7, "declined");
    });
    await waitMs(0);
    expect(titleOf(card)).toBe("Den TV said no.");
    const after = readSessionOutput();
    expect([after.where.kind, after.round, after.back]).toEqual([
      "here",
      before.round,
      before.back,
    ]);
  });

  it("on Cancel, stops the cast and puts the card away, the film still here", async () => {
    const heard: Heard[] = [];
    const card = await cardOf(heard);
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    const before = readSessionOutput();
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
    });
    await waitMs(0);
    vi.useRealTimers(); // the end asked of the server settles on the real clock
    await click(buttonNamed(card, "Cancel"));
    expect(titleOf(card)).toBeUndefined();
    const after = readSessionOutput();
    expect(after).toMatchObject({ where: { kind: "here" }, ended: undefined });
    expect([after.round, after.back]).toEqual([before.round, before.back]);
    expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /me/casts/7/end"]);
  });

  // The session sheet is the one place a screen is chosen (D752 §4): no picker of the card's own.
  it.each(["Pick another", "Try again"])(
    "on %s, puts the card away and opens the session sheet at Playing on, no dialog of its own",
    async (button) => {
      const card = await cardOf(
        [],
        <>
          <PlayerHandOver shows="every" />
          <SheetSeen />
        </>,
      );
      playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
      act(() => {
        startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
        endHandOver(7, "declined");
      });
      await waitMs(0);
      vi.useRealTimers();
      try {
        await click(buttonNamed(card, button));
        expect([
          titleOf(card),
          card.querySelector(".sheet-seen")?.textContent,
          card.querySelector("dialog"),
        ]).toEqual([undefined, "playingOn", null]);
      } finally {
        act(closeSessionPanel);
      }
    },
  );
});

describe("the hand-over's card split between the phone's pad and the film (R44)", () => {
  /** What is drawn: the card's title, else what stands in its place. */
  function drawnIn(card: HTMLElement): string {
    return titleOf(card) ?? card.textContent;
  }

  it("in the pad's place, the asking's card alone, the pad before and after it", async () => {
    const card = await cardOf([], <PlayerHandOver shows="waiting" otherwise="the pad" />);
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    expect(drawnIn(card)).toBe("the pad");
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
    });
    await waitMs(0);
    expect(drawnIn(card)).toBe("Waiting for Den TV · 30 s");
    act(() => {
      endHandOver(7, "declined");
    });
    await waitMs(0);
    expect(drawnIn(card)).toBe("the pad");
  });

  it("over the film beside the phone's pad, the outcome's card alone, not a second asking's", async () => {
    const card = await cardOf([], <PlayerHandOver shows="outcomes" />);
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
    });
    await waitMs(0);
    expect(drawnIn(card)).toBe("");
    act(() => {
      endHandOver(7, "declined");
    });
    await waitMs(0);
    expect(drawnIn(card)).toBe("Den TV said no.");
  });
});
