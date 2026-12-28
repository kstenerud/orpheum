// SPDX-License-Identifier: MPL-2.0

/**
 * A signed-in guest's seat (D867 §14): while in a session, a signed-in guest takes part from one
 * device at a time, and every other signed-in device of theirs offers to take the seat and is
 * otherwise of no use (together-seat.tsx). The device whose seat was taken is offered it back in the
 * same words. A receiver of their cast is not a device here; hosts, and anyone out of a session, use
 * any number of devices. The server refuses Watch Together's starting and joining from a device off
 * the seat (together.ErrSeatElsewhere).
 */

import { useCallback, useEffect } from "react";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { wasReceiving } from "./cast-receiving-mark.ts";
import { dismissNotice, type Notice } from "./notice.ts";
import { useServices } from "./services.ts";
import { useCastReceived, useHostedElsewhere, type HostedElsewhere } from "./session-store.ts";
import { useMembership } from "./together-membership.ts";
import { moveGuestPartHere, moveOf } from "./together-mine.ts";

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
 * Takes the seat of the place seat is to this device, Use it here (moveGuestPartHere), its cast taken
 * over where the server says this device may (moveOf), asked under a press's idempotencyKey; says
 * whether it moved.
 */
export function useTakeSeat(seat: HostedElsewhere): (idempotencyKey: string) => Promise<boolean> {
  const { api } = useServices();
  const { sessionId } = seat;
  const move = moveOf(seat);
  return useCallback(
    async (idempotencyKey) => await moveGuestPartHere(api, { sessionId, move }, idempotencyKey),
    [api, sessionId, move],
  );
}

/**
 * Whether notice tells of a place moved away from here that the seat's screen says in its place
 * (together-seat.tsx), Take back and all; the notice withdrawn where it is, so it pops up no more.
 */
export function useIsSaidBySeat(notice: Notice | undefined): boolean {
  const isSaidBySeat = useSeatElsewhere()?.isTakenFrom === true && notice?.moved !== undefined;
  useEffect(() => {
    if (isSaidBySeat) {
      dismissNotice(notice);
    }
  }, [isSaidBySeat, notice]);
  return isSaidBySeat;
}
