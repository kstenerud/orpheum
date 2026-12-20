// SPDX-License-Identifier: MPL-2.0

/**
 * The page's failures, sent to the core's log as well as the console: on a phone no one reads the
 * console, and a playback that started over by itself left nothing to say why (staging, 2026-10-14).
 */

import type { Api } from "@orpheum/sdk/client";
import {
  clientProblemOf,
  sendFailuresTo,
  strangerProblemOf,
  type ClientBuild,
  type ClientProblem,
} from "@orpheum/sdk/problem";
import { reportUncaught, type UncaughtTarget } from "@orpheum/sdk/uncaught";

import { builtScriptOf } from "./app-update.ts";
import { browserStorage } from "./browser-storage.ts";
import { buildOfPage } from "./page-build.ts";
import type { Session } from "./session.ts";
import { membershipHeaders, readMembership } from "./together-storage.ts";

/** The most notes held while signed out for the next sign-in: a sign-in form's few presses. */
const notesHeldMost = 5;

/**
 * Sends each failure the page reports, with a player's failure's facts (D590 §2), and each note
 * (noteForTheLog), to the core over api while the holder's session is signed in, with the page's
 * path and the failure's trace. A failure met signed out goes as a stranger's, in its reduced form,
 * with the page's build where it is a release's (D590 §3): the sign-in page's and setup's failures
 * reached no log; a Watch Together guest by link alone sends theirs by the membership the browser
 * keeps (the holder's membership), as a guest reports by the grant it holds (D590 §3), and as a
 * stranger only holding none. A note is held, a few, and sent once signed in, so a sign-in form's
 * own notes reach the log (a Fire TV's sign-in that submitted on a checkbox's OK, the owner,
 * 2026-10-30). A failure to send one is
 * dropped, not reported, or one failure would send another.
 */
export function sendFailuresToCore(
  api: Api,
  holder: { readonly session: Session; readonly membership?: () => string | undefined },
  page: () => string,
): void {
  const { session, membership = viewersCredential } = holder;
  const held: ClientProblem[] = [];
  const send = (body: ClientProblem, credential?: string): void => {
    const headers = credential === undefined ? {} : membershipHeaders(credential);
    api.POST("/client-problems", { body, headers }).catch(() => undefined);
  };
  session.subscribe(() => {
    if (session.token() !== undefined) {
      for (const note of held.splice(0)) {
        send(note);
      }
    }
  });
  sendFailuresTo((text, level, facts) => {
    const credential = membership();
    if (session.token() !== undefined) {
      send(clientProblemOf({ text, level, facts }, page(), clientBuild()));
    } else if (credential !== undefined && level === "failure") {
      send(clientProblemOf({ text, level, facts }, page(), clientBuild()), credential);
    } else if (level === "failure") {
      const body = strangerProblemOf({ text, level, facts }, page(), pageBuild());
      api.POST("/client-problems/stranger", { body }).catch(() => undefined);
    } else if (held.length < notesHeldMost) {
      held.push(clientProblemOf({ text, level }, page()));
    }
  });
}

/** The membership credential of the Watch Together guest this browser is, or undefined for none. */
function viewersCredential(): string | undefined {
  return readMembership(browserStorage(), "viewer")?.credential;
}

/** The path of Connect's API a stranger's report goes to: the core's own, under Connect's (D591 §1). */
const strangerProblemsPath = "/client-problems/stranger";

/**
 * Sends each failure a page of Connect's meets (the loader, which has no core session) to Connect's
 * API at clientApi as a stranger's, in its reduced form (D590 §3, D591 §1): the same report at the
 * same path the core takes it at, with send. A note goes nowhere: no session will come to send it to.
 * A failure to send one is dropped, not reported, or one failure would send another.
 */
export function sendFailuresToConnect(
  clientApi: string,
  page: { path: () => string; uncaughtFrom: UncaughtTarget },
  send: (request: Request) => Promise<Response>,
): void {
  // What the loader's page does not catch is reported too, as a client's is (D590 §2): without it
  // only a failure the loader itself told of reached Connect (staging's walk, 2026-11-29).
  reportUncaught(page.uncaughtFrom);
  sendFailuresTo((text, level, facts) => {
    if (level !== "failure") {
      return;
    }
    const body = strangerProblemOf({ text, level, facts }, page.path(), pageBuild());
    const request = new Request(`${clientApi}${strangerProblemsPath}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    send(request).catch(() => undefined);
  });
}

/** The client the page runs, its build and script, or nothing where there is no document. */
function clientBuild(): ClientBuild {
  return typeof document === "undefined"
    ? {}
    : { pageBuild: buildOfPage(document), clientScript: builtScriptOf(document) };
}

/** The page's build, its meta's, or nothing where there is no document. */
function pageBuild(): string {
  return typeof document === "undefined" ? "" : (buildOfPage(document) ?? "");
}
