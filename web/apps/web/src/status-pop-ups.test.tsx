// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { RosterMember } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { linkLookEveryMs } from "@orpheum/sdk/together-link";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "./i18n.ts";

import { browserStorage } from "./browser-storage.ts";
import { feedSession, noteOthersTalking } from "./session-store.ts";
import { statusPopUpShownMs } from "./status-pop-ups.ts";
import { TalkingFace } from "./talking-face-shown.tsx";
import { forgetTalkingFaceChoice, isTalkingFaceHiddenKey } from "./talking-face-choice.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";
import { followUnheard } from "./voice-unheard.ts";

const credential = "status-pop-ups-test";

let mounted: Mounted | undefined;
let stops: (() => void)[] = [];
let roster: readonly RosterMember[] = [];
const listeners = new Set<() => void>();

/** Ann, this tab's person, and Kim, each on a device of their own. */
const ann: RosterMember = { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] };
const kim: RosterMember = {
  id: 3,
  name: "Kim",
  joinOrder: 1,
  isHost: false,
  devices: [{ id: 30, role: "video" }],
} as unknown as RosterMember;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  for (const stop of stops.reverse()) {
    stop();
  }
  stops = [];
  noteOthersTalking(credential, undefined);
  forgetMembership(browserStorage(), "viewer");
  browserStorage().removeItem(isTalkingFaceHiddenKey);
  forgetTalkingFaceChoice();
  vi.useRealTimers();
});

/** The face drawn for Ann, a guest, the session's people first those given. */
async function drawnWith(first: readonly RosterMember[]): Promise<Mounted> {
  keepMembership(browserStorage(), "viewer", { sessionId: 5, credential });
  roster = first;
  mounted = await mount(withServices(<TalkingFace />));
  // The clock faked once drawn: the mount's settling waits on the real one.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  // Fed once drawn: each test mount forgets the store (session-store.ts, resetOnEachTestMount).
  await act(async () => {
    stops.push(
      feedSession(credential, {
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        snapshot: () =>
          ({
            status: "connected",
            memberId: 1,
            isHost: false,
            roster,
          }) as unknown as TogetherSnapshot,
      }),
    );
    await Promise.resolve();
  });
  return mounted;
}

/** The session's people now those given, as a new roster says. */
async function rosterSays(next: readonly RosterMember[]): Promise<void> {
  roster = next;
  await act(async () => {
    for (const listener of listeners) {
      listener();
    }
    await Promise.resolve();
  });
}

/** Lets ms go by. */
async function after(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** The pop-up's words, or undefined where none shows. */
function popUp(on: Mounted): string | undefined {
  return on.container.querySelector(".talking-face[data-status] .pill__words")?.textContent;
}

/** Kim, with her device's link judged poor or fine. */
function kimsLink(isLinkPoor: boolean): RosterMember {
  return { ...kim, devices: [{ id: 30, role: "video", isLinkPoor }] } as unknown as RosterMember;
}

/** Kim, her device gone without her leaving. */
const kimLost: RosterMember = { ...kim, devices: [], lostAtMs: 1_000 };

describe("a person's status popping up in their talking circle (D867 §3, §12)", () => {
  it("pops up Connection lost as another's last device goes, with their chip, for about five seconds", async () => {
    const on = await drawnWith([ann, kim]);
    expect(popUp(on)).toBeUndefined();
    await rosterSays([ann, kimLost]);
    expect(popUp(on)).toBe("Kim · Connection lost");
    expect(on.container.querySelector(".talking-face .person-chip")?.textContent).toBe("K");
    await after(statusPopUpShownMs - 100);
    expect(popUp(on)).toBe("Kim · Connection lost");
    await after(100);
    expect(popUp(on)).toBeUndefined();
  });

  it("pops up Back only after a lost connection, as a device of theirs returns", async () => {
    const on = await drawnWith([ann, kimLost]);
    expect(popUp(on)).toBeUndefined();
    await rosterSays([ann, kim]);
    expect(popUp(on)).toBe("Kim · Back");
    await after(statusPopUpShownMs);
    await rosterSays([ann, kimsLink(true)]);
    await rosterSays([ann, kim]);
    await after(statusPopUpShownMs);
    expect(popUp(on)).toBeUndefined();
  });

  it("pops up Connection poor for everyone at each change from fine to poor, unthrottled", async () => {
    const on = await drawnWith([ann, kim]);
    await rosterSays([ann, kimsLink(true)]);
    expect(popUp(on)).toBe("Kim · Connection poor");
    await after(statusPopUpShownMs);
    expect(popUp(on)).toBeUndefined();
    await rosterSays([ann, kimsLink(false)]);
    expect(popUp(on)).toBeUndefined();
    await rosterSays([ann, kimsLink(true)]);
    expect(popUp(on)).toBe("Kim · Connection poor");
  });

  it("pops up Left as a person leaves the session, their row gone", async () => {
    const on = await drawnWith([ann, kim]);
    await rosterSays([ann]);
    expect(popUp(on)).toBe("Kim · Left");
    expect(on.container.querySelector(".corner-notes")).toBeNull();
  });

  it("pops up Can't hear them as voice cannot hear them, read at each look at the link", async () => {
    const on = await drawnWith([ann, kim]);
    let unheard: ReadonlySet<number> = new Set();
    stops.push(followUnheard(credential, { readUnheard: () => Promise.resolve(unheard) }));
    await after(linkLookEveryMs);
    expect(popUp(on)).toBeUndefined();
    unheard = new Set([3]);
    await after(linkLookEveryMs - 1);
    expect(popUp(on)).toBeUndefined();
    await after(1);
    expect(popUp(on)).toBe("Kim · Can't hear them");
  });

  it("shows the pop-up in the talking circle in place of whoever talks while it lasts", async () => {
    const on = await drawnWith([ann, kim]);
    await act(async () => {
      noteOthersTalking(credential, [3]);
      await Promise.resolve();
    });
    await rosterSays([ann, kimsLink(true)]);
    expect(popUp(on)).toBe("Kim · Connection poor");
    await after(statusPopUpShownMs);
    expect(on.container.querySelector(".talking-face")?.hasAttribute("data-talking")).toBe(true);
  });

  it("pops nothing up while Show who's talking is off (D798)", async () => {
    browserStorage().setItem(isTalkingFaceHiddenKey, "1");
    forgetTalkingFaceChoice();
    const on = await drawnWith([ann, kim]);
    await rosterSays([ann, kimLost]);
    expect(on.container.querySelector(".talking-face")).toBeNull();
  });
});
