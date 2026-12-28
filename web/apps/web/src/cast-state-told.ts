// SPDX-License-Identifier: MPL-2.0

/**
 * How a cast's receiver stands, told its cast's session for its remote to show (D555 §4): waiting
 * for its OK (cast-start.tsx), and running once taken and put on (cast-receiver.tsx), or taken with
 * nothing on (cast-ready.tsx). The page's one connection says its last again at each connection.
 */

import type { CastState } from "@orpheum/sdk/cast-state";
import type { TellsCastState } from "@orpheum/sdk/together-connection-abilities";
import { useEffect } from "react";

/** Tells the cast's session how its receiver stands, which its remote shows (D555 §4). */
export function useCastStateTold(connection: TellsCastState | undefined, state: CastState): void {
  useEffect(() => {
    connection?.setCastState(state);
  }, [connection, state]);
}
