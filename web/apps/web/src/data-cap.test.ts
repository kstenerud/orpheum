// SPDX-License-Identifier: MPL-2.0

import { sendFailuresTo } from "@orpheum/sdk/problem";
import { describe, expect, it } from "vitest";

import {
  connectionOf,
  DataCaps,
  defaultLimitedNetworkCapKbps,
  gbPerHourOf,
  isWithinCap,
  type KeepOnCore,
  limitedNetworkCapKbpsKey,
  networkKindOf,
  isNetworkLimitedKey,
  rungUnderCap,
} from "./data-cap.ts";
import { FakeConnection, heldStorage } from "./test-data-cap.ts";

/** The core's default ladder on a node encoding on a GPU, each rung with its 96 kb/s sound. */
const defaultRungsKbps = [496, 796, 1296, 2096, 3096, 6096];

/** A keeping on the core that holds each change it is sent. */
function keptOnCore(): { readonly keep: KeepOnCore; readonly sent: unknown[] } {
  const sent: unknown[] = [];
  return {
    sent,
    keep: async (change) => {
      await Promise.resolve();
      sent.push(change);
    },
  };
}

describe("the kind of network a device is on (D488)", () => {
  it("is what navigator.connection's type says, never guessed where it says nothing", () => {
    expect(networkKindOf(new FakeConnection("cellular"))).toBe("mobile");
    expect(networkKindOf(new FakeConnection("wifi"))).toBe("wifi");
    expect(networkKindOf(new FakeConnection("ethernet"))).toBe("wifi");
    expect(networkKindOf(new FakeConnection("bluetooth"))).toBe("unknown");
    expect(networkKindOf(new FakeConnection(undefined))).toBe("unknown");
    expect(networkKindOf(undefined)).toBe("unknown");
  });

  it("is read from a navigator only where it has a connection to read", () => {
    const connection = new FakeConnection("wifi");
    expect(connectionOf({ connection })).toBe(connection);
    expect(connectionOf({})).toBeUndefined();
    expect(connectionOf({ connection: { type: "wifi" } })).toBeUndefined();
  });
});

describe("the cap a film plays under (D769)", () => {
  it("is none on an unlimited network, and the person's quality, Data saver's until chosen, on mobile data", () => {
    const { storage } = heldStorage();
    for (const type of ["wifi", "ethernet", undefined]) {
      const caps = new DataCaps(storage, new FakeConnection(type));
      expect(caps.isLimited()).toBe(false);
      expect(caps.capKbps()).toBeUndefined();
    }
    expect(new DataCaps(storage, undefined).capKbps()).toBeUndefined();
    const onMobile = new DataCaps(storage, new FakeConnection("cellular"));
    expect(onMobile.isLimited()).toBe(true);
    expect(onMobile.capKbps()).toBe(defaultLimitedNetworkCapKbps);
  });

  it("is one quality for every limited network, kept across instances, and none where no limit is chosen", () => {
    const { storage } = heldStorage();
    const connection = new FakeConnection("cellular");
    const caps = new DataCaps(storage, connection);
    let told = 0;
    const stop = caps.subscribe(() => {
      told += 1;
    });
    caps.choose(496);
    expect(caps.capKbps()).toBe(496);
    connection.moveTo("wifi");
    expect(caps.capKbps()).toBeUndefined(); // an unlimited network plays with no cap
    caps.markLimited(true); // said limited on this device, whose address the core has not named
    expect(caps.capKbps()).toBe(496);
    expect(new DataCaps(storage, new FakeConnection("wifi")).capKbps()).toBe(496);
    caps.choose(undefined);
    expect(caps.capKbps()).toBeUndefined();
    expect(told).toBe(4);
    stop();
    connection.moveTo("cellular");
    expect(told).toBe(4);
  });

  it("on mobile data is lifted only by the person's word on this device", () => {
    const { storage, held } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("cellular"));
    caps.settleWithCore({ limitedNetworkCapKbps: 796, isNetworkLimited: false }, keptOnCore().keep);
    expect(caps.capKbps()).toBe(796); // mobile data, whatever the core says of its address
    expect(caps.isRemembered()).toBe(false);
    caps.markLimited(false);
    expect(caps.isLimited()).toBe(false);
    expect(held.get(isNetworkLimitedKey)).toBe("0");
    caps.markLimited(true);
    expect(caps.capKbps()).toBe(796);
    expect(held.has(isNetworkLimitedKey)).toBe(false);
  });

  // A copy gone bad was read as none without a word to the core's log (D494).
  it("reads a kept quality that is no rate as the default, and tells the core's log", () => {
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const { storage, held } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("cellular"));
    const bad = ["", "-5", "12.5", "fast", "0"];
    for (const kept of bad) {
      held.set(limitedNetworkCapKbpsKey, kept);
      expect(caps.capKbps()).toBe(defaultLimitedNetworkCapKbps);
      expect(caps.capKbps()).toBe(defaultLimitedNetworkCapKbps);
      expect(held.has(limitedNetworkCapKbpsKey)).toBe(false);
    }
    held.set(limitedNetworkCapKbpsKey, "2096");
    expect(caps.capKbps()).toBe(2096);
    sendFailuresTo(() => undefined);
    expect(
      sent.filter((text) => text.startsWith("the device's kept quality for limited networks")),
    ).toHaveLength(bad.length);
  });
});

