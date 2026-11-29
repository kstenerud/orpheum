// SPDX-License-Identifier: MPL-2.0

/**
 * How the web side asks the core the one question that never changes, "are we compatible?" (D586
 * §3, §6), before it runs anything that could fail obscurely across releases: the discovery's
 * loader before it runs the core's client, and the client on the core's own origin before its first
 * API call. Only an answer naming a side too old stops either; a core too old to answer at all
 * (every core before the question was built), an answer that does not come in time, or one that
 * cannot tell, lets it go on as before.
 */

import {
  apiPrefix,
  askCompat,
  type CompatAnswered,
  type CompatResult,
  type CompatRole,
  type CompatSpeaks,
  type FetchRequest,
} from "@orpheum/sdk";

import { loaderMajor } from "./loader-interface.ts";
import { buildOfPage } from "./page-build.ts";

/** The API's major this source speaks: the one its prefix names. */
export const apiMajor: number = Number(apiPrefix.slice("/api/v".length));

/**
 * What the discovery's loader speaks of the core: the loader interface it hands the core's client,
 * and the API it reads the client's manifest by.
 */
export const loaderSpeaks: CompatSpeaks = {
  loader: [loaderMajor, loaderMajor],
  api: [apiMajor, apiMajor],
};

/**
 * What the client on the core's own origin speaks of it: the API, without which nothing it draws
 * works. Watch Together's protocol is not named: a core of another refuses its socket, which says
 * so, and stopping the whole page for it would hide everything else.
 */
export const ownOriginSpeaks: CompatSpeaks = { api: [apiMajor, apiMajor] };

/**
 * How long a start waits for the answer before it goes on without one, as a core too old to answer
 * is gone on from: on the core's own origin it comes in one round trip, and a page started by its
 * service worker on a network that answers nothing is kept from its first frame no longer than
 * this. A justified constant.
 */
export const compatWaitMs = 2000;

/** The timers a wait is kept by: the page's own but in a test. */
export interface CompatTimers {
  readonly setTimeout: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout: (timer: ReturnType<typeof setTimeout>) => void;
}

const pageTimers: CompatTimers = {
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => {
    clearTimeout(timer);
  },
};

/**
 * Asks the core over send, the loader's path, or, undefined, the page's own fetch, as role, the
 * page's build as its release; gives up after compatWaitMs, which comes back as could not ask.
 * Never throws.
 */
export async function askCoreCompat(
  send: FetchRequest | undefined,
  asker: {
    readonly role: CompatRole;
    readonly speaks: CompatSpeaks;
    /** The page whose build names the asker's release. */
    readonly page: Document;
  },
  timers: CompatTimers = pageTimers,
): Promise<CompatResult> {
  const giveUp = new AbortController();
  const timer = timers.setTimeout(() => {
    giveUp.abort(new Error(`no answer within ${String(compatWaitMs)} ms`));
  }, compatWaitMs);
  try {
    return await askCompat(
      "",
      { role: asker.role, release: buildOfPage(asker.page) ?? "unnamed", speaks: asker.speaks },
      send === undefined
        ? { signal: giveUp.signal }
        : {
            fetch: async (input, init) => await send(new Request(input, init)),
            signal: giveUp.signal,
          },
    );
  } finally {
    timers.clearTimeout(timer);
  }
}

/** The answer, when it names a side too old: then nothing is run. Undefined otherwise. */
export function refusingAnswer(result: CompatResult): CompatAnswered | undefined {
  return result.kind === "answered" &&
    (result.verdict === "askerTooOld" || result.verdict === "answererTooOld")
    ? result
    : undefined;
}

/** What happened, for a person to copy: who asked, and what the core answered. */
export function refusalHappened(asker: CompatRole, answer: CompatAnswered): string {
  const release = answer.release === "" ? "of an unnamed release" : answer.release;
  return `The ${asker} asked the server whether they work together; the server, ${release}, answered ${answer.verdict}: ${answer.words}`;
}

/**
 * Starts the page once asked has come back, or refuses it when the answer names a side too old: the
 * client on the core's own origin, which asks before its first API call. A failure in either is
 * failed's, since it comes after the page's own start has returned.
 */
export async function startedUnlessRefused(
  asked: Promise<CompatResult>,
  then: {
    readonly start: () => void;
    readonly refused: (answer: CompatAnswered) => void;
    readonly failed: (problem: unknown) => void;
  },
): Promise<void> {
  const refusing = refusingAnswer(await asked);
  try {
    if (refusing === undefined) {
      then.start();
    } else {
      then.refused(refusing);
    }
  } catch (problem: unknown) {
    then.failed(problem);
  }
}
