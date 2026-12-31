// SPDX-License-Identifier: MPL-2.0

/**
 * A realm sign-in's hand-off (D308 §4), both ends of it: the code the loader's origin signs in at
 * the core for, and the session the client origin takes by that code, at most once a page.
 */

import { createApi } from "@orpheum/sdk/client";
import { directFetch } from "@orpheum/sdk/direct-path";
import type { Held } from "@orpheum/sdk/discovery";
import { Refusal } from "@orpheum/sdk/failure-verdict";
import { noteStep } from "@orpheum/sdk/steps";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { thisDevice } from "./device.ts";
import type { Reached } from "./discovery-start.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import type { Session } from "./session.ts";

/** What sends a request on the path a realm sign-in reached. */
function sendOn(path: Reached): FetchRequest {
  return path.kind === "direct" ? directFetch(path.origin) : path.transport.fetch;
}

/**
 * Signs in at the core over path for a hand-off's code, which the client origin takes the session
 * by; the session itself never comes here (D308 §4).
 */
export async function handOffCode(path: Reached, signIn: SignInWith): Promise<string> {
  const api = createApi({ getToken: () => undefined, fetch: sendOn(path) });
  const device = thisDevice({ deviceId: () => undefined, deviceProof: () => undefined });
  // One key for the click, so a request the transport sends again signs in once (D244 §4).
  const { data } = await api.POST("/session/handoff", {
    body: { name: signIn.name, password: signIn.password, device },
    ...idempotent(newIdempotencyKey()),
  });
  if (data === undefined) {
    throw new Error("the server refused the sign-in's hand-off");
  }
  return data.code;
}

/**
 * Takes the session a hand-off kept, by its code, over the path just reached. Its code works once, so
 * the request carries an idempotency key (D244 §4): sent again on another path after its answer was
 * lost, the core answers the session it gave the first time. Without one, Firefox's Local Network
 * Access, which lets a LAN name's request reach the core and then drops its answer, left the code
 * spent and the page on the core's own sign-in (the owner's production NAS sign-in, 2026-10-20).
 * The key is the page's for its code (redeemOnce), so a try on a new connection asks under it too.
 */
export async function redeem(
  send: FetchRequest,
  session: Session,
  handOff: { readonly code: string; readonly key: string },
): Promise<void> {
  const { code, key } = handOff;
  const api = createApi({ getToken: () => undefined, fetch: send });
  noteStep("redeeming the link's hand-off");
  const { data, response } = await api.POST("/session/redeem", {
    body: { code },
    ...idempotent(key),
  });
  noteStep(`the core answered the hand-off: ${String(response.status)}`);
  if (data === undefined) {
    throw new HandOffRefused(
      `the server answered ${String(response.status)} for the hand-off's code`,
    );
  }
  session.signIn(data.token, {
    deviceId: data.user.device?.id,
    deviceSecret: data.deviceSecret,
    locator: data.locator,
    user: data.user,
  });
}

/** The core's refusal of a hand-off's code, as once it was spent: no path's loss, and not waited out. */
export class HandOffRefused extends Refusal {}

/**
 * Takes a hand-off's session by its code at most once a page (redeem): asked again on a new
 * connection after the path was lost, it asks under the same idempotency key, so a code whose answer
 * was lost gets the session it gave, and once the session is taken it asks no more. A new key each
 * try spent the code on the first and was refused on the next.
 */
export function redeemOnce(code: string): (send: FetchRequest, session: Session) => Promise<void> {
  const key = newIdempotencyKey();
  let isTaken = false;
  return async (send, session) => {
    if (!isTaken) {
      await redeem(send, session, { code, key });
      isTaken = true;
    }
  };
}

/**
 * The name and password a realm sign-in's person typed, for the core's own sign-in after it, and
 * what the realm sign-in found the core by at the discovery, which a hand-off passes on (D308 §4).
 */
export interface SignInWith {
  readonly name: string;
  readonly password: string;
  readonly held: Held;
}
