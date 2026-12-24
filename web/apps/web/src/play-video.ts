// SPDX-License-Identifier: MPL-2.0

import { watchPersonsPause, type Attachment, type PlaybackSession } from "@orpheum/player";
import type { CannotKeepUp } from "@orpheum/sdk/together";
import {
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

import { fillTheScreen, useStageFillingAsTheDeviceHasIt } from "./film-fullscreen.ts";
import type { MovedDown } from "./film-parts.ts";
import { useReadHomeAgain } from "./home-read.ts";
import { isBrowserFullscreen, isOnTelevision, thisBrowserWindow } from "./input-mode.ts";
import { useFullScreenLeftAsBack } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import { OriginalTriesContext } from "./original-waits.ts";
import { useUprightLeavesFullScreen } from "./phone-turned.ts";
import { usePhoneOnItsSide } from "./phone-width.ts";
import type { DecideAgain, DecideAgainCause } from "./play-opened.ts";
import { useNotesPlayingHere } from "./playing-here.ts";
import { deviceFilmReported } from "./device-film.ts";
import { pausedAndLengthOf } from "./reopen.ts";
import { keepThePressForTheStart } from "./start-refused.ts";
import type { PlaybackDecision } from "./watching.ts";

// The video the Play page (play.tsx) plays: its stage as the device has it, its play state kept on
// the server, where it stands and whether the person has it paused, its move to a lower quality, and
// the video and its lowest quality's word handed up to the page.

/**
 * The lower quality a stalled player of the playback moved to, as its session says (movedDown), and
 * where its video was then (D247 §2), the first move kept: the move tells the film's try at the
 * original (D501 §2).
 */
export function useMovedToLowerQuality(
  decision: PlaybackDecision,
  session: PlaybackSession,
  video: HTMLVideoElement | null,
): MovedDown | undefined {
  const [moved, setMoved] = useState<MovedDown | undefined>(undefined);
  const tries = use(OriginalTriesContext);
  const { mediaToken, resumePositionMs } = decision;
  useEffect(() => {
    let isTold = false;
    return session.subscribe((state) => {
      if (state.phase !== "playing" || state.decision.mediaToken !== mediaToken) {
        return;
      }
      const offer = state.movedDown;
      if (offer !== undefined && !isTold) {
        isTold = true;
        tries?.movedDown();
        const positionMs = positionToMoveFrom(video, resumePositionMs);
        setMoved((already) => already ?? { mediaToken, offer, positionMs });
      }
    });
  }, [session, tries, mediaToken, video, resumePositionMs]);
  return moved;
}

/**
 * The player's stage as the device has it: full screen as the browser is, filling the window, and
 * a television's leaving full screen a Back; a phone's filling the window on its side and leaving
 * full screen as it turns upright (R58); a cast's receiver (isOwn false) fills the window itself
 * (cast-receiver.tsx).
 */
export function useStageAsTheDeviceHasIt(video: HTMLVideoElement | null, isOwn: boolean): void {
  useFullscreenAsTheBrowserIs(video);
  const isOnItsSide = usePhoneOnItsSide();
  useStageFillingAsTheDeviceHasIt(isOwn ? video : null, isOnTelevision() || isOnItsSide);
  useFullScreenLeftAsBack(isOwn && isOnTelevision());
  useUprightLeavesFullScreen(isOwn);
}

/**
 * Puts the player's stage full screen as it opens where the browser itself is full screen (F11, a
 * Mac's full-screen window), as a television's player does (the owner, 2026-10-25); where the
 * browser refuses, it fills the window (fillTheScreen).
 */
function useFullscreenAsTheBrowserIs(video: HTMLVideoElement | null): void {
  useEffect(() => {
    const stage = video?.closest(".film-player__stage");
    const isAsked = !isOnTelevision() && isBrowserFullscreen(thisBrowserWindow());
    if (isAsked && video !== null && stage instanceof HTMLElement) {
      keepThePressForTheStart(video);
      fillTheScreen(stage, document, true);
    }
  }, [video]);
}

/**
 * Notes where the film this device plays stands, for a cast started on the casting page to move it
 * to the receiver at its position (D364 §1; playing-here.ts): its own, or a cast's it receives, which
 * a cast onward from it carries as it plays here, playing or paused (D809; the owner's walk of
 * VQ542, staging, 2026-12-24: a Mac receiving a film it played cast it on to a Chromecast paused).
 */
export function useNotesWhereItPlays(
  played: {
    readonly fileId: number;
    readonly video: HTMLVideoElement | null;
    readonly startPositionMs: number;
  },
  /** Whether the film was opened paused, a pause carried from its cast's receiver (D564 §1). */
  isStartPaused: boolean | undefined,
): void {
  const { fileId, video, startPositionMs } = played;
  const positionNow = useCallback(
    () => positionToMoveFrom(video, startPositionMs),
    [video, startPositionMs],
  );
  const isPausedNow = usePersonsPause(video, isStartPaused === true);
  useNotesPlayingHere(fileId, { positionMs: positionNow, isPaused: isPausedNow });
}

/**
 * Whether the person has the film paused (watchPersonsPause), read as it is asked: a cast started
 * from it keeps the caster's pause and no other (the owner, 2026-11-08). A video still loading reads
 * paused, and a cast made before the film started went to the TV paused though no one paused it.
 * The film opened paused is the person's pause carried (isStartPaused); a video made in place of
 * another, as a move to a lower quality makes one, carries the pause of the one before.
 */
function usePersonsPause(video: HTMLVideoElement | null, isStartPaused: boolean): () => boolean {
  const pausedRef = useRef<() => boolean>(() => isStartPaused);
  useEffect(() => {
    if (video === null) {
      return undefined;
    }
    const pause = watchPersonsPause(video, pausedRef.current());
    pausedRef.current = pause.isPaused;
    return pause.stop; // the pause read as the page goes stays as it was
  }, [video]);
  return useCallback(() => pausedRef.current(), []);
}

/**
 * Where a player moving to a lower quality goes on from: where its video is, once it has loaded
 * enough to say; before that, where it was asked to start. A video not loaded reads 0, and a host
 * resuming a film at 51:22 was moved to its first minute, whose chunks no one had made (the owner,
 * 2026-10-08).
 */
export function positionToMoveFrom(
  video: Pick<HTMLVideoElement, "readyState" | "currentTime"> | null,
  startPositionMs: number,
): number {
  const haveMetadata = 1; // HTMLMediaElement.HAVE_METADATA, which a plain page may not define
  return video !== null && video.readyState >= haveMetadata
    ? video.currentTime * 1000
    : startPositionMs;
}

/**
 * A handler that asks how the file plays again, saying why, from where the video stands: the
 * server's answer starts where the person last left the file, by the resume thresholds, so a film
 * whose audio track was changed three minutes in started again from its beginning (a film on
 * staging, 2026-10-26).
 */
export function decideAgainFor(
  props: {
    readonly onDecideAgain: DecideAgain;
    readonly videoRef: RefObject<HTMLVideoElement | null>;
    readonly decision: Pick<PlaybackDecision, "resumePositionMs">;
  },
  cause: DecideAgainCause,
): () => void {
  return () => {
    const video = props.videoRef.current;
    props.onDecideAgain(cause, {
      positionMs: positionToMoveFrom(video, props.decision.resumePositionMs),
      ...pausedAndLengthOf(video),
    });
  };
}

/**
 * Keeps the playback's play state on the server (play-state.md): the video attached to the page's
 * session while it shows the playback, from where it starts, the session reporting on it, saying its
 * interest and watching it with the link and failure of the page's player (ViewsPlayback); and a
 * report sent at once as the player fails, so a playback the server lost before the video played,
 * which sends no report, is learned of. As the video goes, Home is read again once its last report
 * has landed, for the bar's last thing played (D763).
 */
export function useAttachedToItsSession(props: {
  readonly session: PlaybackSession;
  readonly decision: Pick<PlaybackDecision, "mediaToken" | "resumePositionMs">;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly readLinkKbps: () => number | undefined;
  readonly failure: string | undefined;
}): void {
  const { session, videoRef, failure } = props;
  const { mediaToken, resumePositionMs } = props.decision;
  // The link is read at each report, by what the latest render handed in; so is whether the page
  // shows that the film could not play, when a stall would be recorded.
  const linkReader = useLatest(props.readLinkKbps);
  const failureOf = useLatest(failure);
  const attachmentRef = useRef<Attachment | undefined>(undefined);
  const readHomeAgain = useReadHomeAgain();
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) {
      return undefined;
    }
    const attached = session.attach(video, {
      mediaToken,
      startPositionMs: resumePositionMs,
      player: {
        readLinkKbps: () => linkReader.current(),
        hasFailed: () => failureOf.current !== undefined,
      },
    });
    attachmentRef.current = attached;
    return () => {
      attachmentRef.current = undefined;
      // Once the video's last report has landed, Home is read again (D763) and the bar asks the
      // server's verdict on its film: finished or not (D787 §1).
      void attached.release().then(() => {
        readHomeAgain();
        deviceFilmReported();
      });
    };
  }, [session, videoRef, mediaToken, resumePositionMs, linkReader, failureOf, readHomeAgain]);
  useEffect(() => {
    if (failure !== undefined) {
      attachmentRef.current?.reportNow();
    }
  }, [failure]);
}

/**
 * Hands the video each way of playing shows up to the page (onVideo), and null as it goes: in the
 * commit that places it, so the page's next drawing, with it, comes before the first paint (the UI
 * audit of 2026-11-28).
 */
export function useVideoHandedUp(
  onVideo: (video: HTMLVideoElement | null) => void,
  videoRef: RefObject<HTMLVideoElement | null>,
): void {
  useLayoutEffect(() => {
    onVideo(videoRef.current);
    return () => {
      onVideo(null);
    };
  }, [onVideo, videoRef]);
}

/** Tells the page whether the film's lowest quality cannot keep up, and undefined as it goes (D247 §8). */
export function useCannotKeepUpTold(
  cannotKeepUp: CannotKeepUp | undefined,
  onCannotKeepUp: (cannotKeepUp: CannotKeepUp | undefined) => void,
): void {
  useEffect(() => {
    onCannotKeepUp(cannotKeepUp);
    return () => {
      onCannotKeepUp(undefined);
    };
  }, [cannotKeepUp, onCannotKeepUp]);
}
