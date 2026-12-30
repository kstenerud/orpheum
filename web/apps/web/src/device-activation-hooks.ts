// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of device-activation.tsx, kept apart from its view so that another view layer can take them (D895). */

import type { Activation } from "./accounts.ts";
import { useActivationRequests } from "./activation-requests.ts";

/**
 * Where an activation stands on this device: being entered, being checked, done, or, cast to instead
 * (D469 §1), waiting for the device's page to take the cast, or given up on.
 */
export type Step =
  | { readonly kind: "entering" }
  | { readonly kind: "checking"; readonly code: string; readonly activation: Activation }
  | { readonly kind: "done"; readonly isActivated: boolean; readonly deviceName: string }
  | { readonly kind: "casting"; readonly deviceName: string }
  | { readonly kind: "notCast"; readonly deviceName: string };

/**
 * Casts to the device whose code was entered (D469 §1): signed in for one cast, it is cast to once its
 * page connects; onCastStarted is told once it took the cast, and the step says when it did not.
 */
export function useCastTo(
  setStep: (step: Step) => void,
  onCastStarted: (() => void) | undefined,
): (code: string) => (idempotencyKey: string) => Promise<void> {
  const requests = useActivationRequests();
  return (code) => async (idempotencyKey) => {
    const made = await requests.castTo(code, idempotencyKey);
    setStep({ kind: "casting", deviceName: made.deviceName });
    try {
      if (!(await requests.castOnceItConnects(made.deviceId))) {
        setStep({ kind: "notCast", deviceName: made.deviceName });
        return;
      }
    } catch (cause) {
      setStep({ kind: "notCast", deviceName: made.deviceName });
      throw cause;
    }
    onCastStarted?.();
  };
}
