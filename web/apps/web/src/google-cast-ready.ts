// SPDX-License-Identifier: MPL-2.0

/**
 * A Google Cast device's word on its grant (D465 §2): ready as the device the core made of it, or
 * failed, said by the receiver over the Cast session or, for ready, by the core on the page's live
 * connection, whichever comes first (D684 §2), since Chrome on a Mac joined to a receiver already
 * running withheld the receiver's (VQ482). google-cast.ts hands the grant and waits on this.
 */

import type { GuestReady } from "@orpheum/sdk/live-connection";

import { noteCastEvent } from "./cast-attempt-events.ts";
import { at, type CastChannel } from "./cast-sdk.ts";
import { CastRefusedForVersion, isVersionStop } from "./cast-version-stop.ts";

/**
 * How long a Google Cast device may take, its grant handed, to say it is ready, in milliseconds: the
 * grant's life (D465 §2), after which it could trade it no longer. A justified constant.
 */
const guestReadyWithinMs = 60_000;

/**
 * A Google Cast device that could not take the cast: it said it failed, the Cast session ended, or it
 * did not say it was ready in time. Its message never holds the grant.
 */
export class GuestCastFailure extends Error {}

/**
 * Hears the core's word that a guest receiver is ready, on the page's live connection (D684 §1):
 * calls listener with each one said from now on; returns the unsubscribing (Live's hearGuestReady).
 */
export type HearGuestReady = (listener: (ready: GuestReady) => void) => () => void;

/** The wait for a Google Cast device's word on its grant (readyHeard). */
export interface ReadyWait {
  /** The device the core made of it once it is ready, or a GuestCastFailure. */
  readonly deviceId: Promise<number>;
  /** Gives up on it. */
  readonly stop: () => void;
  /** The device it said it is ready as, if it did. */
  readonly heardDeviceId: () => number | undefined;
  /**
   * Takes the core's word from now until the wait ends, for a receiver of channel's name alone, as
   * the grant is handed: a word for an earlier attempt's receiver, said before, or another tab's, of
   * another name, starts nothing. Nothing where the page has no live connection.
   */
  readonly hearCore: () => void;
}

/**
 * What channel's device says of its grant: over the Cast session, ready, failed or refused for its
 * version, or its session's end; or the core's word that it is ready (hearGuestReady, once hearCore
 * is called); or nothing within guestReadyWithinMs.
 */
export function readyHeard(
  channel: CastChannel,
  hearGuestReady: HearGuestReady | undefined,
): ReadyWait {
  let finish: (outcome: number | Error) => void = () => undefined;
  let heard: number | undefined;
  let stopHearingCore: (() => void) | undefined;
  let isOver = false;
  const deviceId = new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      finish(new GuestCastFailure("the Google Cast device did not say it was ready in time"));
    }, guestReadyWithinMs);
    finish = (outcome) => {
      if (isOver) {
        return;
      }
      isOver = true;
      clearTimeout(timer);
      stopHearingCore?.();
      if (typeof outcome === "number") {
        heard = outcome;
        resolve(outcome);
      } else {
        reject(outcome);
      }
    };
  });
  // Given up on before anyone waits on it, its failure is no one's to hear.
  deviceId.catch(() => undefined);
  hearChannel(channel, (outcome) => {
    finish(outcome);
  });
  return {
    deviceId,
    stop: () => {
      finish(new GuestCastFailure("given up on"));
    },
    heardDeviceId: () => heard,
    hearCore: () => {
      if (isOver) {
        return; // ended before the grant left: nothing to hear
      }
      stopHearingCore ??= hearGuestReady?.((word) => {
        if (word.receiverName === channel.receiverName) {
          noteCastEvent("heard ready (core)");
          finish(word.receiverDeviceId);
        }
      });
    },
  };
}

/** Hands finish what channel's device says of its grant over its Cast session, or the session's end. */
function hearChannel(channel: CastChannel, finish: (outcome: number | Error) => void): void {
  channel.onMessage((message) => {
    const said = at(message, "type");
    const id = at(message, "deviceId");
    if (said === "ready" && typeof id === "number") {
      finish(id);
    } else if (isVersionStop(message)) {
      finish(new CastRefusedForVersion("the core refused the Google Cast device for its version"));
    } else if (said === "failed") {
      const reason = at(message, "reason");
      finish(new GuestCastFailure(`the Google Cast device failed: ${String(reason)}`));
    }
  });
  channel.onEnded(() => {
    finish(new GuestCastFailure("the Cast session ended before the device was ready"));
  });
}
