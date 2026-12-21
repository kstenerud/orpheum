// SPDX-License-Identifier: MPL-2.0

/**
 * The browser peer connections the gate's tests stand in for, a test DOM having none: each throws,
 * as it is made, the failure a real one ends at, standing in for the signed answer it would need.
 */

import { RtcUnconnected } from "@orpheum/sdk/rtc-connect";

/** A peer connection through which no path worked: its ICE failed, as on a network that blocks it. */
export function NoPathConnects(): never {
  throw new RtcUnconnected({ ice: "failed", connection: "failed" }, "failed");
}

/**
 * A browser's peer connection that got as far as the owner's Firefox 158 did (2026-11-07): its ICE
 * through on a host pair, its secure connection never completed.
 */
export function StalledAfterIce(): never {
  throw new RtcUnconnected(
    { ice: "connected", connection: "connecting", pair: "host to host (udp)" },
    "did not connect in time",
  );
}
