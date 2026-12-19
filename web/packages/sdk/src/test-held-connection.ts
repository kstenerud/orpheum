// SPDX-License-Identifier: MPL-2.0

// The page's connection a voice holds, for the tests of together-voice.ts: as the page's store holds
// it when the voice is its one holder, opened as it is held and closed as it is released.
import { createTogetherConnection } from "./together-connection.ts";
import type { TogetherConnectionOptions } from "./together-connection-snapshot.ts";
import type { TogetherVoiceOptions } from "./together-voice.ts";
import type { VoiceMicrophone } from "./together-voice-call.ts";

/**
 * A voice's holdConnection that opens a connection by options, in a voice's role, panel, at each
 * hold, and closes it at its release; and the clock both read.
 */
export function heldAlone(
  options: Omit<TogetherConnectionOptions, "role">,
): Pick<TogetherVoiceOptions<VoiceMicrophone>, "holdConnection" | "monotonicMs"> {
  return {
    holdConnection: () => {
      const connection = createTogetherConnection({ ...options, role: "panel" });
      connection.open();
      return { connection, release: connection.close };
    },
    monotonicMs: options.monotonicMs,
  };
}
