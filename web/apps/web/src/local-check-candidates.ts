// SPDX-License-Identifier: MPL-2.0

/**
 * The WebRTC candidates of the browser check's trial (same-network.md §3.3, §3.7): what each is, and
 * the offer or answer with only those the check keeps, local addresses alone, host candidates alone.
 */

/** What a candidate's address is, as the trial records it. */
export type CandidateKind =
  "mdns" | "private" | "linkLocal" | "uniqueLocal" | "carrier" | "tailscale" | "public" | "other";

/** One candidate of a session description: its address, its kind and its type (host, srflx, …). */
export interface Candidate {
  readonly address: string;
  readonly kind: CandidateKind;
  readonly type: string;
}

/** The kinds the check keeps (same-network.md §3.3): a `.local` name, or a private or local address. */
const keptKinds: ReadonlySet<CandidateKind> = new Set([
  "mdns",
  "private",
  "linkLocal",
  "uniqueLocal",
]);

/** An IPv4 address's four parts, or undefined for none. */
function ipv4Parts(address: string): readonly number[] | undefined {
  const parts = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/u.exec(address);
  return parts === null ? undefined : parts.slice(1).map(Number);
}

/** The IPv4 ranges the trial tells apart: the first part, and the second's first and last. */
const ipv4Ranges: readonly (readonly [number, number, number, CandidateKind])[] = [
  [10, 0, 255, "private"],
  [172, 16, 31, "private"],
  [192, 168, 168, "private"],
  [100, 64, 127, "carrier"],
  [169, 254, 254, "linkLocal"],
];

/** What an IPv4 address is. */
function ipv4KindOf([first = 0, second = 0]: readonly number[]): CandidateKind {
  const range = ipv4Ranges.find(([at, from, to]) => first === at && second >= from && second <= to);
  return range?.[3] ?? "public";
}

/** What an IPv6 address is, by its first group. */
function ipv6KindOf(address: string): CandidateKind {
  const lower = address.toLowerCase();
  if (lower.startsWith("fd7a:115c:a1e0:")) {
    return "tailscale";
  }
  const first = Number.parseInt(lower.split(":")[0] ?? "", 16);
  if (Number.isNaN(first)) {
    return "other";
  }
  if ((first & 0xffc0) === 0xfe80) {
    return "linkLocal";
  }
  return (first & 0xfe00) === 0xfc00 ? "uniqueLocal" : "public";
}

/** What a candidate's address is: a `.local` name, or an address by its range. */
export function candidateKindOf(address: string): CandidateKind {
  if (address.toLowerCase().endsWith(".local")) {
    return "mdns";
  }
  const parts = ipv4Parts(address);
  if (parts !== undefined) {
    return ipv4KindOf(parts);
  }
  return address.includes(":") ? ipv6KindOf(address) : "other";
}

/** The candidate a candidate line or attribute gives, or undefined where it is none. */
export function candidateOf(line: string): Candidate | undefined {
  const fields = /candidate:\S+ \d+ \S+ \d+ (\S+) \d+ typ (\S+)/u.exec(line);
  if (fields === null) {
    return undefined;
  }
  const [, address = "", type = ""] = fields;
  return { address, kind: candidateKindOf(address), type };
}

/** The candidates a session description holds. */
export function candidatesOf(sdp: string): Candidate[] {
  return sdp.split(/\r?\n/u).flatMap((line) => candidateOf(line) ?? []);
}

/** Whether the check keeps candidate: a host one at a local address (same-network.md §3.3). */
export function isKept(candidate: Candidate): boolean {
  return candidate.type === "host" && keptKinds.has(candidate.kind);
}

/** sdp with every candidate the check does not keep dropped, the others as they were. */
export function keptLocal(sdp: string): string {
  return sdp
    .split(/\r?\n/u)
    .filter((line) => {
      const candidate = line.startsWith("a=candidate:") ? candidateOf(line) : undefined;
      return candidate === undefined || isKept(candidate);
    })
    .join("\r\n");
}
