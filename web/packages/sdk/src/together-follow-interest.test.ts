// SPDX-License-Identifier: MPL-2.0

/**
 * What a following player's interest says (sayInterestOf) as its follower moves it: the follower's
 * own pause, holding it at a host's seek, is no person's, and is said of nobody (12-12 batch item 5).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sayInterestOf, type SaidInterest } from "./playback-interest.ts";
import {
  FakeMedia,
  fakeConnection,
  followGroup,
  paused,
  stopEveryFollower,
} from "./test-follow.ts";
import { everyRight, noRight, type GroupView } from "./together.ts";
import { personsMovesOf } from "./together-own-moves.ts";

let monotonicNowMs = 0;
const monotonicMs = (): number => monotonicNowMs;

beforeEach(() => {
  vi.useFakeTimers();
  monotonicNowMs = 0;
});

afterEach(() => {
  stopEveryFollower();
  vi.useRealTimers();
});

const playingAt100s: GroupView = { ...paused, state: "playing", positionMs: 100_000 };

/**
 * A follower playing along with its group at 100 s, its interest said, the interest's listeners
 * added before the follower's or after them, as a page may attach either first.
 */
function followingWithItsInterest(
  isInterestFirst: boolean,
  leads = noRight,
): {
  media: FakeMedia;
  said: SaidInterest[];
  setGroup: (next: GroupView, receivedMonoMs: number) => void;
} {
  const media = new FakeMedia();
  media.currentTime = 100;
  const { connection, setGroup } = fakeConnection(playingAt100s);
  const said: SaidInterest[] = [];
  const sayInterest = (): void => {
    sayInterestOf(media, (interest) => said.push(interest));
  };
  if (isInterestFirst) {
    sayInterest();
  }
  followGroup(media, connection, { fileId: 5, leads, monotonicMs });
  if (!isInterestFirst) {
    sayInterest();
  }
  expect(media.paused).toBe(false);
  media.fire("playing");
  said.length = 0;
  return { media, said, setGroup };
}

describe("a following player's interest as its host seeks", () => {
  it.each([true, false])(
    "is said once, of the seek, not of the follower's own pause holding it (interest first: %s)",
    (isInterestFirst) => {
      const { media, said, setGroup } = followingWithItsInterest(isInterestFirst);
      monotonicNowMs = 1000;
      // The host's seek to 5 min: its group waits there for everyone, and the follower holds its
      // player there, paused, pausing it and then seeking (holdAt).
      setGroup({ ...paused, state: "waiting", positionMs: 300_000 }, 1000);
      expect(media.paused).toBe(true);
      expect(media.currentTime).toBe(300);
      // Its seek is under way at once; the browser fires the hold's pause and then its seeking.
      media.seeking = true;
      media.fire("pause");
      media.fire("seeking");
      expect(said).toEqual([{ positionMs: 300_000, isPaused: true }]);
    },
  );

  it.each([true, false])(
    "says its follower's pause holding it where its host paused, with no seek (interest first: %s)",
    (isInterestFirst) => {
      const { media, said, setGroup } = followingWithItsInterest(isInterestFirst);
      monotonicNowMs = 1000;
      media.currentTime = 101;
      setGroup({ ...paused, positionMs: 101_000 }, 1000);
      expect(media.paused).toBe(true);
      media.fire("pause");
      expect(said).toEqual([{ positionMs: 101_000, isPaused: true }]);
    },
  );

  it.each([true, false])(
    "still says its person's own pause while it follows (interest first: %s)",
    (isInterestFirst) => {
      const { media, said } = followingWithItsInterest(isInterestFirst, everyRight);
      monotonicNowMs = 1000;
      media.currentTime = 101;
      personsMovesOf(media).mark("pause", monotonicNowMs); // the page's Pause, pressed
      media.pause();
      media.fire("pause");
      expect(said).toEqual([{ positionMs: 101_000, isPaused: true }]);
    },
  );
});

describe("a player's interest as it seeks", () => {
  it("says a pause its person makes once the seek under way was said", () => {
    const media = new FakeMedia();
    media.paused = false;
    media.currentTime = 40;
    const said: SaidInterest[] = [];
    sayInterestOf(media, (interest) => said.push(interest));
    media.seeking = true;
    media.fire("seeking");
    media.pause();
    media.fire("pause");
    expect(said).toEqual([
      { positionMs: 40_000, isPaused: false },
      { positionMs: 40_000, isPaused: true },
    ]);
  });
});
