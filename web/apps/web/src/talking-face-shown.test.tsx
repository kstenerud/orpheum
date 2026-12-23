// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import "./i18n.ts";

import { browserStorage } from "./browser-storage.ts";
import { personColourOf } from "./person-chip.tsx";
import { UprightOverThePicture } from "./phone-player.tsx";
import { feedSession, noteOthersTalking, noteTalking } from "./session-store.ts";
import { TalkingFace } from "./talking-face-shown.tsx";
import { TalkingFaceSwitch } from "./talking-face-switch.tsx";
import { forgetTalkingFaceChoice, isTalkingFaceHiddenKey } from "./talking-face-choice.ts";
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
  browserStorage().removeItem(isTalkingFaceHiddenKey);
  forgetTalkingFaceChoice();
});

/** The face drawn for a guest in a session of Ann (them), Dan and Kim, Kim having joined second. */
async function drawnInASession(drawn: JSX.Element = <TalkingFace />): Promise<Mounted> {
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
  mounted = await mount(withServices(drawn));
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

  it("shows over the picture of a phone held upright too, where no overlay is drawn", async () => {
    const film = { videoRef: { current: null }, readLinkKbps: () => undefined, failure: undefined };
    const on = await drawnInASession(<UprightOverThePicture film={film} offer={undefined} />);
    await heard([3]);
    expect(face(on)?.hasAttribute("data-talking")).toBe(true);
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

describe("the switch for who talks, Show who's talking (the owner, 2026-12-22; D798)", () => {
  /** The face and its switch, as the player and the session sheet draw them, in a session. */
  async function drawnWithTheSwitch(): Promise<Mounted> {
    return await drawnInASession(
      <>
        <TalkingFace />
        <TalkingFaceSwitch />
      </>,
    );
  }

  /** The switch drawn, or null. */
  function theSwitch(on: Mounted): HTMLButtonElement | null {
    return on.container.querySelector<HTMLButtonElement>('button[role="switch"]');
  }

  it("is on to begin with, named for what it shows", async () => {
    const on = await drawnWithTheSwitch();
    expect(theSwitch(on)?.textContent).toContain("Show who's talking");
    expect(theSwitch(on)?.getAttribute("aria-checked")).toBe("true");
  });

  it("hides the face when turned off, kept in this browser, and shows it again when turned on", async () => {
    const on = await drawnWithTheSwitch();
    await heard([3]);
    expect(face(on)).not.toBeNull();
    await act(async () => {
      theSwitch(on)?.click();
      await Promise.resolve();
    });
    expect(face(on)).toBeNull();
    expect(theSwitch(on)?.getAttribute("aria-checked")).toBe("false");
    expect(browserStorage().getItem(isTalkingFaceHiddenKey)).toBe("1");
    await act(async () => {
      theSwitch(on)?.click();
      await Promise.resolve();
    });
    expect(face(on)).not.toBeNull();
    expect(browserStorage().getItem(isTalkingFaceHiddenKey)).toBeNull();
  });

  it("keeps the face hidden on the next page, read from this browser's storage", async () => {
    browserStorage().setItem(isTalkingFaceHiddenKey, "1");
    forgetTalkingFaceChoice();
    const on = await drawnWithTheSwitch();
    await heard([3]);
    expect(face(on)).toBeNull();
    expect(theSwitch(on)?.getAttribute("aria-checked")).toBe("false");
  });

  it("is not offered outside a session", async () => {
    mounted = await mount(withServices(<TalkingFaceSwitch />));
    expect(theSwitch(mounted)).toBeNull();
  });
});
