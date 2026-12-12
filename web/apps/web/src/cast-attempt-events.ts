// SPDX-License-Identifier: MPL-2.0

/**
 * The Cast events of the page's latest cast to a Google Cast device, each with its time in
 * milliseconds from the attempt's start, for the core's log alone: a guest cast's failure carries
 * them (google-cast.ts, attachLogDetail), so the next "did not say it was ready in time" says
 * whether Chrome delivered the receiver's answer, and on which session (VQ482). Bounded, and never
 * holding a grant, a token or a session id: a session is named by its mark (castSessionMark).
 */

/** How many of an attempt's events are kept: its last. */
export const castAttemptEventsKept = 40;

/** The longest text of an attempt's events: the core's bound of what failed (whatFailed). */
const eventsTextMost = 500;

/** What the text of an attempt's events begins with. */
const eventsTextStart = "cast events, ms from the ask: ";

/** The attempt's events, oldest first, and when it began. */
const attempt: { startedAtMs: number; events: string[] } = { startedAtMs: Date.now(), events: [] };

/** Begins a cast attempt: its events from now on, those of the attempt before let go. */
export function beginCastAttempt(): void {
  attempt.startedAtMs = Date.now();
  attempt.events = [];
}

/** Notes what in the attempt's events, at its time from the attempt's start; the oldest dropped past the bound. */
export function noteCastEvent(what: string): void {
  attempt.events.push(`+${String(Date.now() - attempt.startedAtMs)} ${what}`);
  if (attempt.events.length > castAttemptEventsKept) {
    attempt.events.shift();
  }
}

/**
 * The attempt's events as one line within the core's bound, oldest first; where they do not fit, the
 * last that do, after an ellipsis.
 */
export function castAttemptEventsText(): string {
  const events = attempt.events.join("; ");
  const room = eventsTextMost - eventsTextStart.length;
  return eventsTextStart + (events.length > room ? `…${events.slice(1 - room)}` : events);
}

/** The marks of the sessions named so far: one per session object, in the order first named. */
const marks = new WeakMap<object, string>();

/** How many sessions have been marked. */
let marked = 0;

/**
 * A short mark of session, the SDK's: its object's number on the page (s1, s2, …), so the session
 * the page listens on can be told from the one Chrome holds, and no id of it is logged; "none" where
 * there is no session.
 */
export function castSessionMark(session: unknown): string {
  if (typeof session !== "object" || session === null) {
    return "none";
  }
  let mark = marks.get(session);
  if (mark === undefined) {
    marked += 1;
    mark = `s${String(marked)}`;
    marks.set(session, mark);
  }
  return mark;
}
