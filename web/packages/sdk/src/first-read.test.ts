// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { readFirstRead } from "./first-read.ts";

const me = { id: 1, name: "owner", role: "admin", isAdmin: true, shell: { attentionCount: 0 } };
const film = { id: 7, kind: "film", name: "Metropolis", art: {} };
const series = { id: 6, kind: "series", name: "Show Name", seasons: [] };
const home = { continueWatching: [], nextUp: null, newestFilms: [film], newestSeries: [] };
const sending = {
  castId: 7,
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  fileId: 3,
  itemName: "Metropolis",
  durationMs: 6_000_000,
  isAccepted: true,
  isGuestReceiver: false,
};
const session = { sessionId: 3, isHost: true, memberId: 4, hostName: "owner" };

/** What text is refused for, or "read". */
function whyOf(read: unknown): string {
  const outcome = readFirstRead(JSON.stringify(read));
  return outcome.outcome === "refused" ? outcome.why : "read";
}

describe("the first read a page's start hands (D723 §2)", () => {
  it("is read whole, each part with all the core said of it", () => {
    for (const screen of [
      { name: "home", home },
      { name: "title", id: 7, item: film },
      { name: "series-page", id: 6, season: 2, item: series },
    ]) {
      const read = { me, screen, playsElsewhere: { sending, together: { sessions: [session] } } };
      expect(readFirstRead(JSON.stringify(read))).toEqual({ outcome: "read", read });
    }
    expect(readFirstRead(JSON.stringify({ me }))).toEqual({ outcome: "read", read: { me } });
  });

  it("is refused whole where any part does not fit", () => {
    expect(readFirstRead("{")).toEqual({ outcome: "refused", why: "not JSON" });
    const refused = [
      { screen: { name: "home", home } },
      { me: { ...me, id: "1" } },
      { me, screen: { name: "title", id: 6, item: series } },
      { me, screen: { name: "title", id: 8, item: film } },
      { me, screen: { name: "series-page", id: 7, item: series } },
      { me, screen: { name: "lobby" } },
      { me, screen: { name: "home", home: { ...home, newestFilms: {} } } },
      { me, playsElsewhere: { sending: { castId: "7" }, together: { sessions: [] } } },
      { me, playsElsewhere: { together: { sessions: {} } } },
      { me, playsElsewhere: { together: { sessions: [{ sessionId: 3 }] } } },
    ];
    for (const read of refused) {
      expect(whyOf(read)).not.toBe("read");
    }
  });

  it("says where it was refused, never a value, which can name a film", () => {
    const why = whyOf({ me, screen: { name: "title", id: 7, item: { ...film, kind: "series" } } });
    expect(why).not.toBe("read");
    expect(why).not.toContain("Metropolis");
    expect(whyOf({ me: { ...me, name: 7, id: "Metropolis" } })).not.toContain("Metropolis");
  });
});
