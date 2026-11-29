// SPDX-License-Identifier: MPL-2.0

/**
 * The page's failures, sent to the core's log as well as the console: on a phone no one reads the
 * console, and a playback that started over by itself left nothing to say why (staging, 2026-10-14).
 */

import { clientProblemOf, sendFailuresTo, type Api, type ClientProblem } from "@orpheum/sdk";

import type { Session } from "./session.ts";

/** The most notes held while signed out for the next sign-in: a sign-in form's few presses. */
const notesHeldMost = 5;

/**
 * Sends each failure the page reports, with a player's failure's facts (D590 §2), and each note
 * (noteForTheLog), to the core over api while session is signed in, with the page's path. A failure
 * met signed out is dropped; a note is held, a few, and sent once signed in, so a sign-in form's own
 * notes reach the log (a Fire TV's sign-in that submitted on a checkbox's OK, the owner, 2026-10-30).
 * A failure to send one is dropped, not reported, or one failure would send another.
 */
export function sendFailuresToCore(api: Api, session: Session, page: () => string): void {
  const held: ClientProblem[] = [];
  const send = (body: ClientProblem): void => {
    api.POST("/client-problems", { body }).catch(() => undefined);
  };
  session.subscribe(() => {
    if (session.token() !== undefined) {
      for (const note of held.splice(0)) {
        send(note);
      }
    }
  });
  sendFailuresTo((text, level, facts) => {
    if (session.token() !== undefined) {
      send(clientProblemOf({ text, level, facts }, page()));
    } else if (level === "debug" && held.length < notesHeldMost) {
      held.push(clientProblemOf({ text, level }, page()));
    }
  });
}
