// SPDX-License-Identifier: MPL-2.0

/**
 * What a page does as the core refuses a key one of its Watch Together messages had, unknownKey
 * (D670): the core acted on nothing in the message. Either the page is not the client the core
 * serves, and the page loads that client, or it is, and the key is a bug in this client. Only the
 * page can tell which (its app's update watch), so the page says what it does
 * (answerUnknownKeysBy); a page that says nothing, the Cast receiver's, reports it. Each key is
 * answered once in a page's life, however often its messages are refused for it.
 */

import { reportFailure } from "./problem.ts";

/** What a page does with a key the core refused, once per key. */
export type AnswersUnknownKey = (key: string) => void;

/** The longest key a report names: the core names at most 64 bytes of it. */
const keyMost = 64;

/** Reports a refused key as this client's bug: the default answer, and a page's when it is current. */
export function reportUnknownKey(
  key: string,
  why = "nothing says this page is older than the core",
): void {
  reportFailure(
    `the core refused a Watch Together message for its key ${JSON.stringify(key.slice(0, keyMost))}, which it does not know, and acted on nothing in it; ${why}, so the key is a bug in this client (D670)`,
    "Orpheum:",
  );
}

/**
 * Reports a refused key of a page that could not learn which client the server serves: it may be
 * the older, left open across an update, so the key is not said to be a bug.
 */
export function reportUnknownKeyOfUnknownAge(key: string): void {
  reportFailure(
    `the core refused a Watch Together message for its key ${JSON.stringify(key.slice(0, keyMost))}, which it does not know, and acted on nothing in it; the server could not be asked which client it serves, so whether this page is older than the core is not known (D670)`,
    "Orpheum:",
  );
}

let answer: AnswersUnknownKey = reportUnknownKey;

/** The keys answered on this page. */
const answered = new Set<string>();

/** Sets what this page does with a key the core refuses; undefined for the default, a report. */
export function answerUnknownKeysBy(answers: AnswersUnknownKey | undefined): void {
  answer = answers ?? reportUnknownKey;
}

/** Answers a key the core refused, the first time it is refused on this page. */
export function heardUnknownKey(key: string): void {
  if (answered.has(key)) {
    return;
  }
  answered.add(key);
  answer(key);
}