describe("the person's limits, the core's with a copy in the browser (D769)", () => {
  it("take the core's quality at each read of who is signed in, telling who listens", () => {
    const { storage, held } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("cellular"));
    caps.choose(796); // before the core is known: kept here alone
    let told = 0;
    caps.subscribe(() => {
      told += 1;
    });
    const { keep, sent } = keptOnCore();
    caps.settleWithCore({ limitedNetworkCapKbps: 2096 }, keep);
    expect(caps.capKbps()).toBe(2096);
    expect(held.get(limitedNetworkCapKbpsKey)).toBe("2096");
    expect(told).toBe(1);
    caps.settleWithCore({ limitedNetworkCapKbps: 2096 }, keep);
    expect(told).toBe(1); // the same read again changes nothing
    caps.settleWithCore({ limitedNetworkCapKbps: 0 }, keep); // the core's 0 is no limit
    expect(caps.capKbps()).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("keep the latest quality chosen on the core, one write at a time, no limit as 0", async () => {
    const caps = new DataCaps(heldStorage().storage, new FakeConnection("cellular"));
    const { keep, sent } = keptOnCore();
    caps.settleWithCore({ limitedNetworkCapKbps: 1296 }, keep);
    caps.choose(2096);
    await caps.written();
    expect(sent).toEqual([{ limitedNetworkCapKbps: 2096 }]);
    caps.choose(796);
    caps.choose(undefined);
    await caps.written();
    // The latest asked for, as the sound offset's latestWrite keeps (D493, rule 11).
    expect(sent).toEqual([{ limitedNetworkCapKbps: 2096 }, { limitedNetworkCapKbps: 0 }]);
  });

  it("play a network as the core remembers it, and keep the person's word for it on the core, Forget too", async () => {
    const { storage, held } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("wifi"));
    const { keep, sent } = keptOnCore();
    caps.settleWithCore({ limitedNetworkCapKbps: 796, isNetworkLimited: true }, keep);
    expect(caps.capKbps()).toBe(796); // marked on another device of the person's
    expect(caps.isRemembered()).toBe(true);
    caps.markLimited(false); // Forget
    expect(caps.capKbps()).toBeUndefined();
    expect(caps.isRemembered()).toBe(false);
    await caps.written();
    caps.markLimited(true);
    await caps.written();
    expect(sent).toEqual([{ isNetworkLimited: false }, { isNetworkLimited: true }]);
    expect(held.has(isNetworkLimitedKey)).toBe(false); // the core's, not this device's
  });

  it("keep the person's word on this device alone where the core names no network", async () => {
    const { storage, held } = heldStorage();
    const caps = new DataCaps(storage, undefined);
    const { keep, sent } = keptOnCore();
    caps.settleWithCore({ limitedNetworkCapKbps: 796 }, keep); // through the relay: no isNetworkLimited
    expect(caps.capKbps()).toBeUndefined();
    caps.markLimited(true);
    expect(caps.capKbps()).toBe(796);
    expect(caps.isRemembered()).toBe(false);
    expect(held.get(isNetworkLimitedKey)).toBe("1");
    await caps.written();
    expect(sent).toEqual([]);
  });

  it("keep a failed write's choice here, never throwing it", async () => {
    const caps = new DataCaps(heldStorage().storage, new FakeConnection("cellular"));
    caps.settleWithCore({ limitedNetworkCapKbps: 1296 }, () =>
      Promise.reject(new Error("the core is away")),
    );
    caps.choose(796);
    await caps.written(); // the failure is reported, never thrown
    expect(caps.capKbps()).toBe(796);
  });
});

describe("a cap's figures (D488)", () => {
  it("are each rung's video and sound in GB per hour, to one decimal", () => {
    expect(defaultRungsKbps.map(gbPerHourOf)).toEqual([0.2, 0.4, 0.6, 0.9, 1.4, 2.7]);
  });

  it("play, for a film, the highest rung within the cap, or its lowest where none is", () => {
    expect(rungUnderCap(defaultRungsKbps, undefined)).toBeUndefined();
    expect(rungUnderCap(defaultRungsKbps, 1296)).toBe(1296);
    expect(rungUnderCap(defaultRungsKbps, 2000)).toBe(1296);
    expect(rungUnderCap([2096, 3096], 1296)).toBe(2096);
  });
});

describe("a film's own file under a cap (D491)", () => {
  it("plays with no cap, or one at or above its rate, never one below or where its rate is not known", () => {
    expect(isWithinCap(2400, undefined)).toBe(true);
    expect(isWithinCap(0, undefined)).toBe(true);
    expect(isWithinCap(2400, 2400)).toBe(true);
    expect(isWithinCap(2400, 3096)).toBe(true);
    expect(isWithinCap(2400, 2399)).toBe(false);
    expect(isWithinCap(0, 6096)).toBe(false);
  });
});
