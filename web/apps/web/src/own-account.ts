// SPDX-License-Identifier: MPL-2.0

/**
 * What one's own account page reads and changes of the account itself: the link one registered by
 * (GET /me/own-link, D292 §4), one's password (D218 §6) and, for an admin, whether they administer
 * from away (D302).
 */

import { useMemo } from "react";

import { changePassword, getOwnLink, setAdminAway, type OwnLink } from "./accounts.ts";
import { useServices } from "./services.tsx";
import { useResource, type Resource } from "./use-resource.ts";

/** The link the signed-in person registered by, undefined when the server kept none. */
export function useOwnLink(): Resource<OwnLink | undefined> {
  const { api } = useServices();
  const [own] = useResource("own-link", () => getOwnLink(api));
  return own;
}

/** The changes one makes to one's own account; each fails with why the server refused it. */
export interface OwnAccountChanges {
  /** Sets whether this admin administers from away from home too, set from home (D302). */
  readonly setAdminAway: (adminAway: "never" | "always") => Promise<void>;
  /** Changes one's own password; nobody is signed out (D218 §6). */
  readonly changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

/** The changes one makes to one's own account, on the app's server. */
export function useOwnAccountChanges(): OwnAccountChanges {
  const { api } = useServices();
  return useMemo(
    () => ({
      setAdminAway: (adminAway) => setAdminAway(api, adminAway),
      changePassword: (currentPassword, newPassword) =>
        changePassword(api, currentPassword, newPassword),
    }),
    [api],
  );
}
