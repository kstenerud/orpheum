// SPDX-License-Identifier: MPL-2.0

/**
 * A WebRTC connection's candidate pairs as the browser sees them (RTCPeerConnection.getStats), for
 * the core's log: the selected one, and whether the pairs to the core's host candidates, its LAN
 * address's among them, were tried and failed. That one line would have said "the LAN host pair
 * failed: the UDP port is unreachable" where a day's digging did (local-path-2026-10-27.md §4 item 2).
 * And the route its selected pair takes, for a problem report (D761 §6).
 */

import { firstCharacters } from "./characters.ts";
import { isReachableFromOutside } from "./relayed-offer.ts";
import { isRelayUrl, urlsOfServer } from "./rtc-candidates.ts";
import type { IceServer } from "./rtc-types.ts";

/** One candidate pair: its state, each end by type, protocol and address, and whether it is selected. */
export interface CandidatePairSeen {
  readonly state: string;
  /** The browser's end, its address as the browser gives it: an mDNS name for a host it hides. */
  readonly browser: string;
  /** The core's end. */
  readonly core: string;
  readonly isSelected?: boolean;
}

/** The most pairs reported, and the longest each end's and a state's words are: the API's bounds. */
export const pairsReportedMost = 16;
const endMost = 200;
const stateMost = 20;

/** A stats entry's field, as a string, or "" where it has none. */
function field(entry: object, name: string): string {
  const value: unknown = Reflect.get(entry, name);
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** A candidate's words: its type, protocol and address. */
function endOf(candidate: object | undefined): string {
  if (candidate === undefined) {
    return "unknown";
  }
  const address = addressOf(candidate);
  const words = `${field(candidate, "candidateType")} ${field(candidate, "protocol")} ${address}:${field(candidate, "port")}`;
  return firstCharacters(words, endMost);
}

/** A connection's stats, read: each entry by its id, its candidate pairs, and the selected ones' ids. */
interface StatsRead {
  readonly byId: ReadonlyMap<string, object>;
  readonly pairs: readonly object[];
  readonly selectedIds: ReadonlySet<string>;
}

/**
 * The stats read. The selected pair is the transport's (Chrome, Safari), the pair marked selected
 * (Firefox), or else a nominated pair that succeeded.
 */
function statsRead(stats: Iterable<unknown>): StatsRead {
  const byId = new Map<string, object>();
  const pairs: object[] = [];
  const selectedIds = new Set<string>();
  for (const entry of stats) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    byId.set(field(entry, "id"), entry);
    const type = field(entry, "type");
    if (type === "candidate-pair") {
      pairs.push(entry);
      if (Reflect.get(entry, "selected") === true) {
        selectedIds.add(field(entry, "id"));
      }
    } else if (type === "transport" && field(entry, "selectedCandidatePairId") !== "") {
      selectedIds.add(field(entry, "selectedCandidatePairId"));
    }
  }
  if (selectedIds.size === 0) {
    const nominated = pairs.find(
      (pair) => Reflect.get(pair, "nominated") === true && field(pair, "state") === "succeeded",
    );
    if (nominated !== undefined) {
      selectedIds.add(field(nominated, "id"));
    }
  }
  return { byId, pairs, selectedIds };
}

/**
 * The pairs stats holds, the selected one first, then those to the core's host candidates, then the
 * rest, at most pairsReportedMost.
 */
export function candidatePairsOf(stats: Iterable<unknown>): CandidatePairSeen[] {
  const { byId, pairs, selectedIds } = statsRead(stats);
  const rank = (pair: object): number => {
    if (selectedIds.has(field(pair, "id"))) {
      return 0;
    }
    const remote = byId.get(field(pair, "remoteCandidateId"));
    return remote !== undefined && field(remote, "candidateType") === "host" ? 1 : 2;
  };
  return pairs
    .map((pair, index) => ({ pair, index, rank: rank(pair) }))
    .sort((one, other) =>
      one.rank === other.rank ? one.index - other.index : one.rank - other.rank,
    )
    .slice(0, pairsReportedMost)
    .map(({ pair, rank: placed }) => ({
      state: firstCharacters(field(pair, "state"), stateMost),
      browser: endOf(byId.get(field(pair, "localCandidateId"))),
      core: endOf(byId.get(field(pair, "remoteCandidateId"))),
      ...(placed === 0 ? { isSelected: true } : {}),
    }));
}

/**
 * The route a connection's media take to the page, as a problem report names it (D761 §6): directly
 * on the household's network, directly across the internet, or through a relay: the household's own,
 * the paid one, or one the page cannot tell.
 */
export type RouteSeen = "lan" | "internet" | "householdRelay" | "paidRelay" | "relay";

/**
 * The route of the selected pair in stats, undefined where none is selected. A pair through the
 * page's own relay candidate is told by the ICE server the browser names it from (its `url`, which
 * Firefox does not give) or, where iceServers hold one relay alone, by that one: the household's
 * relay's credential is `<expiry>:found` (turn.IssueFound), the paid relay's
 * `<expiry>:client:<household>:<kbps>` (plans/hosted-relay.md §1). A pair through the core's relay
 * candidate is "relay": the page is not told which relay the core asked. A direct pair is "lan" where
 * both its ends are addresses only their own network reaches, an mDNS name among them.
 */
export function routeOf(
  stats: Iterable<unknown>,
  iceServers: readonly IceServer[],
): RouteSeen | undefined {
  const { byId, pairs, selectedIds } = statsRead(stats);
  const selected = pairs.find((pair) => selectedIds.has(field(pair, "id")));
  const browser = byId.get(field(selected ?? {}, "localCandidateId"));
  const core = byId.get(field(selected ?? {}, "remoteCandidateId"));
  if (browser === undefined || core === undefined) {
    return undefined;
  }
  if (field(core, "candidateType") === "relay") {
    return "relay";
  }
  if (field(browser, "candidateType") === "relay") {
    return relayOf(field(browser, "url"), iceServers);
  }
  return [browser, core].some((end) => isReachableFromOutside(addressOf(end))) ? "internet" : "lan";
}

/** A candidate's address: the one the browser names it by, else its IP. */
function addressOf(candidate: object): string {
  const named = field(candidate, "address");
  return named === "" ? field(candidate, "ip") : named;
}

/** Which relay the TURN server at url is, by its credential; or the one relay iceServers hold. */
function relayOf(url: string, iceServers: readonly IceServer[]): RouteSeen {
  const relays = iceServers.filter((server) => urlsOfServer(server).some(isRelayUrl));
  const named = relays.filter((server) => urlsOfServer(server).includes(url));
  const [only, ...others] = named.length > 0 ? named : relays;
  if (only === undefined || others.length > 0) {
    return "relay";
  }
  const username = only.username ?? "";
  if (/^\d+:found$/u.test(username)) {
    return "householdRelay";
  }
  return /^\d+:client:[^:]+:\d+$/u.test(username) ? "paidRelay" : "relay";
}
