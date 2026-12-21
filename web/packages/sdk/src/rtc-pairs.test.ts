// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { candidatePairsOf, pairsReportedMost, routeOf } from "./rtc-pairs.ts";
import type { ChannelLike } from "./rtc-request.ts";
import { RtcTransport } from "./rtc-transport.ts";

/** The stats of the owner's Firefox at home on staging: the LAN host pair failed, the hairpin won. */
const hairpinned = [
  {
    id: "L1",
    type: "local-candidate",
    candidateType: "host",
    protocol: "udp",
    address: "3f2a.local",
    port: 51233,
  },
  {
    id: "L2",
    type: "local-candidate",
    candidateType: "srflx",
    protocol: "udp",
    address: "11.22.33.144",
    port: 51234,
  },
  {
    id: "R1",
    type: "remote-candidate",
    candidateType: "host",
    protocol: "udp",
    address: "172.17.0.2",
    port: 40000,
  },
  {
    id: "R2",
    type: "remote-candidate",
    candidateType: "host",
    protocol: "udp",
    address: "192.168.1.199",
    port: 8443,
  },
  {
    id: "R3",
    type: "remote-candidate",
    candidateType: "srflx",
    protocol: "udp",
    address: "11.22.33.144",
    port: 40001,
  },
  {
    id: "P1",
    type: "candidate-pair",
    localCandidateId: "L2",
    remoteCandidateId: "R3",
    state: "succeeded",
    nominated: true,
    selected: true,
  },
  {
    id: "P2",
    type: "candidate-pair",
    localCandidateId: "L2",
    remoteCandidateId: "R1",
    state: "failed",
  },
  {
    id: "P3",
    type: "candidate-pair",
    localCandidateId: "L1",
    remoteCandidateId: "R2",
    state: "failed",
  },
  { id: "C1", type: "codec" },
];

describe("a WebRTC connection's candidate pairs as the browser sees them (local-path-2026-10-27.md §4 item 2)", () => {
  it("puts the selected pair first, then those to the core's host candidates, each end by type and address", () => {
    const shuffled = [...hairpinned.slice(5).reverse(), ...hairpinned.slice(0, 5)];
    expect(candidatePairsOf(shuffled)).toEqual([
      {
        state: "succeeded",
        browser: "srflx udp 11.22.33.144:51234",
        core: "srflx udp 11.22.33.144:40001",
        isSelected: true,
      },
      {
        state: "failed",
        browser: "host udp 3f2a.local:51233",
        core: "host udp 192.168.1.199:8443",
      },
      {
        state: "failed",
        browser: "srflx udp 11.22.33.144:51234",
        core: "host udp 172.17.0.2:40000",
      },
    ]);
  });

  it("finds the selected pair by the transport's word, as Chrome gives it, or a nominated success", () => {
    const chrome = hairpinned.map((entry) =>
      entry.type === "candidate-pair" ? { ...entry, selected: undefined } : entry,
    );
    const byTransport = [...chrome, { id: "T1", type: "transport", selectedCandidatePairId: "P3" }];
    expect(candidatePairsOf(byTransport)[0]).toMatchObject({
      core: "host udp 192.168.1.199:8443",
      isSelected: true,
    });
    expect(candidatePairsOf(chrome)[0]).toMatchObject({
      core: "srflx udp 11.22.33.144:40001",
      isSelected: true,
    });
  });

  it("cuts an end's and a state's long words by characters, as the server counts them, never halving one", () => {
    const address = "😀".repeat(150);
    const [pair] = candidatePairsOf([
      {
        id: "L",
        type: "local-candidate",
        candidateType: "host",
        protocol: "udp",
        address,
        port: 1,
      },
      {
        id: "P",
        type: "candidate-pair",
        localCandidateId: "L",
        remoteCandidateId: "R",
        state: `a${"😀".repeat(15)}`,
        selected: true,
      },
    ]);
    expect(pair).toMatchObject({ state: `a${"😀".repeat(15)}`, browser: `host udp ${address}:1` });
  });

  it("reports at most the pairs the core takes", () => {
    const many = Array.from({ length: pairsReportedMost + 5 }, (_, index) => ({
      id: `P${String(index)}`,
      type: "candidate-pair",
      state: "waiting",
    }));
    expect(candidatePairsOf(many)).toHaveLength(pairsReportedMost);
  });

  it("are the pairs of the transport's first connection, or none from one that cannot say", async () => {
    const channel: ChannelLike = {
      readyState: "open",
      send: () => undefined,
      close: () => undefined,
      listen: () => undefined,
    };
    const pairs = [
      { state: "succeeded", browser: "host udp a.local:1", core: "host udp 192.0.2.5:8443" },
    ];
    const saying = new RtcTransport([
      {
        createDataChannel: () => channel,
        close: () => undefined,
        candidatePairs: () => Promise.resolve(pairs),
      },
    ]);
    expect(await saying.candidatePairs()).toEqual(pairs);
    const silent = new RtcTransport([{ createDataChannel: () => channel, close: () => undefined }]);
    expect(await silent.candidatePairs()).toEqual([]);
  });
});

