// SPDX-License-Identifier: MPL-2.0

import {
  everyRight,
  noRight,
  startingTuning,
  type GroupView,
  type PlaybackRights,
  type RosterMember,
} from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { afterEach, describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";

import {
  feedSession,
  mayDo,
  noteHostedElsewhere,
  noteOthersTalking,
  noteTalking,
  readHostedElsewhere,
  readSessionState,
  rosterNamesShown,
  shownName,
  subscribeToTogether,
  type SessionFeed,
  type SessionPerson,
} from "./session-store.ts";

const guestRights: PlaybackRights = { canPlayPause: true, canSeek: false, canNext: false };

/** A member, their join order by default the one their id gives where no one has left. */
function member(
  id: number,
  name: string,
  more: { readonly isHost?: boolean; readonly joinOrder?: number } = {},
): RosterMember {
  return {
    id,
    name,
    joinOrder: more.joinOrder ?? id - 1,
    isHost: more.isHost ?? false,
    devices: [],
  };
}

const group: GroupView = {
  state: "playing",
  positionMs: 61_000,
  rate: 1,
  fileId: 9,
  itemId: 12,
  event: "seeked",
  seekedFromMs: 5_000,
  byMemberId: 1,
  isHeldPlaying: false,
};

function snapshotOf(roster: readonly RosterMember[], more: Partial<TogetherSnapshot> = {}) {
  const snapshot: TogetherSnapshot = {
    status: "connected",
    memberId: 2,
    isHost: false,
    rights: guestRights,
    group,
    groupSeq: 7,
    groupReceivedMonoMs: 400,
    groupPlacedByRttMs: undefined,
    roster,
    endReason: undefined,
    minimumRttMs: undefined,
    lastRejectionCode: undefined,
    answersHeard: 0,
    tracks: [],
    tuning: startingTuning,
    ...more,
  };
  return snapshot;
}

/** A connection's feed whose snapshot the test sets, telling its listeners. */
function fakeFeed(first: TogetherSnapshot): SessionFeed & { say(next: TogetherSnapshot): void } {
  let now = first;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => now,
    say: (next) => {
      now = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

const detaches: (() => void)[] = [];

function fed(credential: string, feed: SessionFeed): void {
  detaches.push(feedSession(credential, feed));
}

afterEach(() => {
  for (const detach of detaches.splice(0)) {
    detach();
  }
  noteTalking("guest", undefined);
  noteOthersTalking("guest", undefined);
  noteHostedElsewhere(undefined);
});

function person(more: Partial<SessionPerson>): SessionPerson {
  return {
    memberId: 1,
    name: "Ann",
    isHost: false,
    isYou: false,
    joinOrder: 0,
    device: undefined,
    isTalking: undefined,
    isLinkPoor: false,
    rights: undefined,
    ...more,
  };
}

describe("the session's people (D740 §1)", () => {
  it("are everyone in the roster, in member order, this tab's person and the host named, with the rights each is known to have", () => {
    fed(
      "guest",
      fakeFeed(snapshotOf([member(3, "Cy"), member(1, "Ann", { isHost: true }), member(2, "Bo")])),
    );

    const session = readSessionState("guest");

    expect(session?.people.map(({ name, joinOrder }) => [name, joinOrder])).toEqual([
      ["Ann", 0],
      ["Bo", 1],
      ["Cy", 2],
    ]);
    expect(session?.you?.name).toBe("Bo");
    expect(session?.host?.name).toBe("Ann");
    expect(session?.people.map((each) => each.rights)).toEqual([
      everyRight,
      guestRights,
      undefined,
    ]);
  });

  it("keep the order they joined in as someone leaves and another joins", () => {
    const feed = fakeFeed(
      snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo"), member(3, "Cy")]),
    );
    fed("guest", feed);

    feed.say(snapshotOf([member(1, "Ann", { isHost: true }), member(3, "Cy"), member(4, "Di")]));

    expect(
      readSessionState("guest")?.people.map(({ name, joinOrder }) => [name, joinOrder]),
    ).toEqual([
      ["Ann", 0],
      ["Cy", 2],
      ["Di", 3],
    ]);
  });

  it("are in the order the server says they joined, alike on a device that heard of those gone and one that did not (D740 §2)", () => {
    fed(
      "guest",
      fakeFeed(
        snapshotOf([
          member(1, "Ann", { isHost: true }),
          member(4, "Di", { joinOrder: 3 }),
          member(3, "Cy"),
        ]),
      ),
    );

    expect(
      readSessionState("guest")?.people.map(({ name, joinOrder }) => [name, joinOrder]),
    ).toEqual([
      ["Ann", 0],
      ["Cy", 2],
      ["Di", 3],
    ]);
  });

  it("say a person's connection is poor where any of their devices judges its link so (D740 §10)", () => {
    const poorOn = (devices: RosterMember["devices"]): RosterMember => ({
      ...member(2, "Bo"),
      devices,
    });
    fed(
      "guest",
      fakeFeed(
        snapshotOf([
          member(1, "Ann", { isHost: true }),
          poorOn([
            { id: 4, role: "video", isBuffering: false, isLinkPoor: false },
            { id: 5, role: "panel", isBuffering: false, isLinkPoor: true },
          ]),
        ]),
      ),
    );

    expect(readSessionState("guest")?.people.map((each) => each.isLinkPoor)).toEqual([false, true]);
    expect(readSessionState("guest")?.you?.isLinkPoor).toBe(true);
  });

  it("say this tab's person talks while their voice is on, and nobody else's talk, which the tab cannot hear", () => {
    fed("guest", fakeFeed(snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")])));

    noteTalking("guest", true);

    expect(readSessionState("guest")?.people.map((each) => each.isTalking)).toEqual([
      undefined,
      true,
    ]);
    noteTalking("guest", false);
    expect(readSessionState("guest")?.you?.isTalking).toBe(false);
  });

  it("say another talks as this tab hears them, and stops as it stops hearing them (D742 §1)", () => {
    fed(
      "guest",
      fakeFeed(snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo"), member(3, "Cy")])),
    );

    noteOthersTalking("guest", [3]);
    expect(readSessionState("guest")?.people.map((each) => each.isTalking)).toEqual([
      false,
      false,
      true,
    ]);

    noteOthersTalking("guest", [1]);
    expect(readSessionState("guest")?.people.map((each) => each.isTalking)).toEqual([
      true,
      false,
      false,
    ]);

    noteOthersTalking("guest", undefined);
    expect(readSessionState("guest")?.people.map((each) => each.isTalking)).toEqual([
      undefined,
      false,
      undefined,
    ]);
  });

  it("keep the others heard talking while the session's connection is made again", () => {
    noteOthersTalking("guest", [1]);
    fed("guest", fakeFeed(snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")])));

    expect(readSessionState("guest")?.people[0]?.isTalking).toBe(true);
  });
});

describe("the session's film and its last action", () => {
  it("stand as the group last said, with who did what", () => {
    fed("guest", fakeFeed(snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")])));

    const session = readSessionState("guest");

    expect(session?.position).toEqual({
      state: "playing",
      positionMs: 61_000,
      rate: 1,
      fileId: 9,
      itemId: 12,
      receivedMonoMs: 400,
    });
    expect(session?.lastAction).toEqual({
      event: "seeked",
      byMemberId: 1,
      seq: 7,
      positionMs: 61_000,
      seekedFromMs: 5_000,
      isHeldPlaying: false,
    });
  });

  it("keep the action where it was done as a pong moves the film on, and take the next by its number", () => {
    const feed = fakeFeed(
      snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")], { groupSeq: 7 }),
    );
    fed("guest", feed);

    feed.say(
      snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")], {
        groupSeq: 7,
        group: { ...group, positionMs: 63_000 },
      }),
    );
    expect(readSessionState("guest")?.position?.positionMs).toBe(63_000);
    expect(readSessionState("guest")?.lastAction?.positionMs).toBe(61_000);

    feed.say(
      snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")], {
        groupSeq: 8,
        group: { ...group, event: "paused", positionMs: 64_000, seekedFromMs: 0 },
      }),
    );
    expect(readSessionState("guest")?.lastAction).toMatchObject({
      event: "paused",
      seq: 8,
      positionMs: 64_000,
    });
  });

  it("are unknown until the server says the group", () => {
    fed("guest", fakeFeed(snapshotOf([], { group: undefined, status: "connecting" })));

    expect(readSessionState("guest")?.position).toBeUndefined();
    expect(readSessionState("guest")?.lastAction).toBeUndefined();
  });
});

describe("feeding the store", () => {
  it("tells its listeners as what it reads changes, and not for a snapshot saying the same", () => {
    const roster = [member(1, "Ann", { isHost: true }), member(2, "Bo")];
    const feed = fakeFeed(snapshotOf(roster));
    fed("guest", feed);
    let told = 0;
    const unsubscribe = subscribeToTogether(() => {
      told += 1;
    });

    feed.say({ ...feed.snapshot(), minimumRttMs: 20 });
    expect(told).toBe(0);
    feed.say(snapshotOf([...roster, member(3, "Cy")]));
    expect(told).toBe(1);
    unsubscribe();
  });

  it("forgets the session as its last connection goes, and reads it from another while one stays", () => {
    const first = fakeFeed(snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")]));
    const second = fakeFeed(
      snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo"), member(3, "Cy")]),
    );
    const detachFirst = feedSession("guest", first);
    const detachSecond = feedSession("guest", second);

    detachSecond();
    expect(readSessionState("guest")?.people).toHaveLength(2);
    detachFirst();
    expect(readSessionState("guest")).toBeUndefined();
  });

  it("keeps each membership's session apart, by its credential", () => {
    fed("guest", fakeFeed(snapshotOf([member(1, "Ann", { isHost: true }), member(2, "Bo")])));
    fed(
      "host",
      fakeFeed(
        snapshotOf([member(7, "Ed", { isHost: true })], {
          memberId: 7,
          isHost: true,
          rights: noRight,
        }),
      ),
    );

    expect(readSessionState("host")?.isHost).toBe(true);
    expect(readSessionState("host")?.you?.rights).toEqual(everyRight);
    expect(readSessionState("guest")?.isHost).toBe(false);
  });
});

describe("mayDo (D740 §1, §3)", () => {
  it("lets the host do everything", () => {
    const host = person({ isHost: true, rights: everyRight });

    for (const deed of [
      "playPause",
      "seek",
      "next",
      "changeFilm",
      "inviteSomeone",
      "endForEveryone",
    ] as const) {
      expect(mayDo(host, deed)).toBe(true);
    }
  });

  it("lets a guest do what their rights give, and none of the host's own", () => {
    const guest = person({ rights: guestRights });

    expect(mayDo(guest, "playPause")).toBe(true);
    expect(mayDo(guest, "seek")).toBe(false);
    expect(mayDo(guest, "next")).toBe(false);
    expect(mayDo(person({ rights: everyRight }), "inviteSomeone")).toBe(false);
    expect(mayDo(person({ rights: everyRight }), "endForEveryone")).toBe(false);
    expect(mayDo(person({ rights: everyRight }), "changeFilm")).toBe(false);
  });

  it("lets nobody whose rights the tab is not told, nor nobody at all, do anything", () => {
    expect(mayDo(person({ rights: undefined }), "playPause")).toBe(false);
    expect(mayDo(undefined, "playPause")).toBe(false);
  });
});

describe("shownName (D740 §7, D742 §3)", () => {
  const t = i18n.t.bind(i18n);

  it("is the person's name", () => {
    const ann = person({ name: "Ann", isYou: true });
    expect(shownName(t, ann, [ann, person({ memberId: 2, name: "Bo" })])).toBe("Ann");
  });

  it("says (you) after this tab's person's name where another has the same name, whatever its case", () => {
    const yours = person({ name: "Ann", isYou: true });
    const theirs = person({ memberId: 2, name: " ann" });
    const people = [yours, theirs];

    expect(shownName(t, yours, people)).toBe("Ann (you)");
    expect(shownName(t, theirs, people)).toBe(" ann");
  });

  it("says the device another joined on after their name where another has the same name, and none where there is none", () => {
    const yours = person({ name: "Ann", isYou: true, device: "Safari on iPhone" });
    const theirs = person({ memberId: 2, name: "Ann", device: "Chrome on Android" });
    const third = person({ memberId: 3, name: "Bo", device: "Firefox on Linux" });
    const people = [yours, theirs, third];

    expect(shownName(t, yours, people)).toBe("Ann (you)");
    expect(shownName(t, theirs, people)).toBe("Ann (Chrome on Android)");
    expect(shownName(t, third, people)).toBe("Bo");
  });

  it("is what rosterNamesShown shows each roster member by, this tab's own told apart from another of its name", () => {
    const shown = rosterNamesShown(
      t,
      [
        { id: 1, name: "Ann", joinOrder: 0, isHost: true, device: "Safari on iPhone", devices: [] },
        {
          id: 2,
          name: "Ann",
          joinOrder: 1,
          isHost: false,
          device: "Chrome on Android",
          devices: [],
        },
      ],
      1,
    );

    expect([shown({ id: 1, name: "Ann" }), shown({ id: 2, name: "Ann" })]).toEqual([
      "Ann (you)",
      "Ann (Chrome on Android)",
    ]);
    expect(shown({ id: 9, name: "Cy" })).toBe("Cy");
  });
});

describe("the session the person hosts elsewhere (D442 §1)", () => {
  it("tells its listeners as it is noted, and not again for the same", () => {
    let told = 0;
    const unsubscribe = subscribeToTogether(() => {
      told += 1;
    });

    noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });
    noteHostedElsewhere({ sessionId: 3, deviceName: "the Mac" });

    expect(readHostedElsewhere()).toEqual({ sessionId: 3, deviceName: "the Mac" });
    expect(told).toBe(1);
    unsubscribe();
  });
});
