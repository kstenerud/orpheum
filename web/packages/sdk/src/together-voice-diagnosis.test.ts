// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";
import {
  candidatePairKindsMost,
  voiceCallDiagnosisOf,
  voiceCallDiagnosisTextMost,
} from "./together-voice-diagnosis.ts";

/** A browser's statistics for a call that failed, with addresses, ports, an mDNS name and server URLs. */
const reports: Record<string, unknown>[] = [
  {
    id: "L1",
    type: "local-candidate",
    candidateType: "host",
    address: "0f1e2d3c-aaaa-bbbb-cccc-1234567890ab.local",
    port: 54321,
    protocol: "udp",
  },
  {
    id: "L2",
    type: "local-candidate",
    candidateType: "srflx",
    address: "203.0.113.7",
    port: 61000,
    protocol: "udp",
    url: "stun:stun.example.test:3478",
    relatedAddress: "192.168.1.20",
  },
  {
    id: "L3",
    type: "local-candidate",
    candidateType: "host",
    ip: "2001:db8::5",
    port: 9,
    protocol: "tcp",
  },
  {
    id: "R1",
    type: "remote-candidate",
    candidateType: "srflx",
    address: "198.51.100.9",
    port: 40000,
    protocol: "udp",
  },
  { id: "R2", type: "remote-candidate", candidateType: "prflx", protocol: "udp" },
  {
    id: "P1",
    type: "candidate-pair",
    localCandidateId: "L1",
    remoteCandidateId: "R1",
    state: "failed",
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
    localCandidateId: "L2",
    remoteCandidateId: "R1",
    state: "failed",
  },
  {
    id: "P4",
    type: "candidate-pair",
    localCandidateId: "L3",
    remoteCandidateId: "R2",
    state: "203.0.113.7",
  },
  { id: "A1", type: "inbound-rtp", kind: "audio" },
];

const states = { iceConnectionState: "checking", iceGatheringState: "complete" };

const iceServers = [
  { urls: ["stun:stun.example.test:3478", "stun:stun2.example.test"] },
  {
    urls: "turn:relay.example.test:3478?transport=udp",
    username: "u-secret",
    credential: "c-secret",
  },
];

describe("voiceCallDiagnosisOf", () => {
  it("tells each side's candidates and the pairs tried by kind, state and count", () => {
    expect(voiceCallDiagnosisOf(reports, states, iceServers)).toEqual({
      iceState: "ice checking, gathering complete; servers stun 2, stuns 0, turn 1, turns 0",
      ownCandidates: "1 host mDNS udp, 1 srflx IPv4 udp, 1 host IPv6 tcp",
      partnerCandidates: "1 srflx IPv4 udp, 1 prflx hidden udp",
      candidatePairs: "1 failed host→srflx udp, 2 failed srflx→srflx udp, 1 other host→prflx tcp",
      carriedBy: "none",
    });
  });

  it("names the pair carrying the call by its ends: the transport's, else the one marked selected", () => {
    const carried = (extra: Record<string, unknown>[]): string =>
      voiceCallDiagnosisOf([...reports, ...extra], states, iceServers).carriedBy;
    expect(carried([{ type: "transport", selectedCandidatePairId: "P2" }])).toBe("srflx→srflx udp");
    expect(
      carried([
        {
          id: "P5",
          type: "candidate-pair",
          localCandidateId: "L3",
          remoteCandidateId: "R2",
          state: "succeeded",
          selected: true,
        },
      ]),
    ).toBe("host→prflx tcp");
  });

  it("holds no address, port, mDNS name, server host or credential", () => {
    const text = Object.values(voiceCallDiagnosisOf(reports, states, iceServers)).join(" | ");
    for (const secret of [
      ".local",
      "0f1e2d3c",
      "203.0.113",
      "192.168",
      "2001:db8",
      "198.51.100",
      "54321",
      "61000",
      "40000",
      "example",
      "secret",
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("says none for a side with no candidate, and names a browser's unknown word as other", () => {
    expect(
      voiceCallDiagnosisOf(
        [],
        { iceConnectionState: "a host's name", iceGatheringState: "gathering" },
        [],
      ),
    ).toEqual({
      iceState: "ice other, gathering gathering; servers stun 0, stuns 0, turn 0, turns 0",
      ownCandidates: "none",
      partnerCandidates: "none",
      candidatePairs: "none",
      carriedBy: "none",
    });
  });

  it("names at most candidatePairKindsMost kinds of pair, counting the rest, and cuts each text", () => {
    const many: Record<string, unknown>[] = [
      {
        id: "L",
        type: "local-candidate",
        candidateType: "host",
        address: "10.0.0.1",
        protocol: "udp",
      },
    ];
    const pairStates = ["frozen", "waiting", "in-progress", "failed", "succeeded"];
    const remoteTypes = ["host", "srflx", "prflx", "relay"];
    for (const [index, remoteType] of remoteTypes.entries()) {
      many.push({ id: `R${String(index)}`, type: "remote-candidate", candidateType: remoteType });
      for (const state of pairStates) {
        many.push({
          type: "candidate-pair",
          localCandidateId: "L",
          remoteCandidateId: `R${String(index)}`,
          state,
        });
      }
    }
    const pairs = voiceCallDiagnosisOf(many, states, []).candidatePairs;
    expect(pairs.split(", ")).toHaveLength(candidatePairKindsMost + 1);
    expect(
      pairs.endsWith(
        `+${String(remoteTypes.length * pairStates.length - candidatePairKindsMost)} more`,
      ),
    ).toBe(true);
    // Every kind of candidate there is, each twelve times: more than a text holds.
    const everyKind: Record<string, unknown>[] = [];
    for (const candidateType of ["host", "srflx", "prflx", "relay", "other"]) {
      for (const address of ["a.local", "10.0.0.1", "2001:db8::1", ""]) {
        for (const protocol of ["udp", "tcp", "other"]) {
          everyKind.push({ type: "local-candidate", candidateType, address, protocol });
        }
      }
    }
    const own = voiceCallDiagnosisOf(
      Array.from({ length: 12 }, () => everyKind).flat(),
      states,
      [],
    ).ownCandidates;
    expect(own).toHaveLength(voiceCallDiagnosisTextMost);
    expect(own.startsWith("12 host mDNS udp, 12 host mDNS tcp")).toBe(true);
  });
});
