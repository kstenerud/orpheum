// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { candidateKindOf, candidatesOf, keptLocal } from "./local-check-candidates.ts";

describe("the browser check's candidates (same-network.md §3.3)", () => {
  it("tells a local address from a distant one", () => {
    const kinds = [
      "1f2e3d4c-aaaa-bbbb-cccc-0123456789ab.local",
      "192.168.1.20",
      "172.20.0.4",
      "10.0.0.7",
      "100.101.102.103",
      "203.0.113.9",
      "fe80::1",
      "fd12:3456::1",
      "fd7a:115c:a1e0::1",
      "2001:db8::1",
    ].map(candidateKindOf);
    expect(kinds).toEqual([
      "mdns",
      "private",
      "private",
      "private",
      "carrier",
      "public",
      "linkLocal",
      "uniqueLocal",
      "tailscale",
      "public",
    ]);
  });

  it("keeps a local host candidate and drops a distant or reflexive one", () => {
    const sdp = [
      "v=0",
      "a=candidate:1 1 udp 2122260223 192.168.1.20 50000 typ host generation 0",
      "a=candidate:2 1 udp 2122260223 2001:db8::1 50001 typ host generation 0",
      "a=candidate:3 1 udp 1686052607 10.0.0.7 50002 typ srflx raddr 0.0.0.0 rport 0",
      "a=candidate:4 1 udp 2122260223 abc.local 50003 typ host",
      "a=end-of-candidates",
    ].join("\r\n");
    expect(candidatesOf(keptLocal(sdp)).map((each) => each.address)).toEqual([
      "192.168.1.20",
      "abc.local",
    ]);
    expect(keptLocal(sdp)).toContain("a=end-of-candidates");
  });
});
