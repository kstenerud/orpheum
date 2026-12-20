// SPDX-License-Identifier: MPL-2.0

/**
 * What the admin changes of one person on their page: their name, the note of who they are for,
 * their role, their registration links (D466), their own link (D292 §4), their devices, and
 * removing them (S40).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useMemo } from "react";

import {
  cancelRegistrationLinks,
  issueRegistrationInvitation,
  removeUser,
  removeUserDevice,
  renameUser,
  type Rename,
  revokeOwnLink,
  setAdminNote,
} from "./accounts.ts";
import { setUserRole } from "./roles.ts";
import { useServices } from "./services.ts";

/** The admin's changes to one person; each fails with why the server refused it. */
export interface PersonChanges {
  /**
   * Renames the person, with the admin's own password when they rename themselves: whether the
   * person's away-from-home key was dropped (D738 §2).
   */
  readonly rename: (rename: Rename) => Promise<boolean>;
  /** Changes the note of who the person is for; empty removes it. */
  readonly setNote: (note: string) => Promise<void>;
  readonly giveRole: (role: string) => Promise<void>;
  /** A new registration link, under the click's key: a reset link replaces the outstanding one. */
  readonly issueLink: (
    idempotencyKey: string,
  ) => Promise<components["schemas"]["IssuedSecretBody"]>;
  /** Cancels every outstanding registration link of the person's. */
  readonly cancelLinks: () => Promise<void>;
  readonly removeDevice: (deviceId: number) => Promise<void>;
  /** Ends the person's own link; they stay signed in. */
  readonly revokeOwnLink: () => Promise<void>;
  /** Removes the person: signed out everywhere, their own watching deleted. */
  readonly remove: () => Promise<void>;
}

/** The admin's changes to the person userId, on the app's server. */
export function usePersonChanges(userId: number): PersonChanges {
  const { api } = useServices();
  return useMemo(
    () => ({
      rename: (rename) => renameUser(api, userId, rename),
      setNote: (note) => setAdminNote(api, userId, note),
      giveRole: (role) => setUserRole(api, userId, role),
      issueLink: (idempotencyKey) => issueRegistrationInvitation(api, userId, idempotencyKey),
      cancelLinks: () => cancelRegistrationLinks(api, userId),
      removeDevice: (deviceId) => removeUserDevice(api, userId, deviceId),
      revokeOwnLink: () => revokeOwnLink(api, userId),
      remove: () => removeUser(api, userId),
    }),
    [api, userId],
  );
}
