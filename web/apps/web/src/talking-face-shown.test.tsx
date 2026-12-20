// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { personColourOf } from "./person-chip.tsx";
import { feedSession, noteOthersTalking, noteTalking } from "./session-store.ts";
import { TalkingFace } from "./talking-face-shown.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";

const credential = "talking-face-test";

let mounted: Mounted | undefined;
let detach: (() => void) | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  detach?.();
  detach = undefined;
  noteOthersTalking(credential, undefined);
  noteTalking(credential, undefined);
  forgetMembership(browserStorage(), "viewer");
});

/** The face drawn for a guest in a session of Ann (them), Dan and Kim, Kim having joined second. */
async function drawnInASession(): Promise<Mounted> {
  keepMembership(browserStorage(), "viewer", { sessionId: 5, credential });
  const snapshot = {
    status: "connected",
    memberId: 1,
    isHost: false,
    roster: [
      { id: 1, name: "Ann", joinOrder: 0, isHost: false, devices: [] },
      { id: 2, name: "Dan", joinOrder: 4, isHost: true, devices: [] },
      { id: 3, name: "Kim", joinOrder: 1, isHost: false, devices: [] },
    ],
  } as unknown as TogetherSnapshot;
  mounted = await mount(withServices(<TalkingFace />));
  // Fed once drawn: each test mount forgets the store (session-store.ts, resetOnEachTestMount).
  await act(async () => {
    detach = feedSession(credential, {
      subscribe: () => () => undefined,
      snapshot: () => snapshot,
    });
    await Promise.resolve();
  });
  return mounted;
}

/** Tells the store who of the others this tab hears talking. */
async function heard(memberIds: readonly number[]): Promise<void> {
  await act(async () => {
    noteOthersTalking(credential, memberIds);
    await Promise.resolve();
  });
}

/** The face drawn, or null. */
function face(on: Mounted): HTMLElement | null {
  return on.container.querySelector<HTMLElement>(".talking-face");
}

describe("the talking face over the film (R57)", () => {
  it("shows nothing before another talks", async () => {
    const on = await drawnInASession();
    expect(face(on)).toBeNull();
  });

  it("shows the one who talks, in their colour, ringed", async () => {
    const on = await drawnInASession();
    await heard([3]);
    expect(face(on)?.hasAttribute("data-talking")).toBe(true);
    const chip = face(on)?.querySelector(".person-chip");
    expect(chip?.textContent).toBe("K");
    expect(chip?.getAttribute("data-colour")).toBe(String(personColourOf(1)));
    expect(chip?.hasAttribute("data-talking")).toBe(true);
  });

  it("keeps their face as their talk ends, no longer talking, so that it fades", async () => {
    const on = await drawnInASession();
    await heard([2]);
    await heard([]);
    expect(face(on)).not.toBeNull();
    expect(face(on)?.hasAttribute("data-talking")).toBe(false);
    expect(face(on)?.textContent).toBe("D");
  });

  it("never shows this tab's own person talking", async () => {
    const on = await drawnInASession();
    await act(async () => {
      noteTalking(credential, true);
      await Promise.resolve();
    });
    expect(face(on)).toBeNull();
  });
});
