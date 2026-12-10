// SPDX-License-Identifier: MPL-2.0

import type { operations } from "./gen/api.ts";
import { problemFromAnswer } from "./problem.ts";
import type { FetchRequest } from "./switchable-fetch.ts";

/** The core's answers to a wait for a chunk being made, as the API declares them. */
type MadeAnswers = operations["headChunkFile"]["responses"];

/** The core's answer that the chunk is not made yet: its hold ran out (D250 §5). */
const notMadeYetStatus: 425 = 425 satisfies keyof MadeAnswers;

/** What a wait for a chunk being made ended with: the chunk made, or the core's hold run out first. */
export type ChunkMade = "made" | "notYet";

/** How a wait for a chunk being made is sent. */
export interface ChunkMadeAsking {
  /** The headers its GET was sent with: its authorization, and whether a seek took the player there. */
  readonly headers: Iterable<readonly [string, string]>;
  /** Ends the wait: the player no longer wants the chunk. */
  readonly signal: AbortSignal;
  /** How the player's chunks are sent, where not by the page's own fetch (the cast receiver's). */
  readonly fetch?: FetchRequest | undefined;
}

/**
 * Waits on the core for a chunk it answered 425 for, being made: a HEAD of the chunk's URL, which the
 * core holds until the chunk's node makes it, for up to 30 s, and answers with the chunk's head, or
 * 425 when it is still not made (headChunkFile, D625 §2). It goes the way the chunk's GET went, the
 * page's fetch through its service worker or the given one, so its transport and authorization are
 * the GET's, and apart from the player's loader, so no player counts the wait as the chunk's download.
 * Any other answer is thrown as the problem it is.
 */
export async function chunkMade(url: string, asking: ChunkMadeAsking): Promise<ChunkMade> {
  const request = new Request(url, {
    method: "HEAD",
    headers: [...asking.headers].map(([name, value]): [string, string] => [name, value]),
    credentials: "same-origin",
    signal: asking.signal,
  });
  const answer = await (asking.fetch ?? fetch)(request);
  if (answer.ok) {
    return "made";
  }
  if (answer.status === notMadeYetStatus) {
    return "notYet";
  }
  throw await problemFromAnswer(answer);
}
