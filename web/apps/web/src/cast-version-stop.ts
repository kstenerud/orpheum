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

import { noteForTheLog } from "@orpheum/sdk/problem";

import { unreachedDeviceOf, type CastChannel } from "./cast-sdk.ts";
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

/**
 * What a page says of casts stopped for a version: each time, the words for that time; and whether
 * a cast's stop is yet to be told (isNew), marking it told, as two roads tell of one stop.
 */
export interface CastVersionStops {
  readonly words: () => string;
  readonly isNew: (castId: number) => boolean;
}

/** A count of casts stopped for a version, from none. */
export function createCastVersionStops(): CastVersionStops {
  let stops = 0;
  const told = new Set<number>();
  return {
    words: () => {
      stops += 1;
      return stops === 1 ? i18n.t("update.castStopped") : i18n.t("update.versionsDiffer");
    },
    isNew: (castId) => {
      const isNew = !told.has(castId);
      told.add(castId);
      return isNew;
    },
  };
}

/** The page's own count. */
const pageVersionStops = createCastVersionStops();

/** The words for a cast stopped for a version on this page now (D675 §9–10). */
function castVersionStopWords(stops: CastVersionStops = pageVersionStops): string {
  return stops.words();
}

/**
 * What a cast's start says of why it failed: the version stop's words; a Chromecast picked whose
 * session could not start, that it could not be reached, by name where the SDK gave one (D875 §14);
 * or otherwise's.
 */
export function castFailedWords(cause: unknown, otherwise: (cause: unknown) => string): string {
  if (cause instanceof CastRefusedForVersion) {
    return castVersionStopWords();
  }
  const unreached = unreachedDeviceOf(cause);
  if (unreached === undefined) {
    return otherwise(cause);
  }
  return unreached === ""
    ? i18n.t("castStart.unreachedChromecast")
    : i18n.t("castStart.unreached", { name: unreached });
}

/** How a page tells of a cast stopped for a version: its count, and its way of saying the words. */
interface VersionStopTelling {
  readonly stops?: CastVersionStops;
  readonly tell?: (words: string) => void;
}

/**
 * Tells the person, as the receiver of channel's cast says after it was ready that the core refused
 * it for its version, that casting stopped (D675 §9); the receiver goes idle and ends the session.
 * A cast castId whose stop the core told first (tellsOfCoreVersionStop) is not told again. The
 * channel is the second road: the receiver answers on it only once its end reached the core or a
 * bounded wait passed, and the sender may have left the Cast session by then (the device walk of
 * 2026-12-11); a page that is not the cast's Play page hears the stop on it alone.
 */
export function tellsOfVersionStop(
  channel: CastChannel,
  told: VersionStopTelling & { readonly castId?: number } = {},
): void {
  const { stops = pageVersionStops, tell = showNotice, castId } = told;
  channel.onMessage((message) => {
    if (isVersionStop(message) && (castId === undefined || stops.isNew(castId))) {
      // Said for a report, as a device walk cannot tell a message never heard from words not seen
      // (VQ483).
      noteForTheLog("the Cast receiver said the core refused it for its version: casting stopped");
      tell(castVersionStopWords(stops));
    }
  });
}

/**
 * Tells the person, as the core says the cast castId ended for its receiver refused for its version
 * (the end's receiverRefusedForVersion), that casting stopped (D675 §9): the first road, the one the
 * sender's Play page hears however its Cast session ends. Its stop told already on the Cast channel,
 * it is not told again.
 */
export function tellsOfCoreVersionStop(castId: number, told: VersionStopTelling = {}): void {
  const { stops = pageVersionStops, tell = showNotice } = told;
  if (stops.isNew(castId)) {
    // Said for a report, as the Cast channel's line is (VQ483).
    noteForTheLog("the core said the cast's receiver was refused for its version: casting stopped");
    tell(castVersionStopWords(stops));
  }
}
