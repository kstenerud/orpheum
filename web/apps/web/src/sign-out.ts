// SPDX-License-Identifier: MPL-2.0

/**
 * Signing this device out (DELETE /session): at once here, whatever the server says, for the
 * shell's Sign out (app.tsx) and the client's boundary (client-main.tsx).
 */

import type { Api } from "@orpheum/sdk/client";
import { useCallback } from "react";

import { ApiProblem, throwIfRefused } from "./problem.ts";
import type { Session } from "./session.ts";
import { useServices } from "./services.ts";

/**
 * Signs this device out: at once here, whatever the server says. When the server could not be
 * told (it refused, or could not be reached), the sign-in page says so, since the session may
 * still work there until it expires; one the server had already ended needs no word.
 */
export function signOutHere(api: Api, session: Session): void {
  api
    .DELETE("/session")
    .then(throwIfRefused)
    .then(
      () => {
        session.signOut();
      },
      (cause: unknown) => {
        if (cause instanceof ApiProblem && cause.code === "authRequired") {
          session.signOut();
          return;
        }
        session.signOutBecause("signOutUnheard");
      },
    );
}

/** Signs this device out, as signOutHere, through the services' api and session. */
export function useSignOut(): () => void {
  const { api, session } = useServices();
  return useCallback(() => {
    signOutHere(api, session);
  }, [api, session]);
}
