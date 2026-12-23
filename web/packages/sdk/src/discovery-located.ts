// SPDX-License-Identifier: MPL-2.0

/**
 * What a discovery's locate answers, read (docs/contributors/design/discovery-protocol.md §3.2,
 * §3.3): the core's id, its ICE servers and the names it publishes by family.
 */

import type { IceServer } from "./rtc-types.ts";

/** An address family, as a discovery sees a request's source or a core's name reaches it. */
type Family = "ipv6" | "ipv4";

/**
 * The core's public names by address family, of the discovery's paths, and the family the discovery
 * saw the page's request from, by the network prefix it answered: what a dead end's cause is judged
 * by (D398 §1). The prefix itself is kept nowhere.
 */
export interface Families {
  readonly ipv6Urls: readonly string[];
  readonly ipv4Urls: readonly string[];
  readonly seenOver: Family | undefined;
}

/** Where the core is, as a discovery's locate or paths answers. */
export interface Located {
  readonly coreId: string;
  readonly iceServers: IceServer[];
  /** The core's published names, LAN, IPv6 then IPv4, as HTTPS URLs: tried before WebRTC (§3.3). */
  readonly directUrls: readonly string[];
  /** Those of directUrls that are the core's LAN names, reached only in its house (§3.2). */
  readonly lanUrls: readonly string[];
  /** The core's public names by family, and the family the discovery saw this request from. */
  readonly families: Families;
  /** Locate's alone: good for paths and offers for a few minutes, never renewed. */
  readonly bootstrapToken?: string;
  /**
   * When the bootstrap token this answer gave, or was asked by, ends, on the asking client's
   * monotonic clock (DiscoveryClient.nowMs): the seconds the discovery said it has left, counted from
   * the asking, so never later than the discovery's own end (D806 §1, §2). Absent where it said none.
   */
  readonly bootstrapEndsAtMs?: number;
  /**
   * The discovery's IPv6 probe name, an HTTPS URL of a name with an IPv6 address alone, which the
   * first race fetches to judge whether this network has IPv6 (probeIpv6; D398 §7); absent from a
   * discovery that has none.
   */
  readonly ipv6Probe?: string;
}

/** The discovery's IPv6 probe name, when it names an HTTPS URL. */
function ipv6ProbeOf(named: unknown): string | undefined {
  if (typeof named !== "string" || !named.startsWith("https://")) {
    return undefined;
  }
  try {
    return new URL(named).href;
  } catch {
    return undefined;
  }
}

/** An ICE server as the discovery names it, or none when it is not one. */
function iceServerOf(named: unknown): IceServer[] {
  if (typeof named !== "object" || named === null) {
    return [];
  }
  const urls: unknown = Reflect.get(named, "urls");
  const username: unknown = Reflect.get(named, "username");
  const credential: unknown = Reflect.get(named, "credential");
  if (!Array.isArray(urls) || !urls.every((url): url is string => typeof url === "string")) {
    return [];
  }
  return [
    {
      urls,
      ...(typeof username === "string" ? { username } : {}),
      ...(typeof credential === "string" ? { credential } : {}),
    },
  ];
}

/** The kinds of path a direct URL names (the protocol's §3.2). */
const directKinds = new Set(["lan", "ipv6", "ipv4"]);

/** The kind of the core's names reached only in its house. */
const lanKinds = new Set(["lan"]);

/** The kinds of the core's public names by address family. */
const ipv6Kinds = new Set(["ipv6"]);
const ipv4Kinds = new Set(["ipv4"]);

/**
 * Whether url is at one of coreId's own names, "https://<label>.<coreId>.<zone>": the only direct
 * path a page takes for the core, so a discovery naming another host, another core's among them,
 * is never sent what the page holds for this one, a hand-off's code above all (the device code
 * audit's H1, 2026-10-20). The page's CSP holds the zone.
 */
function isAtCoresName(url: string, coreId: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  const labels = host.split(".");
  return labels.length >= 4 && labels[1] === coreId;
}

/**
 * The direct paths' URLs a discovery's answer names for coreId, in its order, of the kinds asked
 * for; anything else is left out, a URL at another host than one of the core's own names too.
 */
function directUrlsOf(
  paths: unknown,
  coreId: string,
  kinds: ReadonlySet<string> = directKinds,
): string[] {
  if (!Array.isArray(paths)) {
    return [];
  }
  return paths.flatMap((path: unknown) => {
    if (typeof path !== "object" || path === null) {
      return [];
    }
    const kind: unknown = Reflect.get(path, "kind");
    const url: unknown = Reflect.get(path, "url");
    return typeof kind === "string" &&
      kinds.has(kind) &&
      typeof url === "string" &&
      url.startsWith("https://") &&
      isAtCoresName(url, coreId)
      ? [url]
      : [];
  });
}

/**
 * Where the core is, as the discovery's answer says, asked at askedAtMs on the client's monotonic
 * clock, from which the bootstrap token's end is counted.
 */
export function locatedOf(answer: unknown, askedAtMs?: number): Located {
  const field = (name: string): unknown =>
    typeof answer === "object" && answer !== null ? Reflect.get(answer, name) : undefined;
  const coreId = field("coreId");
  const iceServers = field("iceServers");
  const bootstrapToken = field("bootstrapToken");
  const endsInSeconds = field("bootstrapEndsInSeconds");
  const ipv6Probe = ipv6ProbeOf(field("ipv6Probe"));
  if (typeof coreId !== "string") {
    throw new Error("the discovery's answer names no server");
  }
  return {
    coreId,
    iceServers: Array.isArray(iceServers) ? iceServers.flatMap(iceServerOf) : [],
    directUrls: directUrlsOf(field("paths"), coreId),
    lanUrls: directUrlsOf(field("paths"), coreId, lanKinds),
    families: {
      ipv6Urls: directUrlsOf(field("paths"), coreId, ipv6Kinds),
      ipv4Urls: directUrlsOf(field("paths"), coreId, ipv4Kinds),
      seenOver: familyOf(field("clientPrefix")),
    },
    ...(typeof bootstrapToken === "string" ? { bootstrapToken } : {}),
    ...(typeof endsInSeconds === "number" && askedAtMs !== undefined
      ? { bootstrapEndsAtMs: askedAtMs + endsInSeconds * 1000 }
      : {}),
    ...(ipv6Probe === undefined ? {} : { ipv6Probe }),
  };
}

/** The family of a network prefix the discovery saw a request from ("2001:db8::/64"), if it names one. */
function familyOf(clientPrefix: unknown): Family | undefined {
  if (typeof clientPrefix !== "string") {
    return undefined;
  }
  if (clientPrefix.includes(":")) {
    return "ipv6";
  }
  return clientPrefix.includes(".") ? "ipv4" : undefined;
}
