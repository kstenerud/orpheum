// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-voice.tsx, kept apart from its view so that another view layer can take them (D895). */

import { type Context, createContext, use } from "react";
import type { VoiceInUse } from "./use-voice.ts";

/**
 * The host's voice in the session this tab hosts, one for the whole tab, so the status tray's
 * pop-up and the player share it (D281 §5); undefined while the tab hosts none.
 */
export const HostVoiceContext: Context<VoiceInUse | undefined> = createContext<
  VoiceInUse | undefined
>(undefined);

/** The host's voice, from SessionVoiceProvider; undefined while this tab hosts no session. */
export function useHostVoice(): VoiceInUse | undefined {
  return use(HostVoiceContext);
}
