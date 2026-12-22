// SPDX-License-Identifier: MPL-2.0

/**
 * The one question that never changes (D586 §3, §6, §7): "are we compatible?", asked of a core or
 * a discovery before anything else. The asker says the version of the answer it reads, its role, its
 * release and the range it speaks on each boundary; the answer says which side, if either, is too
 * old, in words to show and a link to recover by. An answerer answers in the version asked, so this
 * reader reads every version up to its own, each by its own reader (D785 §1): leniently, as the
 * oldest asker must read the newest answerer, a key it does not know passed over and a verdict it
 * does not know read as unknown. Go's discovery/compat is the answering side, and its goldens each
 * version's frozen shape.
 */

/** Where every core and discovery answers the question, outside every versioned prefix. */
export const compatPath = "/.well-known/orpheum/compat";

/**
 * The newest version of the answer this reader reads, which it asks for (D785 §1). Every version
 * from 1 to it has its reader below and its golden beside Go's; raising it without either fails
 * compat.test.ts.
 */
export const compatVersion = 2;

/**
 * The boundaries' names, which never change (D785 §4), held to Go's by the twin fixture
 * discovery/compat/testdata/boundaries.json.
 */
export const compatBoundaries = {
  api: "api",
  discoveryCore: "discovery-core",
  loader: "loader",
  protocol: "protocol",
  together: "together",
} as const;

/**
 * The prefix of the boundary every question names and no answerer speaks, "grease-<n>:0-0", so an
 * answerer that refuses a boundary it does not know is found before a real new one is (D785 §4).
 */
export const compatGreasePrefix = "grease-";

/** What an asker is. */
export type CompatRole = "web-client" | "loader" | "native" | "core";

/** Which side, if either, is too old for the other: what the answering side judged. */
export type CompatVerdict = "ok" | "askerTooOld" | "answererTooOld" | "unknown";

/** The versions of one boundary a side speaks, its oldest and its newest, both included. */
type CompatRange = readonly [oldest: number, newest: number];

/** The range a side speaks on each boundary it names ("api", "loader", "discovery-core", …). */
export type CompatSpeaks = Readonly<Record<string, CompatRange>>;

/** What the asker says of itself. */
export interface CompatQuestion {
  readonly role: CompatRole;
  /** The asker's codebase's name (D675 §6), "orpheum-web"; not said when not given. */
  readonly name?: string | undefined;
  readonly release: string;
  readonly speaks: CompatSpeaks;
}

/** The answerer's answer, in the newest shape whichever version it came in. */
export interface CompatAnswered {
  readonly kind: "answered";
  /** The version of the answer the answerer names. */
  readonly answerVersion: number;
  /** What the answerer is: "core" or "discovery", or one this reader does not know. */
  readonly role: string;
  /** The answerer's codebase's name (D675 §6), "orpheum-core"; absent when it says none, as Go omits it. */
  readonly name?: string;
  readonly release: string;
  readonly speaks: CompatSpeaks;
  readonly verdict: CompatVerdict;
  /** What to tell the person, in the answerer's words: what to show where the asker has none. */
  readonly verdictMessage: string;
  /** The link they recover by; empty for none. */
  readonly recoveryUrl: string;
}

/** The question could not be asked, or what came back was no answer: an answerer older than it. */
interface CompatNotAsked {
  readonly kind: "couldNotAsk";
  /** What happened, for a person to copy. */
  readonly reason: string;
}

/** What asking came to. */
export type CompatResult = CompatAnswered | CompatNotAsked;

/** How to ask: the browser's fetch unless a test gives another, and a signal to give up by. */
export interface CompatAsking {
  readonly fetch?: typeof fetch | undefined;
  readonly signal?: AbortSignal | undefined;
}

const verdicts: readonly CompatVerdict[] = ["ok", "askerTooOld", "answererTooOld", "unknown"];

/** The verdict text names, or unknown when it names none this reader knows. */
function verdictOf(text: unknown): CompatVerdict {
  return verdicts.find((verdict) => verdict === text) ?? "unknown";
}

/** A grease boundary's number: any, so no answerer can come to expect one. */
function greaseNumber(): number {
  return (crypto.getRandomValues(new Uint16Array(1))[0] ?? 0) % 1000;
}

/**
 * The question as the answerer reads it from a GET's query: GET /compat's, and the core's start's
 * beside its own keys (D723 §1). It asks for compatVersion under answerVersion, which an answerer
 * reads before version 1's compat (D785 §2), and names a grease boundary beside the asker's own.
 */
