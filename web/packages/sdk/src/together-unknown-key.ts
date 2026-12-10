// SPDX-License-Identifier: MPL-2.0

/**
 * What a page does as the core refuses a key one of its Watch Together messages (D670), or its live
 * connection's (D673), had, unknownKey: the core acted on nothing in the message. Either the page is
 * not the client the core serves, and the page loads that client, or it is, and the key is a bug in
 * this client. Only the page can tell which (its app's update watch), so the page says what it does
 * (answerUnknownKeysBy); a page that says nothing, the Cast receiver's, reports it. Each key is
 * answered once on each channel in a page's life, however often its messages are refused for it.
 */

import { reportFailure } from "./problem.ts";

/** The channel whose message the core refused for a key: Watch Together's (D670), or the live one (D673). */
export type UnknownKeyChannel = "together" | "live";

/** A channel's message, as a report names it. */
const messageOf: Readonly<Record<UnknownKeyChannel, string>> = {
  together: "a Watch Together message",
  live: "a live connection's message",
};

/** The decision a channel's refusal is by, as a report cites it. */
const decisionOf: Readonly<Record<UnknownKeyChannel, string>> = { together: "D670", live: "D673" };

/** What a page does with a key the core refused on a channel, once per key on each channel. */
export type AnswersUnknownKey = (key: string, channel: UnknownKeyChannel) => void;

/** The longest key a report names: the core names at most 64 bytes of it. */
const keyMost = 64;

/** Reports a refused key as this client's bug: the default answer, and a page's when it is current. */
export function reportUnknownKey(
  key: string,
  why = "nothing says this page is older than the core",
  channel: UnknownKeyChannel = "together",
): void {
  reportFailure(
    `the core refused ${messageOf[channel]} for its key ${JSON.stringify(key.slice(0, keyMost))}, which it does not know, and acted on nothing in it; ${why}, so the key is a bug in this client (${decisionOf[channel]})`,
    "Orpheum:",
  );
}

/**
 * Reports a refused key of a page that could not learn which client the server serves: it may be
 * the older, left open across an update, so the key is not said to be a bug.
 */
export function reportUnknownKeyOfUnknownAge(
  key: string,
  channel: UnknownKeyChannel = "together",
): void {
  reportFailure(
    `the core refused ${messageOf[channel]} for its key ${JSON.stringify(key.slice(0, keyMost))}, which it does not know, and acted on nothing in it; the server could not be asked which client it serves, so whether this page is older than the core is not known (${decisionOf[channel]})`,
    "Orpheum:",
  );
}

/** The default answer: a report of the key as this client's bug. */
const reportsUnknownKey: AnswersUnknownKey = (key, channel) => {
  reportUnknownKey(key, undefined, channel);
};

let answer: AnswersUnknownKey = reportsUnknownKey;

/** The keys answered on this page, by channel. */
const answered: Readonly<Record<UnknownKeyChannel, Set<string>>> = {
  together: new Set<string>(),
  live: new Set<string>(),
};

/** Sets what this page does with a key the core refuses; undefined for the default, a report. */
export function answerUnknownKeysBy(answers: AnswersUnknownKey | undefined): void {
  answer = answers ?? reportsUnknownKey;
}

/** Answers a key the core refused on channel, the first time it is refused on it on this page. */
export function heardUnknownKey(key: string, channel: UnknownKeyChannel = "together"): void {
  if (answered[channel].has(key)) {
    return;
  }
  answered[channel].add(key);
  answer(key, channel);
}
