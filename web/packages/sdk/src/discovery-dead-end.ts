// SPDX-License-Identifier: MPL-2.0

/** A dead end told to the discovery: what the page judged of its network, and the report (D398). */

import { postToDiscovery, type DiscoveryClient, type Held } from "./discovery.ts";

/**
 * Whether this device's network has IPv6, as the page judges at a dead end (D398 §1): yes, no, or
 * unknown when nothing it saw says.
 */
export type HasIpv6 = "yes" | "no" | "unknown";

/**
 * The cause a dead end's page names to its person (D398 §3): no IPv6 here and no IPv4 way in; a
 * WebRTC connection whose ICE got through and whose secure connection never completed, which this
 * network did not stop (isSecureUnfinished; the owner's Firefox 158, 2026-11-07); or unknown.
 */
export type DeadEndCause = "noIpv6" | "secureUnfinished" | "unknown";

/**
 * Why nothing reached the core, as the page judged it, told the discovery with the dead end (D398 §2):
 * whether this network has IPv6, each way tried by its kind and how it ended (a DirectEnding, or
 * "failed" for WebRTC), and the cause its person was told. No address, name or URL: the discovery
 * sees the request's own address, and nothing more of the device's network is sent.
 */
export interface DeadEndReason {
  readonly ipv6: HasIpv6;
  readonly tried: readonly { readonly kind: string; readonly ended: string }[];
  readonly cause: DeadEndCause;
}

/**
 * Tells the discovery nothing reached the core, so its admin hears of it (D293 §7), and why, as the
 * page judged it (D398 §2); best effort.
 */
export async function reportDeadEnd(
  client: DiscoveryClient,
  held: Held,
  reason?: DeadEndReason,
): Promise<void> {
  try {
    await postToDiscovery({ ...client, path: "/dead-end", body: { ...held, ...reason } });
  } catch {
    // A report that fails is no worse than none.
  }
}