export function compatQueryOf(question: CompatQuestion, grease: number = greaseNumber()): string {
  const speaks = [
    ...Object.entries(question.speaks).map(
      ([name, [oldest, newest]]) => `${name}:${String(oldest)}-${String(newest)}`,
    ),
    `${compatGreasePrefix}${String(grease)}:0-0`,
  ].join(",");
  return new URLSearchParams({
    answerVersion: String(compatVersion),
    role: question.role,
    ...(question.name === undefined ? {} : { name: question.name }),
    release: question.release,
    speaks,
  }).toString();
}

/**
 * Asks the core or discovery at baseUrl the question, once. It never throws: a fetch that fails,
 * a 404 (an answerer older than the question), a 429 or a 5xx, an answer not JSON, comes back as
 * could not ask, for the caller to show or ask again; how long to wait is the caller's signal.
 */
export async function askCompat(
  baseUrl: string,
  question: CompatQuestion,
  asking: CompatAsking = {},
): Promise<CompatResult> {
  const send = asking.fetch ?? fetch;
  const url = `${baseUrl.replace(/\/+$/u, "")}${compatPath}?${compatQueryOf(question)}`;
  try {
    const response = await send(url, { signal: asking.signal ?? null, cache: "no-store" });
    if (!response.ok) {
      return { kind: "couldNotAsk", reason: `${url} answered ${String(response.status)}` };
    }
    const answer = compatAnswerOf(await response.json());
    return answer ?? { kind: "couldNotAsk", reason: `${url} answered no compatibility answer` };
  } catch (error) {
    return { kind: "couldNotAsk", reason: `${url}: ${String(error)}` };
  }
}

/** A version, as the answer writes one: a whole number, not below 0. */
function isVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** The ranges of speaks that read as ranges; any other entry is passed over. */
function speaksOf(speaks: unknown): CompatSpeaks {
  if (typeof speaks !== "object" || speaks === null || Array.isArray(speaks)) {
    return {};
  }
  const ranges: Record<string, CompatRange> = {};
  for (const [name, range] of Object.entries(speaks)) {
    if (Array.isArray(range) && range.length === 2 && isVersion(range[0]) && isVersion(range[1])) {
      ranges[name] = [range[0], range[1]];
    }
  }
  return ranges;
}

/** text when it is a string, else empty. */
function textOf(text: unknown): string {
  return typeof text === "string" ? text : "";
}

/** The keys each version names the words and the link by: what its reader reads them from. */
interface VersionKeys {
  readonly verdictMessage: string;
  readonly recoveryUrl: string;
}

/**
 * Every version this reader reads, by its number: version 1 said the words as "words" and the link
 * as "recover" (D586 §7); version 2 as "verdictMessage" and "recoveryUrl" (D785 §2). A new version
 * adds its reader here.
 */
export const compatReaders: Readonly<Record<number, VersionKeys>> = {
  1: { verdictMessage: "words", recoveryUrl: "recover" },
  2: { verdictMessage: "verdictMessage", recoveryUrl: "recoveryUrl" },
};

/**
 * The version an answer names: answerVersion, else version 1's compat, else 1, as an answer
 * before the version was named would be.
 */
function versionNamed(answer: ReadonlyMap<string, unknown>): number {
  const named = answer.get("answerVersion");
  const compat = answer.get("compat");
  if (isVersion(named)) {
    return named;
  }
  return isVersion(compat) ? compat : 1;
}

/**
 * The answer body says, read by the reader of the version it names, leniently: keys it does not
 * know passed over, a verdict it does not know read as unknown, a field missing or of another type
 * read as empty, a version newer than this reader's read by its newest. Undefined when body is not
 * a JSON object at all.
 */
export function compatAnswerOf(body: unknown): CompatAnswered | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return undefined;
  }
  const answer = new Map<string, unknown>(Object.entries(body));
  const answerVersion = versionNamed(answer);
  const keys = compatReaders[answerVersion] ?? compatReaders[compatVersion];
  const name = textOf(answer.get("name"));
  return {
    kind: "answered",
    answerVersion,
    role: textOf(answer.get("role")),
    ...(name === "" ? {} : { name }),
    release: textOf(answer.get("release")),
    speaks: speaksOf(answer.get("speaks")),
    verdict: verdictOf(answer.get("verdict")),
    verdictMessage: textOf(keys === undefined ? undefined : answer.get(keys.verdictMessage)),
    recoveryUrl: textOf(keys === undefined ? undefined : answer.get(keys.recoveryUrl)),
  };
}
