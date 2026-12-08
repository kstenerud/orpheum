// SPDX-License-Identifier: MPL-2.0

/**
 * The check that the device's session still works once the live connection is refused, or told the
 * device's sign-in ended as another device removed it: GET /me asked again (signed-in-me.ts's
 * askWhoIsSignedIn), whose 401 signed-out-watch.ts hears and takes the page to sign in at once. A
 * removed Fire TV kept showing its films until its person pressed something (the owner, 2026-10-27).
 */

import { useEffect } from "react";

import { useServices } from "./services.tsx";
import { askWhoIsSignedIn } from "./signed-in-me.ts";

/** Asks the server whether the session still works each time isRefused turns true. */
export function useChecksTheSessionWhenRefused(isRefused: boolean): void {
  const { api } = useServices();
  useEffect(() => {
    if (isRefused) {
      askWhoIsSignedIn(api).catch(() => undefined); // a failure is the next check's, or the next press's
    }
  }, [isRefused, api]);
}
