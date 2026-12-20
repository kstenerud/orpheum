// SPDX-License-Identifier: MPL-2.0

/**
 * The admin's changes to the household from the Users page (D399, D246 §2): inviting someone,
 * setting an account up in full, and withdrawing an invitation still waiting.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useMemo } from "react";

import {
  createAccount,
  invite,
  withdrawInvitation,
  type Account,
  type Invitation,
  type NewAccount,
} from "./accounts.ts";
import { useServices } from "./services.ts";

/** The admin's changes to the household; each fails with why the server refused it. */
export interface PeopleChanges {
  /** Invites someone under a role, with a note of who it is for, answering the link to pass on. */
  readonly invite: (
    invitation: { readonly role: string; readonly adminNote: string },
    idempotencyKey: string,
  ) => Promise<{ invitation: Invitation; link: components["schemas"]["IssuedSecretBody"] }>;
  /** Sets a person's account up in full. */
  readonly createAccount: (account: NewAccount, idempotencyKey: string) => Promise<Account>;
  /** Withdraws an invitation still waiting: none of its links admits anyone. */
  readonly withdrawInvitation: (invitationId: number) => Promise<void>;
}

/** The admin's changes to the household, on the app's server. */
export function usePeopleChanges(): PeopleChanges {
  const { api } = useServices();
  return useMemo(
    () => ({
      invite: (invitation, idempotencyKey) => invite(api, invitation, idempotencyKey),
      createAccount: (account, idempotencyKey) => createAccount(api, account, idempotencyKey),
      withdrawInvitation: (invitationId) => withdrawInvitation(api, invitationId),
    }),
    [api],
  );
}
