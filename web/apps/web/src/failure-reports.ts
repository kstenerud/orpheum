// SPDX-License-Identifier: MPL-2.0

/**
 * The page's failures, sent to the core's log as well as the console: on a phone no one reads the
 * console, and a playback that started over by itself left nothing to say why (staging, 2026-10-14).
 */

import type { Api } from "@orpheum/sdk/client";
import {
  archiveSendOver,
  keepLogEntry,
  uploadLogEveryHalfMinute,
  type ArchiveSend,
} from "@orpheum/sdk/log-archive";
import {
  clientProblemOf,
  sendFailuresTo,
  strangerProblemOf,
  type ClientBuild,
} from "@orpheum/sdk/problem";
import { reportUncaught, type UncaughtTarget } from "@orpheum/sdk/uncaught";

import { builtScriptOf } from "./app-update.ts";
import { browserStorage } from "./browser-storage.ts";
import { newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { buildOfPage } from "./page-build.ts";
import type { Session } from "./session.ts";
import { membershipHeaders, readMembership } from "./together-storage.ts";

/**
 * Keeps each failure the page reports, with a player's failure's facts (D590 §2) and its trace, and
 * each note (noteForTheLog), with the page's path and its client, in the browser's storage, and
 * uploads them to the core over api every 30 s in one log archive (D901 §1, §3), until the returned
 * stop: by the holder's session while it is signed in, or by the membership the browser keeps (the
 * holder's membership) as a Watch Together guest by link alone, as a guest reports by the grant it
 * holds (D590 §3). Signed out with neither, the entries wait for a session (D901 §4), so a sign-in
 * form's own failures and notes reach the log once its person signs in.
 */
export function sendFailuresToCore(
  api: Api,
  holder: { readonly session: Session; readonly membership?: () => string | undefined },
  page: () => string,
): () => void {
  const { session, membership = viewersCredential } = holder;
  const storage = browserStorage();
  sendFailuresTo((text, level, facts) => {
    keepLogEntry(
      storage,
      clientProblemOf({ text, level, facts }, page(), clientBuild()),
      Date.now(),
    );
  });
  const asSession = archiveSendOver(api);
  const send = (): ArchiveSend | undefined => {
    if (session.token() !== undefined) {
      return asSession;
    }
    const credential = membership();
    return credential === undefined
      ? undefined
      : archiveSendOver(api, membershipHeaders(credential));
  };
  return uploadLogEveryHalfMinute({ storage, send, newKey: newIdempotencyKey });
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
