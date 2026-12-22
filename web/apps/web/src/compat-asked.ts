// SPDX-License-Identifier: MPL-2.0

/**
 * How the web side asks the core the one question that never changes, "are we compatible?" (D586
 * §3, §6), before it runs anything that could fail obscurely across releases: the discovery's
 * loader before it runs the core's client, and the client on the core's own origin before its first
 * API call. Only an answer naming a side too old stops either; a core too old to answer at all
 * (every core before the question was built), an answer that does not come in time, or one that
 * cannot tell, lets it go on as before.
 */

import { apiPrefix } from "@orpheum/sdk/client";
import {
  askCompat,
  compatBoundaries,
  type CompatAnswered,
  type CompatQuestion,
  type CompatResult,
  type CompatRole,
  type CompatSpeaks,
} from "@orpheum/sdk/compat";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import { coreProtocolVersion } from "@orpheum/sdk/together";

import type { StartRefusal } from "./client-not-started.ts";
import { i18n } from "./i18n.ts";
import { loaderMajor } from "./loader-interface.ts";
import { buildOfPage } from "./page-build.ts";

/** The loader's name (D675 §6): its own client, though built from the web client's code. */
export const loaderName = "orpheum-loader";

/** The API's major this source speaks: the one its prefix names. */
export const apiMajor: number = Number(apiPrefix.slice("/api/v".length));

/**
 * What the discovery's loader speaks of the core: the loader interface it hands the core's client,
 * and the API it reads the client's manifest by.
 */
export const loaderSpeaks: CompatSpeaks = {
  [compatBoundaries.loader]: [loaderMajor, loaderMajor],
  [compatBoundaries.api]: [apiMajor, apiMajor],
};

/**
 * What the client on the core's own origin speaks of it: the API's prefix, without which nothing it
 * draws works, and the protocol's one version (D675 §1, §4), the core's own client speaking the
 * core's own.
 */
export const ownOriginSpeaks: CompatSpeaks = {
  [compatBoundaries.api]: [apiMajor, apiMajor],
  [compatBoundaries.protocol]: [coreProtocolVersion, coreProtocolVersion],
};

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

/** Who asks, as askCoreCompat and the loader's start (core-start.ts) are told it. */
export interface CompatAsker {
  readonly role: CompatRole;
  /** The asker's name (D675 §6): pageClientName, or loaderName for the loader, its own client. */
  readonly name: string;
  readonly speaks: CompatSpeaks;
  /** The page whose build names the asker's release. */
  readonly page: Document;
}

/** The question asker asks: its role, its name, the page's build as its release, what it speaks. */
export function questionOf(asker: CompatAsker): CompatQuestion {
  return {
    role: asker.role,
    name: asker.name,
    release: buildOfPage(asker.page) ?? "unnamed",
    speaks: asker.speaks,
  };
}

/**
 * Asks the core over send, the loader's path, or, undefined, the page's own fetch, as role, the
 * name and the page's build as its release; gives up after compatWaitMs, which comes back as could not ask.
 * Never throws.
 */
export async function askCoreCompat(
  send: FetchRequest | undefined,
  asker: CompatAsker,
  timers: CompatTimers = pageTimers,
): Promise<CompatResult> {
  const giveUp = new AbortController();
  const timer = timers.setTimeout(() => {
    giveUp.abort(new Error(`no answer within ${String(compatWaitMs)} ms`));
  }, compatWaitMs);
  try {
    return await askCompat(
      "",
      questionOf(asker),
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
  return `The ${asker} asked the server whether they work together; the server, ${release}, answered ${answer.verdict}: ${answer.verdictMessage}`;
}

/**
 * What to tell the person of a core's answer naming a side too old, asked as asker: in the page's
 * own words, through its catalogue in its own language, where it knows the verdict and the asker;
 * the answerer's verdictMessage where it does not, an answerer other than a core, a verdict this
 * page does not judge or a core naming no release (D785 §4).
 */
export function refusalWords(asker: CompatRole, answer: CompatAnswered): string {
  const isCore = answer.role === "core";
  if (isCore && answer.verdict === "askerTooOld" && asker === "web-client") {
    return i18n.t("update.pageTooOld");
  }
  if (isCore && answer.verdict === "askerTooOld" && asker === "loader") {
    return i18n.t("update.loaderTooOld");
  }
  if (isCore && answer.verdict === "answererTooOld" && answer.release !== "") {
    return i18n.t("update.serverTooOld", { release: answer.release });
  }
  return answer.verdictMessage;
}

/** A core's refusal as the could-not-start page says it: refusalWords, and its way to recover. */
export function refusalOf(asker: CompatRole, answer: CompatAnswered): StartRefusal {
  return { words: refusalWords(asker, answer), recover: answer.recoveryUrl };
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
