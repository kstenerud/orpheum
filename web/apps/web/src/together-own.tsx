// SPDX-License-Identifier: MPL-2.0

import type { OwnSession } from "@orpheum/sdk/live-messages";
import type { PlaybackReport } from "@orpheum/sdk/together";
import { useState, type JSX } from "react";

import { useLive } from "./page-live.ts";
import { useToken } from "./services.ts";
import { useLeadingPlayer } from "./together-leading.ts";
import {
  useGoesHomeOnceFilmTaken,
  useGoesHomeOnceTakenOver,
  useLetsGoAsAnotherTabReplacesIt,
  usePausesOnceLetGo,
} from "./together-own-let-go.ts";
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
  /** Whether the video plays its film on from the Watch Together session it led here (useLeadingPlayer). */
  readonly isPlayedOn?: boolean | undefined;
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
  const [letGoSessionId, setLetGoSessionId] = useState<number | undefined>(undefined);
  const { video } = props;
  usePausesOnceLetGo(letGoSessionId, video);
  if (ownSession === undefined || letGoSessionId === ownSession.sessionId) {
    return null;
  }
  return (
    <OwnLeading
      key={ownSession.sessionId}
      {...props}
      own={ownSession}
      onLetGo={() => {
        setLetGoSessionId(ownSession.sessionId);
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
  const { fileId, video, startPositionMs, delivery, playbackId, isPlayedOn } = props;
  useLeadingPlayer({
    connection,
    isWelcomed: snapshot?.status === "connected",
    fileId,
    video,
    startPositionMs,
    delivery,
    playbackId,
    isPutOnPaused: "asAsked",
    isOwnSession: true,
    isPlayedOn,
  });
  useLetsGoAsAnotherTabReplacesIt({ snapshot, fileId, onLetGo: props.onLetGo });
  useGoesHomeOnceTakenOver({ snapshot, sessionId: props.own.sessionId, video });
  useGoesHomeOnceFilmTaken({ snapshot, video });
  return null;
}
