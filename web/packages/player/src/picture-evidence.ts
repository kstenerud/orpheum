// SPDX-License-Identifier: MPL-2.0

/**
 * What a device has shown of its picture buffer's size, kept in the browser's storage for its user
 * agent, and the limit worked out from it (D651): the most picture it has held at once, which only
 * rises, and its recent refusals, each a bound the buffer is smaller than. A refusal proves less
 * than it seems: one came with a single 0.37 MB chunk held on a Chromecast whose table says 31.5 MB,
 * and taken as the buffer's size it held every cast at the lowest level for days (2026-12-09). So
 * the limit is never kept, only the evidence, and it is worked out again at each playback.
 */

/** A refusal kept: the bytes held as it came and the chunk refused, when, and in which playback. */
interface Refusal {
  /** The buffer is smaller than this: what it held as the refusal came, and the chunk refused. */
  readonly boundBytes: number;
  readonly refusedAtMs: number;
  /** The playback it came in, by when its room was made. */
  readonly playbackId: number;
}

/** What a device has shown of its picture buffer. */
export interface PictureEvidence {
  /** The most picture bytes it has held at once, across playbacks. */
  readonly mostHeldBytes: number;
  /** Its recent refusals, the tightest of each playback, none at or below mostHeldBytes. */
  readonly refusals: readonly Refusal[];
}

/** No evidence: the table's limit holds. */
const noEvidence: PictureEvidence = { mostHeldBytes: 0, refusals: [] };

/** Where a device's evidence is kept, for its next playback, and the clock it is timed by. */
export interface EvidenceMemory {
  readonly read: () => PictureEvidence;
  /** Keeps evidence, joined with what is kept already, as by another tab. */
  readonly write: (evidence: PictureEvidence) => void;
  readonly nowMs: () => number;
}

/** The browser's storage as EvidenceMemory uses it; any of these may throw. */
export type EvidenceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The storage key the evidence is kept under. */
const pictureBufferEvidenceKey = "orpheum.pictureBufferEvidence";

/** The key a learnt limit was kept under before D651; never read again, removed where found. */
const pictureBufferLimitKey = "orpheum.pictureBufferLimit";

/**
 * The most refusals kept, the most recent: enough for the few playbacks a limit is worked out from,
 * few enough that a passing refusal is soon gone. A justified constant (D651).
 */
const refusalsKeptAtMost = 8;

/**
 * How old the newest refusal under a limit may grow before a playback tests the limit again (D651
 * §5), the week D494's batch gave a learnt limit (the owner, 2026-11-16: "7 days is fine").
 */
export const refusalsTestedAfterMs: number = 7 * 24 * 60 * 60 * 1000;

/**
 * How far a playback testing a limit lets the buffer go past it: one chunk more, about, on the
 * devices whose limit is low (D651 §5). A justified constant.
 */
export const testedShareAboveLimit = 1.25;

/**
 * How far the most held must rise past what is kept before it is written again: it rises at nearly
 * every chunk at a playback's start, and a megabyte is under any chunk that matters to a limit. A
 * justified constant (D651).
 */
export const mostHeldWrittenEveryBytes = 1_000_000;

/** Bytes as megabytes, for a note: "28.3 MB". */
export function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** The browser's local storage, or undefined where it refuses it. */
export function browserStorage(): EvidenceStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Of a kept refusal, the refusal; undefined where it is not one. A refusal kept before D783 named its
 * instant atMs: it is read under that name once, and written back as refusedAtMs with the next
 * evidence (D783 §5). Here, not in renamed-keys.ts, because a cast receiver keeps evidence too and
 * runs no key moves of its own (client-keys.ts). The older reading goes after one release.
 */
function refusalOf(kept: unknown): Refusal | undefined {
  if (typeof kept !== "object" || kept === null) {
    return undefined;
  }
  const boundBytes: unknown = Reflect.get(kept, "boundBytes");
  const refusedAtMs: unknown = Reflect.get(kept, "refusedAtMs") ?? Reflect.get(kept, "atMs");
  const playbackId: unknown = Reflect.get(kept, "playbackId");
  return typeof boundBytes === "number" &&
    boundBytes > 0 &&
    typeof refusedAtMs === "number" &&
    typeof playbackId === "number"
    ? { boundBytes, refusedAtMs, playbackId }
    : undefined;
}

/** Of kept evidence, the evidence; undefined where it is not evidence. */
function evidenceOf(kept: object): PictureEvidence | undefined {
  const mostHeldBytes: unknown = Reflect.get(kept, "mostHeldBytes");
  const list: unknown = Reflect.get(kept, "refusals");
  if (typeof mostHeldBytes !== "number" || mostHeldBytes < 0 || !Array.isArray(list)) {
    return undefined;
  }
  const items: readonly unknown[] = list;
  const refusals = items.map(refusalOf).filter((each) => each !== undefined);
  return refusals.length === items.length ? { mostHeldBytes, refusals } : undefined;
}

