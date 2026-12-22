// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";
import type { GroupView } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { resumes } from "./router.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { NewsOfOthers } from "./together-over-the-film.tsx";
import { poorLinkToldAgainAfterFineMs } from "./together-poor-link.ts";
import { feedSession } from "./session-store.ts";

let mounted: Mounted | undefined;
let detach: (() => void) | undefined;

afterEach(() => {
  mounted?.unmount();
  detach?.();
  detach = undefined;
  mounted = undefined;
  window.sessionStorage.clear();
  vi.useRealTimers();
});

/** The session this tab hosts as member 1, Karl, with Anna as member 2. */
const roster = [
  { id: 1, name: "Karl", joinOrder: 0, isHost: true, devices: [] },
  { id: 2, name: "Anna", joinOrder: 1, isHost: false, devices: [] },
];

/** The group's change number seq, its event done by byMemberId, the film at positionMs. */
type Change = Pick<GroupView, "event" | "byMemberId" | "positionMs"> & { readonly seq: number };

/** The session's snapshot as change is heard, at receivedMonoMs (by default as it is done). */
function snapshotOf(change: Change, receivedMonoMs = change.seq): TogetherSnapshot {
  const { seq, event, byMemberId, positionMs } = change;
  return {
    status: "connected",
    memberId: 1,
    isHost: true,
    rights: { canPlayPause: true, canSeek: true },
    roster,
    groupSeq: seq,
    groupReceivedMonoMs: receivedMonoMs,
    group: {
      state: event === "paused" ? "paused" : "playing",
      positionMs,
      rate: 1,
      fileId: 9,
      event,
      byMemberId,
      seekedFromMs: 0,
      isHeldPlaying: false,
    },
  } as unknown as TogetherSnapshot;
}

/** Anna playing from 0:10, the action standing as the page comes. */
const standing: Change = { seq: 4, event: "played", byMemberId: 2, positionMs: 10_000 };

/**
 * NewsOfOthers drawn, the store fed for the session this tab hosts from first; returns say, which
 * feeds it the next snapshot.
 */
async function hostedNews(first: TogetherSnapshot): Promise<(next: TogetherSnapshot) => void> {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
  const services = servedBy({}, [], "token");
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  mounted = await mount(withServices(<NewsOfOthers snapshot={undefined} video={null} />, services));
  let snapshot = first;
  const listeners = new Set<() => void>();
  // Fed after the mount, which forgets the store's sessions as a page loaded anew.
  act(() => {
    detach = feedSession("host-credential", {
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      snapshot: () => snapshot,
    });
  });
  return (next) => {
    snapshot = next;
    act(() => {
      listeners.forEach((listener) => {
        listener();
      });
    });
  };
}

/** The notes at the film's bottom-left, each a status, by their chip's letters and their words. */
function notices(): string[] {
  return [...document.querySelectorAll(".corner-notes output.pill")].map(
    (each) =>
      `${each.querySelector(".pill__icon")?.textContent ?? ""}: ${each.querySelector(".pill__words")?.textContent ?? ""}`,
  );
}

it("tells another's action for about four seconds as a status, not the one standing as the page came (D740 §6)", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  const say = await hostedNews(snapshotOf(standing));
  await settleUntil(() => document.querySelector(".corner-notes") === null);
  expect(notices()).toEqual([]);
  const paused: Change = { seq: 5, event: "paused", byMemberId: 2, positionMs: 41_000 };
  say(snapshotOf(paused));
  await settleUntil(() => notices().length > 0);
  expect(notices()).toEqual(["A: Anna paused at 0:41"]);
  act(() => {
    vi.advanceTimersByTime(4000 - 1); // about four seconds (D740 §6), not a join's note's five
  });
  // The same pause heard again by a pong is no new action, its notice not shown anew.
  say(snapshotOf(paused, 6));
  expect(notices()).toEqual(["A: Anna paused at 0:41"]);
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(notices()).toEqual([]);
});

/** The snapshot standing, with member memberId's one device judging its link poor or not. */
function linkOf(memberId: number, isLinkPoor: boolean): TogetherSnapshot {
  const snapshot = snapshotOf(standing);
  return {
    ...snapshot,
    roster: snapshot.roster.map((member) =>
      member.id === memberId
        ? { ...member, devices: [{ id: 5, role: "both", isLinkPoor }] }
        : member,
    ),
  } as unknown as TogetherSnapshot;
}

it("tells this person their connection is poor once, and again only after it was fine for a minute (D740 §10)", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  const say = await hostedNews(linkOf(1, false));
  await settleUntil(() => true);
  expect(notices()).toEqual([]);
  say(linkOf(1, true));
  await settleUntil(() => notices().length > 0);
  expect(notices()).toEqual([": Your connection is poor"]);
  act(() => {
    vi.advanceTimersByTime(10_000); // the note's time over the film has gone by
  });
  expect(notices()).toEqual([]);
  // Fine, then poor again within the minute: not told again.
  say(linkOf(1, false));
  act(() => {
    vi.advanceTimersByTime(poorLinkToldAgainAfterFineMs - 1);
  });
  say(linkOf(1, true));
  await settleUntil(() => true);
  expect(notices()).toEqual([]);
  // Fine for a whole minute: told again as it turns poor.
  say(linkOf(1, false));
  act(() => {
    vi.advanceTimersByTime(poorLinkToldAgainAfterFineMs);
  });
  say(linkOf(1, true));
  await settleUntil(() => notices().length > 0);
  expect(notices()).toEqual([": Your connection is poor"]);
});

it("tells no one else that another person's connection is poor (D740 §10)", async () => {
  const say = await hostedNews(linkOf(2, false));
  say(linkOf(2, true));
  await settleUntil(() => true);
  expect(notices()).toEqual([]);
});

it("tells nothing of this person's own action", async () => {
  const say = await hostedNews(snapshotOf(standing));
  say(snapshotOf({ seq: 5, event: "paused", byMemberId: 1, positionMs: 41_000 }));
  await settleUntil(() => true);
  expect(notices()).toEqual([]);
});

it("replaces the notice of one action with the next's", async () => {
  const say = await hostedNews(snapshotOf(standing));
  say(snapshotOf({ seq: 5, event: "paused", byMemberId: 2, positionMs: 41_000 }));
  await settleUntil(() => notices().length > 0);
  say(snapshotOf({ seq: 6, event: "played", byMemberId: 2, positionMs: 41_000 }));
  await settleUntil(() => notices().includes("A: Anna played from 0:41"));
  expect(notices()).toEqual(["A: Anna played from 0:41"]);
});
