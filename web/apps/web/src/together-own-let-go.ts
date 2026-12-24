// SPDX-License-Identifier: MPL-2.0

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useEffect, useRef } from "react";

/**
 * Pauses video once the device's own session is let go (OwnPlays, D829 §3). The session is told
 * nothing of it: its group plays another film by then, whose events a leader never sends
 * (followGroup).
 */
export function usePausesOnceLetGo(
  letGo: number | undefined,
  video: HTMLVideoElement | null,
): void {
  useEffect(() => {
    if (letGo !== undefined) {
      video?.pause();
    }
  }, [letGo, video]);
}

/**
 * Lets the session go, its video then paused (usePausesOnceLetGo), once another tab of the device
 * has put another film on in its place (D829 §3): only a session seen playing this page's film and
 * then another, so a page opened on a film the session does not play yet puts its own on
 * (useLeadingPlayer).
 */
export function useLetsGoAsAnotherTabReplacesIt(seen: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly fileId: number;
  readonly onLetGo: () => void;
}): void {
  const { snapshot, fileId, onLetGo } = seen;
  const sessionsFileId = snapshot?.status === "connected" ? (snapshot.group?.fileId ?? 0) : 0;
  const hasPlayedOursRef = useRef(false);
  useEffect(() => {
    if (sessionsFileId === fileId) {
      hasPlayedOursRef.current = true;
    } else if (sessionsFileId !== 0 && hasPlayedOursRef.current) {
      hasPlayedOursRef.current = false;
      onLetGo();
    }
  }, [sessionsFileId, fileId, onLetGo]);
}
