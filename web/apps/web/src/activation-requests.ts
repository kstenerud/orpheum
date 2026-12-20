// SPDX-License-Identifier: MPL-2.0

/**
 * The requests activating a device by its code makes (D288, D321): entering the code, answering
 * whether the check codes match, and casting to the device instead (D469 §1), asking again while
 * its page is not yet connected to take the cast.
 */

import { useEffect, useMemo, useRef } from "react";

import type { Api } from "@orpheum/sdk/client";
import { waitMs } from "@orpheum/sdk/wait-ms";

import { activateDevice, answerActivation, castToActivation, type Activation } from "./accounts.ts";
import { startCast } from "./cast.ts";
import { ApiProblem } from "./problem.ts";
import type { Scanned } from "./router.ts";
import { useServices } from "./services.ts";

/**
 * How often the phone asks to cast to a device it signed in for one cast while the device's page is
 * not yet connected to take it (D469 §1), and how many times: three minutes in all, as long as the
 * core waits for that cast (live.GuestByCodeWaitsAfter) before removing the device.
 */
const castAsksEveryMs = 2000;
const castAsksAtMost = 90;

/**
 * Casts nothing yet to deviceId, the device chosen to cast to (D469 §1), asking again while its page
 * is not yet connected (conflict); false once castAsksAtMost asks found it never connected. Any other
 * refusal is thrown.
 */
async function castOnceItConnects(api: Api, deviceId: number): Promise<boolean> {
  for (let ask = 1; ; ask++) {
    try {
      await startCast(api, deviceId, undefined);
      return true;
    } catch (cause) {
      if (!(cause instanceof ApiProblem && cause.code === "conflict")) {
        throw cause;
      }
      if (ask >= castAsksAtMost) {
        return false;
      }
    }
    await waitMs(castAsksEveryMs);
  }
}

/** A device's code entered: the name to list it by, for whom, or a scanned device's key's hash. */
type ActivationEntry = Parameters<typeof activateDevice>[1];

/** The device cast to instead of activated, as the server signed it in for one cast. */
type CastToDevice = Awaited<ReturnType<typeof castToActivation>>;

/** The requests an activation makes, each under the click's key and failing with the refusal. */
export interface ActivationRequests {
  /** Enters a device's code, answered with what to check before signing it in. */
  readonly activate: (entry: ActivationEntry, idempotencyKey: string) => Promise<Activation>;
  /** Answers whether the check codes match; only a match signs the device in. */
  readonly answer: (
    answer: { readonly code: string; readonly isMatch: boolean },
    idempotencyKey: string,
  ) => Promise<void>;
  /** Signs the device whose code this is in for one cast (D469 §1). */
  readonly castTo: (code: string, idempotencyKey: string) => Promise<CastToDevice>;
  /** Casts to that device once its page connects; false when it never did. */
  readonly castOnceItConnects: (deviceId: number) => Promise<boolean>;
}

/** The requests an activation makes, on the app's server. */
export function useActivationRequests(): ActivationRequests {
  const { api } = useServices();
  return useMemo(
    () => ({
      activate: (entry, idempotencyKey) => activateDevice(api, entry, idempotencyKey),
      answer: (answer, idempotencyKey) => answerActivation(api, answer, idempotencyKey),
      castTo: (code, idempotencyKey) => castToActivation(api, code, idempotencyKey),
      castOnceItConnects: (deviceId) => castOnceItConnects(api, deviceId),
    }),
    [api],
  );
}

/**
 * Enters a scanned device's code once, as the page opens, with its key's hash (D321), going on, with
 * onEntered, to the question it asks (device-activation.tsx).
 */
export function useEntersTheScannedCode(
  scanned: Scanned | undefined,
  runRequest: (request: (idempotencyKey: string) => Promise<void>) => void,
  onEntered: (code: string, activation: Activation) => void,
): void {
  const requests = useActivationRequests();
  const isEnteredRef = useRef(false);
  useEffect(() => {
    if (scanned === undefined || isEnteredRef.current) {
      return;
    }
    isEnteredRef.current = true;
    runRequest(async (idempotencyKey) => {
      const activation = await requests.activate(
        { code: scanned.code, deviceName: "", keyHash: scanned.keyHash },
        idempotencyKey,
      );
      onEntered(scanned.code, activation);
    });
  }, [requests, runRequest, scanned, onEntered]);
}
