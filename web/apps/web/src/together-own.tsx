// SPDX-License-Identifier: MPL-2.0

import type { OwnSession } from "@orpheum/sdk/live-connection";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useEffect, useRef, useState, type JSX } from "react";

import { useLive } from "./page-live.ts";
import { useToken } from "./services.ts";
import { useLeadingPlayer } from "./together-leading.ts";
import { useTogether } from "./use-together.ts";

/** What the device's own session's player is given: the film, its video, and where it starts. */
interface OwnPlayer {
  readonly fileId: number;
  /** The video playing the film now, null while there is none. */
  readonly video: HTMLVideoElement | null;
  /** Where the film starts while the video cannot yet say where it stands (play-state.md). */
  readonly startPositionMs: number;
  /** How the film is given to the player, which the session is told (D371 §4). */
  readonly delivery?: PlaybackReport["delivery"] | undefined;
  /** The playback the film plays by, which the session is told (E6). */
  readonly playbackId?: number | undefined;
}

/**
 * The Play page's film played alone through the device's own session (D771 §1, D829): its video
 * leads the session, playing as it would alone, and the session is told each play, pause and seek of
 * it, so another page may later take it on (D771's steps 2 to 4). The session is the live
 * connection's to open (D829 §1): with none handed, a device signed out or with no registered id
 * (D829 §2), it shows nothing and does nothing, and the film plays alone as before. A session ended
 * by its idle end and opened afresh is led from where the video stands (useLeadingPlayer). A tab
 * whose film another tab of the device replaces pauses and lets the session go (D829 §3).
 */
export function OwnPlays(props: OwnPlayer): JSX.Element | null {
  const { ownSession } = useLive();
  const [letGo, setLetGo] = useState<number | undefined>(undefined);
  const { video } = props;
  // Paused once the session is let go. The session is told nothing of it: its group plays another
  // film by then, whose events a leader never sends (followGroup).
  useEffect(() => {
    if (letGo !== undefined) {
      video?.pause();
    }
  }, [letGo, video]);
  if (ownSession === undefined || letGo === ownSession.sessionId) {
    return null;
  }
  return (
    <OwnLeading
      key={ownSession.sessionId}
      {...props}
      own={ownSession}
      onLetGo={() => {
        setLetGo(ownSession.sessionId);
      }}
    />
  );
}

/** The device's own session's player, leading it. */
function OwnLeading(
  props: OwnPlayer & { readonly own: OwnSession; readonly onLetGo: () => void },
): null {
  const token = useToken();
  const { connection, snapshot } = useTogether({
    credential: props.own.membershipCredential,
    sessionToken: token,
    role: "video",
  });
  const { fileId, video, startPositionMs, delivery, playbackId } = props;
  useLeadingPlayer({
    connection,
    isWelcomed: snapshot?.status === "connected",
    fileId,
    video,
    startPositionMs,
    delivery,
    playbackId,
    isPutOnPaused: "asAsked",
  });
  useLetsGoAsAnotherTabReplacesIt({ snapshot, fileId, onLetGo: props.onLetGo });
  return null;
}

/**
 * Lets the session go, its video then paused (OwnPlays), once another tab of the device has put
 * another film on in its place (D829 §3): only a session seen playing this page's film and then
 * another, so a page opened on a film the session does not play yet puts its own on
 * (useLeadingPlayer).
 */
function useLetsGoAsAnotherTabReplacesIt(seen: {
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