/**
 * The evidence kept in storage for userAgent: none for another's, or where storage refuses, and
 * none, told, for no evidence.
 */
function keptIn(
  storage: EvidenceStorage | undefined,
  userAgent: string,
  told: (note: string) => void,
): PictureEvidence {
  let text: string | null | undefined;
  try {
    text = storage?.getItem(pictureBufferEvidenceKey);
  } catch {
    return noEvidence;
  }
  let kept: unknown;
  try {
    kept = JSON.parse(text ?? "null");
  } catch {
    told("picture buffer evidence: the kept one is not JSON, and is none");
    return noEvidence;
  }
  if (kept === null) {
    return noEvidence;
  }
  if (typeof kept === "object" && Reflect.get(kept, "userAgent") !== userAgent) {
    return noEvidence;
  }
  const evidence = typeof kept === "object" ? evidenceOf(kept) : undefined;
  if (evidence === undefined) {
    told("picture buffer evidence: the kept one is not evidence, and is none");
    return noEvidence;
  }
  return evidence;
}

/**
 * a and b as one: the most held of either, and the tightest refusal of each playback, the most
 * recent refusalsKeptAtMost of them, none the most held contradicts.
 */
export function joinedEvidence(a: PictureEvidence, b: PictureEvidence): PictureEvidence {
  const mostHeldBytes = Math.max(a.mostHeldBytes, b.mostHeldBytes);
  const byPlayback = new Map<number, Refusal>();
  for (const refusal of [...a.refusals, ...b.refusals]) {
    const before = byPlayback.get(refusal.playbackId);
    if (before === undefined || refusal.boundBytes < before.boundBytes) {
      byPlayback.set(refusal.playbackId, refusal);
    }
  }
  const refusals = [...byPlayback.values()]
    .filter((each) => each.boundBytes > mostHeldBytes)
    .sort((x, y) => y.refusedAtMs - x.refusedAtMs)
    .slice(0, refusalsKeptAtMost);
  return { mostHeldBytes, refusals };
}

/**
 * The evidence kept in storage with userAgent, read back only by the same user agent: a browser
 * updated, or another on the same origin, shows its own. Storage refused or throwing keeps nothing.
 * A kept value that is no evidence is said, through told, and read as none; a limit kept before
 * D651 is removed at the read.
 */
export function evidenceMemoryIn(
  storage: EvidenceStorage | undefined,
  device: {
    readonly userAgent: string;
    readonly nowMs: () => number;
    readonly told: (note: string) => void;
  },
): EvidenceMemory {
  const { userAgent, nowMs, told } = device;
  return {
    read: () => {
      try {
        storage?.removeItem(pictureBufferLimitKey);
      } catch {
        // Left: nothing reads it.
      }
      return keptIn(storage, userAgent, told);
    },
    write: (evidence) => {
      try {
        const kept = keptIn(storage, userAgent, () => undefined);
        storage?.setItem(
          pictureBufferEvidenceKey,
          JSON.stringify({ userAgent, ...joinedEvidence(kept, evidence) }),
        );
      } catch {
        // Nothing kept: the next playback shows it again.
      }
    },
    nowMs,
  };
}

/** A limit worked out from kept refusals: its bytes, and how many refusals say it. */
export interface RefusedLimit {
  readonly bytes: number;
  readonly refusals: number;
}

/**
 * The limit evidence's refusals set below assumedBytes (D651 §3): the second-tightest bound of
 * them, so refusals of two playbacks agree the buffer is smaller, each above the most held, which
 * joinedEvidence and the room keep so; undefined where fewer than two say less than assumedBytes.
 */
export function refusedLimitOf(
  evidence: PictureEvidence,
  assumedBytes: number,
): RefusedLimit | undefined {
  const bounds = evidence.refusals
    .filter((each) => each.boundBytes > evidence.mostHeldBytes && each.boundBytes < assumedBytes)
    .map((each) => each.boundBytes)
    .sort((x, y) => x - y);
  const bytes = bounds[1];
  return bytes === undefined
    ? undefined
    : { bytes, refusals: bounds.filter((each) => each <= bytes).length };
}

/**
 * Whether a playback started at startedMs tests limit (D651 §5): the newest refusal at or under the
 * bytes a test would let the buffer hold, testedBytes, is refusalsTestedAfterMs old or more. A test
 * refused at or under them renews the limit; one refused above them would leave it tested again at
 * every playback.
 */
export function isTested(
  evidence: PictureEvidence,
  testedBytes: number,
  startedMs: number,
): boolean {
  const newestMs = Math.max(
    ...evidence.refusals
      .filter((each) => each.boundBytes <= testedBytes)
      .map((each) => each.refusedAtMs),
  );
  return startedMs - newestMs >= refusalsTestedAfterMs;
}
