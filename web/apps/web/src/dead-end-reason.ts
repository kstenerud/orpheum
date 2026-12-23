// SPDX-License-Identifier: MPL-2.0

/**
 * Why a page found its core but reached it by no way, as far as the page can tell (D398): whether
 * this network has IPv6, judged by the family the discovery saw the page's request from and how the
 * core's IPv6 names failed; each way tried and how it ended; and the cause its person is told. A phone
 * on mobile data in Australia was told only that its network could not reach a core with no IPv4 way
 * in (navigation-and-widgets-answers-2026-10-27.md, "Reaching production from outside" item 2).
 */

import type { Target } from "@orpheum/sdk/core-target";
import { endingOf, type DirectOutcome } from "@orpheum/sdk/direct-path";
import { DiscoveryUnanswered, type DeadEndReason, type HasIpv6 } from "@orpheum/sdk/discovery";
import { isNetworkFailure } from "@orpheum/sdk/path-keeper";
import { isSecureUnfinished, RtcUnconnected } from "@orpheum/sdk/rtc-connect";
import { BackOnline, isAnyBehind, TriesNoMoreHidden, Unreached } from "@orpheum/sdk/rtc-reopen";
import { ChannelClosedError, SilentRequestError } from "@orpheum/sdk/rtc-request";

/** One way tried at a dead end: its kind, and how it ended. */
type Tried = DeadEndReason["tried"][number];

/** The kind of the target's name url: "lan", "ipv6" or "ipv4", or "direct" when it is none of them. */
function kindOf(target: Target, url: string): string {
  if (target.lanUrls.includes(url)) {
    return "lan";
  }
  if (target.families?.ipv6Urls.includes(url) === true) {
    return "ipv6";
  }
  return target.families?.ipv4Urls.includes(url) === true ? "ipv4" : "direct";
}

/**
 * Whether this network has IPv6 (D398 §1): yes when the discovery saw the page over IPv6, one of
 * the core's IPv6 names was reached at all, or the discovery's IPv6 probe name answered; no when the
 * probe failed at once, or the discovery saw the page over IPv4 and every IPv6 name tried failed at
 * once, as a name of a family the network has no route for does; else unknown, as when an IPv6 name
 * only went unanswered, which a router dropping it gives too. With no probe, or one not yet ended, the
 * page judges from the rest alone, as before the probe (D398 §7).
 */
function hasIpv6Of(target: Target, tried: readonly Tried[], probed: HasIpv6 | undefined): HasIpv6 {
  const seenOver = target.families?.seenOver;
  const ipv6 = tried.filter((each) => each.kind === "ipv6");
  if (
    seenOver === "ipv6" ||
    probed === "yes" ||
    ipv6.some((each) => each.ended === "answered" || each.ended === "refused")
  ) {
    return "yes";
  }
  return probed === "no" ||
    (seenOver === "ipv4" && ipv6.length > 0 && ipv6.every((each) => each.ended === "unreachable"))
    ? "no"
    : "unknown";
}

/**
 * Why nothing reached target, from what came of each name raced (reachCore's tellRaced): undefined
 * when the race was never decided. WebRTC is counted tried, and failed, once no name answered. probed
 * is what the discovery's IPv6 probe judged (tellIpv6Probe), undefined when it named none or the probe
 * has not ended.
 */
export function deadEndReasonOf(
  target: Target,
  raced: readonly DirectOutcome[] | undefined,
  probed?: HasIpv6,
): DeadEndReason {
  const named = (raced ?? []).map((each): Tried => ({
    kind: kindOf(target, each.url),
    ended: endingOf(each.outcome),
  }));
  const isWebrtcTried = raced !== undefined && named.every((each) => each.ended !== "answered");
  const tried = isWebrtcTried ? [...named, { kind: "webrtc", ended: "failed" }] : named;
  const ipv6 = hasIpv6Of(target, tried, probed);
  const hasIpv4Way = (target.families?.ipv4Urls.length ?? 0) > 0;
  return { ipv6, tried, cause: ipv6 === "no" && !hasIpv4Way ? "noIpv6" : "unknown" };
}

/**
 * A dead end's reason with what the reach failed with (problem) weighed in: a WebRTC connection whose
 * ICE got through and whose secure connection never completed is that cause, whatever the names did,
 * for this network reached the core (the owner's Firefox 158, 2026-11-07, told its network could not
 * reach it).
 */
export function deadEndReasonWith(reason: DeadEndReason, problem: unknown): DeadEndReason {
  return isSecureUnfinished(problem) ? { ...reason, cause: "secureUnfinished" } : reason;
}

/**
 * Whether a reach that failed with problem failed for the network, so the page may say this network
 * cannot reach the server: a request that reached nothing (fetch's TypeError, Unreached), went
 * unanswered or timed out, a WebRTC connection that never connected, or a channel that closed or
 * fell silent under its request, behind any cause or alternative. Anything else (an answer not the
 * core's, a server's refusal, a failure of the page's own) is not the network's, and the page blames
 * nothing (the owner, 2026-12-21).
 */
export function isTheNetworks(problem: unknown): boolean {
  return isAnyBehind(problem, isTheNetworksAlone);
}

/**
 * The failures of the network itself past a fetch's, as isTheNetworks finds them: the sdk's
 * isNetworkFailure (fetch's TypeError) is the one test of a fetch's, by which the path keeper sends a
 * request again on another path, and these widen it.
 */
const networkFailures = [
  Unreached,
  DiscoveryUnanswered,
  RtcUnconnected,
  ChannelClosedError,
  SilentRequestError,
  TriesNoMoreHidden,
  BackOnline,
] as const;

/**
 * Whether each, alone, is a failure of the network itself: a fetch's (the sdk's isNetworkFailure),
 * one of networkFailures, or a fetch's timeout.
 */
function isTheNetworksAlone(each: unknown): boolean {
  if (each instanceof DOMException) {
    return each.name === "TimeoutError" || each.name === "NetworkError";
  }
  return isNetworkFailure(each) || networkFailures.some((kind) => each instanceof kind);
}

/** The reason of a dead end the page knows nothing of: the discovery itself not reached. */
export const unknownDeadEnd: DeadEndReason = { ipv6: "unknown", tried: [], cause: "unknown" };

/**
 * What came of the first race of a reach's names: the target's part that hears it (told), what it
 * heard, undefined until the race was decided, and what the discovery's IPv6 probe judged beside it,
 * undefined until the probe ended or when there was none.
 */
export function racedHeard(): {
  readonly told: Pick<Target, "tellRaced" | "tellIpv6Probe">;
  readonly heard: () => readonly DirectOutcome[] | undefined;
  readonly probed: () => HasIpv6 | undefined;
} {
  let raced: readonly DirectOutcome[] | undefined;
  let probed: HasIpv6 | undefined;
  return {
    told: {
      tellRaced: (told) => {
        raced = told;
      },
      tellIpv6Probe: (judged) => {
        probed = judged;
      },
    },
    heard: () => raced,
    probed: () => probed,
  };
}
