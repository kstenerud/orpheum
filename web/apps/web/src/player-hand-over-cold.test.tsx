// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { PlayerHandOver } from "./player-hand-over.tsx";
import { playHereFrom, startHandOver } from "./session-store.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

// One test alone in its file: each file loads its modules afresh, so the card's code is still to
// come when the hand-over is first asked, as on a phone opening the player.
describe("the hand-over asked before its card's code has come (PlayerHandOver)", () => {
  it("keeps the pad in the card's place while the card's code comes after the player's, then the card", async () => {
    mounted = await mount(
      withServices(<PlayerHandOver shows="waiting" otherwise="the pad" />, servedBy({})),
    );
    const drawn = (): string | undefined =>
      mounted?.container.querySelector(".cast-hand-over-note__title")?.textContent ??
      mounted?.container.textContent ??
      undefined;
    playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
    act(() => {
      startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
    });
    expect(drawn()).toBe("the pad");
    await settleUntil(() => drawn() === "Waiting for Den TV · 30 s");
  });
});
