// SPDX-License-Identifier: MPL-2.0

/**
 * An admin's answer about a library's folder (D208, D231 §7), sent to the server: its withheld
 * removals are real (POST /libraries/{id}/roots/removals), a disk missing inside it is gone for good
 * (…/mount-gone), or the folder itself is, and is retired (…/retire).
 */

import type { Api } from "@orpheum/sdk/client";

import { idempotent } from "./idempotent.ts";
import { throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";

/** Where an answer goes and what it sends: the folder's node, and the path the answer names. */
export interface RootAnswerRequest {
  readonly endpoint:
    | "/libraries/{id}/roots/removals"
    | "/libraries/{id}/roots/mount-gone"
    | "/libraries/{id}/roots/retire";
  readonly body: { readonly nodeName: string; readonly path: string };
}

/** An answer about one of a library's folders. */
interface RootAnswerSent {
  readonly libraryId: number;
  readonly request: RootAnswerRequest;
}

/** Sends an answer with the click's idempotency key; fails with why it was refused. */
export type SendRootAnswer = (answer: RootAnswerSent, idempotencyKey: string) => Promise<void>;

/** Sends answer through api with the click's idempotency key; fails with why it was refused. */
export async function sendRootAnswer(
  api: Api,
  { libraryId, request }: RootAnswerSent,
  idempotencyKey: string,
): Promise<void> {
  throwIfRefused(
    await api.POST(request.endpoint, {
      params: { path: { id: libraryId } },
      body: request.body,
      ...idempotent(idempotencyKey),
    }),
  );
}

/** Sending an admin's answer about a library's folder. */
export function useRootAnswerSending(): SendRootAnswer {
  const { api } = useServices();
  return (answer, idempotencyKey) => sendRootAnswer(api, answer, idempotencyKey);
}
