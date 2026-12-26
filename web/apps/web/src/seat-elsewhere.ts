// SPDX-License-Identifier: MPL-2.0

/**
 * A signed-in guest's seat (D867 §14): while in a session, a signed-in guest takes part from one
 * device at a time, and every other signed-in device of theirs offers to take the seat and is
 * otherwise of no use (together-seat.tsx). The device whose seat was taken is offered it back in the
 * same words. A receiver of their cast is not a device here; hosts, and anyone out of a session, use
 * any number of devices. The server refuses Watch Together's starting and joining from a device off
 * the seat (together.ErrSeatElsewhere).
 */

import { useCallback } from "react";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { wasReceiving } from "./cast-receiving-mark.ts";
import { useServices } from "./services.ts";
import { useCastReceived, useHostedElsewhere, type HostedElsewhere } from "./session-store.ts";
import { useMembership } from "./together-membership.ts";
import { moveGuestPartHere } from "./together-mine.ts";

/**
 * The signed-in guest's place this device is not their seat for: on another of their devices, or
 * moved there from this one (isTakenFrom); undefined while this browser holds it, while the person is
 * a guest nowhere, and on a device receiving a cast, which is no device of the session's.
 */
export function useSeatElsewhere(): HostedElsewhere | undefined {
  const elsewhere = useHostedElsewhere();
  const isViewing = useMembership(browserStorage, "viewer") !== undefined;
  const isReceiving = useCastReceived() !== undefined || wasReceiving(tabStorage());
  return elsewhere?.isGuest === true && !isViewing && !isReceiving ? elsewhere : undefined;
}

/**
 * Takes the seat of the place in sessionId to this device, Use it here (moveGuestPartHere), asked
 * under a press's idempotencyKey; says whether it moved.
 */
export function useTakeSeat(sessionId: number): (idempotencyKey: string) => Promise<boolean> {
  const { api } = useServices();
  return useCallback(
    async (idempotencyKey) => await moveGuestPartHere(api, sessionId, idempotencyKey),
    [api, sessionId],
  );
}
