// SPDX-License-Identifier: MPL-2.0

/**
 * What is on now, as the one Play link reads it (D755 §3, play-button.tsx): a cast this device sends
 * and the film of a session this tab is in.
 */

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useChromecastConnecting } from "./google-cast-connecting.ts";
import { useSessionOutput, useSessionState } from "./session-store.ts";
import { useMembership } from "./together-membership.ts";

/** What is on now: a cast this device sends (castTo), and the film a session this tab is in plays. */
export interface PlayGoes {
  /**
   * The device a cast this device sends plays on, its receiver having taken it, or else the
   * Chromecast being connected, whose cast the Play page waits for (D854 §1); undefined for none.
   */
  readonly castTo: string | undefined;
  /** The film that cast plays, 0 while its receiver is ready with none or is being connected. */
  readonly castFileId: number;
  /** The film the Watch Together session this tab hosts or is a guest in plays; 0 for none. */
  readonly sessionFileId: number;
}

/** Whether the film fileId is on now: cast from this device, or the session's this tab is in. */
export function isFilmOn(goes: PlayGoes, fileId: number): boolean {
  return (goes.castTo !== undefined && goes.castFileId === fileId) || goes.sessionFileId === fileId;
}

/**
 * What is on now (PlayGoes): the session store's output, the Chromecast being connected, and the
 * session this tab is in.
 */
export function usePlayGoes(): PlayGoes {
  const { where } = useSessionOutput();
  const connecting = useChromecastConnecting();
  const taken = where.kind === "another" && !where.isOver ? where.cast : undefined;
  return {
    castTo: taken?.receiverName ?? connecting?.name,
    castFileId: taken?.fileId ?? 0,
    sessionFileId: useSessionFileId(),
  };
}

/** The film the session this tab hosts, or else is a guest in, plays; 0 for none. */
function useSessionFileId(): number {
  const hosting = useMembership(tabStorage, "host");
  const viewing = useMembership(browserStorage, "viewer");
  const session = useSessionState((hosting ?? viewing)?.credential);
  return session?.position?.fileId ?? 0;
}
