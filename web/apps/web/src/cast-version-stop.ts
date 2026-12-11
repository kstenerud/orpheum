// SPDX-License-Identifier: MPL-2.0

/**
 * A Google Cast receiver the core refuses for its version ends the cast and tells its sender why
 * (D675 §9): it answers `{ type: "failed", reason, code: "versionMismatch" }`, the message it answers
 * any failure with, before it is ready or after. The sender says "Casting stopped. Cast again." the
 * first time on the page, as casting again loads the receiver as it is now; refused again, it says
 * §10's words, the versions differing. A failed answer with no code, or a code this page does not
 * know, is a plain failure as before, and after the receiver was ready it is no message at all: the
 * cast ends as a plain end, so an older receiver and a newer sender, or the other way round, keep
 * working.
 */

import { noteForTheLog } from "@orpheum/sdk";

import type { CastChannel } from "./cast-sdk.ts";
import { i18n } from "./i18n.ts";
import { showNotice } from "./notice.ts";

/** A receiver's failed answer's code for a refusal for its version. */
const versionStopCode = "versionMismatch";

/** A Google Cast device that could not take the cast, the core refusing its receiver's version. */
export class CastRefusedForVersion extends Error {}

/** Whether a receiver's message says the core refused it for its version. */
export function isVersionStop(message: unknown): boolean {
  return (
    typeof message === "object" &&
    message !== null &&
    Reflect.get(message, "type") === "failed" &&
    Reflect.get(message, "code") === versionStopCode
  );
}

/** What a page says of casts stopped for a version: each time, the words for that time. */
export interface CastVersionStops {
  readonly words: () => string;
}

/** A count of casts stopped for a version, from none. */
export function createCastVersionStops(): CastVersionStops {
  let stops = 0;
  return {
    words: () => {
      stops += 1;
      return stops === 1 ? i18n.t("update.castStopped") : i18n.t("update.versionsDiffer");
    },
  };
}

/** The page's own count. */
const pageVersionStops = createCastVersionStops();

/** The words for a cast stopped for a version on this page now (D675 §9–10). */
function castVersionStopWords(stops: CastVersionStops = pageVersionStops): string {
  return stops.words();
}

/** What a cast's start says of why it failed: the version stop's words, or otherwise's. */
export function castFailedWords(cause: unknown, otherwise: (cause: unknown) => string): string {
  return cause instanceof CastRefusedForVersion ? castVersionStopWords() : otherwise(cause);
}

/**
 * Tells the person, as the receiver of channel's cast says after it was ready that the core refused
 * it for its version, that casting stopped (D675 §9); the receiver goes idle and ends the session.
 */
export function tellsOfVersionStop(
  channel: CastChannel,
  told: { readonly stops?: CastVersionStops; readonly tell?: (words: string) => void } = {},
): void {
  const { stops = pageVersionStops, tell = showNotice } = told;
  channel.onMessage((message) => {
    if (isVersionStop(message)) {
      // Said for a report, as a device walk cannot tell a message never heard from words not seen
      // (VQ483).
      noteForTheLog("the Cast receiver said the core refused it for its version: casting stopped");
      tell(castVersionStopWords(stops));
    }
  });
}