/** Stats with one selected pair, between a browser candidate and a core candidate as given. */
function selectedBetween(browser: object, core: object): object[] {
  return [
    { id: "L", type: "local-candidate", ...browser },
    { id: "R", type: "remote-candidate", ...core },
    { id: "P", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "R" },
    { id: "T", type: "transport", selectedCandidatePairId: "P" },
  ];
}

describe("the route a WebRTC connection's selected pair takes, for a problem report (D761 §6)", () => {
  const household = { urls: "turn:relay.home.example:3478", username: "1900000000:found" };
  const paid = {
    urls: ["turn:relay.example:3478", "turns:relay.example:5349"],
    username: "1900000000:client:abcdefgh12:8000",
  };
  const stun = { urls: "stun:stun.example:3478" };
  const host = { candidateType: "host", address: "3f2a.local" };
  const outside = { candidateType: "srflx", address: "11.22.33.144" };

  it("is on the household's network where both ends are addresses only it reaches, else across the internet", () => {
    const lan = selectedBetween(host, { candidateType: "host", address: "192.168.1.199" });
    expect(routeOf(lan, [])).toBe("lan");
    expect(routeOf(selectedBetween(host, { candidateType: "host", address: "fd00::5" }), [])).toBe(
      "lan",
    );
    expect(routeOf(selectedBetween(outside, outside), [])).toBe("internet");
    const toPublicHost = selectedBetween(host, { candidateType: "host", address: "203.0.113.7" });
    expect(routeOf(toPublicHost, [])).toBe("internet");
  });

  it("names the relay by the credential of the server the browser says it used, or of the one relay it was given", () => {
    const relayed = (url?: string): object[] =>
      selectedBetween(
        { candidateType: "relay", address: "198.51.100.4", ...(url === undefined ? {} : { url }) },
        outside,
      );
    const given = [stun, household, paid];
    expect(routeOf(relayed("turn:relay.home.example:3478"), given)).toBe("householdRelay");
    expect(routeOf(relayed("turns:relay.example:5349"), given)).toBe("paidRelay");
    // Firefox gives no url: one relay alone tells; two cannot.
    expect(routeOf(relayed(), [stun, paid])).toBe("paidRelay");
    expect(routeOf(relayed(), [household, paid])).toBe("relay");
    expect(routeOf(relayed(), [{ urls: "turn:other.example", username: "someone" }])).toBe("relay");
  });

  it("takes a TURN URL's scheme in any case, as the configuration's own test of a relay does (D780 §5)", () => {
    const relayed = selectedBetween(
      { candidateType: "relay", address: "198.51.100.4", url: "TURN:relay.home.example:3478" },
      outside,
    );
    const shouted = { urls: "TURN:relay.home.example:3478", username: "1900000000:found" };
    expect(routeOf(relayed, [stun, shouted, paid])).toBe("householdRelay");
  });

  it("cannot tell which relay the core asked, and says none where no pair is selected", () => {
    const viaCore = selectedBetween(outside, { candidateType: "relay", address: "198.51.100.4" });
    expect(routeOf(viaCore, [household])).toBe("relay");
    const unpaired = hairpinned.filter((entry) => entry.type !== "candidate-pair");
    expect(routeOf(unpaired, [])).toBeUndefined();
  });

  it("is the route of the transport's first connection, or none from one that cannot say", async () => {
    const channel: ChannelLike = {
      readyState: "open",
      send: () => undefined,
      close: () => undefined,
      listen: () => undefined,
    };
    const saying = new RtcTransport([
      {
        createDataChannel: () => channel,
        close: () => undefined,
        route: () => Promise.resolve("householdRelay" as const),
      },
    ]);
    expect(await saying.route()).toBe("householdRelay");
    const silent = new RtcTransport([{ createDataChannel: () => channel, close: () => undefined }]);
    expect(await silent.route()).toBeUndefined();
  });
});
