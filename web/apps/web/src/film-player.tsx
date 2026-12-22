// SPDX-License-Identifier: MPL-2.0

import "./film-player.css";
import "./play-words.ts";

import {
  mediaErrorFailure,
  type PlaybackFailure,
  type PlayedLevel,
  type PlayingSound,
} from "@orpheum/player";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";
import {
  useCallback,
  useRef,
  type ComponentType,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import { FilmAsAnswered, FilmStage } from "./film-stage.tsx";
import { FilmWaitsSpinner } from "./film-waits.tsx";
import { ForTesters } from "./for-testers.tsx";
import { useFailureTold } from "./play-handover.ts";
import type { LadderOffer } from "./moving-down.ts";
import { rateText } from "./rate-text.ts";
import { usePlaybackFailure, type FailedPlayback, type TellMediaBack } from "./playback-failure.ts";
import { useTellsTooSlowAtLowest } from "./too-slow-at-lowest.ts";
import { playingPicture, TracksNote } from "./tracks-note.tsx";
import { isStartThePages, playsOwnFile, type PlaybackDecision } from "./watching.ts";
import { StatusNote } from "./status-note.tsx";
import { startingAudioTrack } from "./audio-track.ts";
import type { FilmParts, MovedDown } from "./film-parts.ts";
import {
  ladderLinkKbpsOf,
  useBufferMeter,
  useLadderPlayback,
  usePlaybackReads,
} from "./film-ladder-run.ts";
import {
  useHealedOnEmptied,
  useKeptVideoPlaced,
  usePausedWhenHidden,
  useScreenKeptAwake,
  useStartsWithEnoughAhead,
  useWaitsStopWithTheVideo,
} from "./film-stage-video.ts";

/** The height of the rung a film on its ladder plays: the one playing, else the one offered. */
export function heightOf(ladder: NonNullable<FilmParts["ladder"]>): number {
  return ladder.playing?.height ?? ladder.offer.height;
}

/** What a page draws over or under the video: a component, given the film's parts as its props. */
export type FilmPiece = ComponentType<FilmParts>;

/**
 * What a page holds around the stage and what it draws under it, given the film's parts and those
 * pieces as children: what the pieces over and under the video read, as a context.
 */
type FilmSurround = ComponentType<FilmParts & { readonly children: ReactNode }>;

/**
 * How a page composes the player: whether the video shows its own controls and plays at once, what
 * its failure is about (FailedPlayback), and what it draws over the video, inside its stage,
 * and under it. Each piece is a component of the page's own, stable across renders, which reads
 * what else it needs from the page's context. A page that keeps one video for every film gives it;
 * else each film makes its own.
 */
export interface FilmComposition extends FailedPlayback {
  readonly hasControls: boolean;
  readonly isAutoPlay: boolean;
  /** Told, with where the video stood, that its film can be read again after it could not. */
  readonly onMediaBack?: TellMediaBack | undefined;
  readonly over?: FilmPiece;
  readonly under?: FilmPiece;
  /** What holds the stage and what is under it, for both pieces to read; nothing when undefined. */
  readonly around?: FilmSurround;
  readonly keptVideo?: HTMLVideoElement | undefined;
  /** Whether what fails is kept from the viewer, as while the page opens a lost playback again. */
  readonly isFailureHidden?: boolean;
  /**
   * Told what failed, in the viewer's words as its note says it, whether or not the note shows: a
   * playback the Play page readies out of sight to take over from the one playing is dropped on it,
   * the one playing carrying on (play-handover.ts).
   */
  readonly onFailed?: ((told: string) => void) | undefined;
  /**
   * Whether the film is offered to AirPlay (D473) whatever its controls: a Watch Together guest by
   * link's player, which shows controls only where their link's rights give them (D519 §1).
   * Undefined, the player with controls alone offers it.
   */
  readonly isOfferedToAirPlay?: boolean | undefined;
}

/**
 * How the film is given to the player, as a cast's remote shows it (D371 §4): the file as it is, or
 * converted, its ladder, which a player that moved to a lower quality plays too.
 */
export function deliveryOf(
  decision: PlaybackDecision,
  moved: MovedDown | undefined,
): PlaybackReport["delivery"] {
  return playsOwnFile(decision) && moved === undefined ? "direct" : "converted";
}

/**
 * The film, playing as the server decided, the one player every page composes (the owner,
 * 2026-10-11: "The play view and controls should ideally be reusable and composable"): on the
 * ladder a stalled player moved to (D247 §2), on its film's ladder from ladderStartPositionMs (D260), or the
 * original. Each owns the video and its stage, and says why it cannot play.
 */
export function FilmPlayer(props: FilmPlayerProps): JSX.Element {
  return (
    <FilmAsAnswered
      picture={props.decision.tracks.filePicture}
      durationMs={props.decision.durationMs}
    >
      <PlayedFilm {...props} />
    </FilmAsAnswered>
  );
}

interface FilmPlayerProps {
  readonly decision: PlaybackDecision;
  readonly moved: MovedDown | undefined;
  /** Where a film on its ladder starts, in ms. */
  readonly ladderStartPositionMs: number;
  readonly composition: FilmComposition;
}

/** The film as its decision says it plays, inside its shape. */
function PlayedFilm(props: FilmPlayerProps): JSX.Element {
  const { decision, moved, composition } = props;
  const onLadder = decision.onLadder ?? undefined;
  // AirPlay is the person's own player's, the one with controls (D473), never a film page's hidden one.
  const airPlayToken =
    (composition.isOfferedToAirPlay ?? composition.hasControls) ? decision.mediaToken : undefined;
  if (moved?.mediaToken === decision.mediaToken) {
    return (
      <ChunkedFilm
        offer={moved.offer}
        positionMs={moved.positionMs}
        composition={composition}
        mediaToken={airPlayToken}
        playedTrack={moved.audioTrackIndex ?? playingSoundOf(decision).audioTrackIndex}
      />
    );
  }
  const sound = playingSoundOf(decision);
  if (onLadder !== undefined) {
    return (
      <ChunkedFilm
        offer={onLadder}
        positionMs={props.ladderStartPositionMs}
        composition={composition}
        mediaToken={airPlayToken}
        isOnLadder
        tracks={decision.tracks}
        sound={sound}
      />
    );
  }
  if (decision.delivery !== "direct") {
    return <NotConverted />;
  }
  return (
    <>
      <DirectFilm decision={decision} composition={composition} />
      <ForTesters>
        <TracksNote tracks={decision.tracks} sound={sound} />
      </ForTesters>
    </>
  );
}

/**
 * A film its device cannot play as it is that came with no ladder to play it from: the server
 * converts a film only on its ladder (D344 §1), so this says it cannot be converted.
 */
function NotConverted(): JSX.Element {
  const { t } = useTranslation();
  return <StatusNote told={{ kind: "problem", text: t("play.cannotConvert") }} />;
}

/** The sound a decision starts with: its starting track, its boosted mix when the boost is on. */
function playingSoundOf(decision: PlaybackDecision): PlayingSound {
  return {
    audioTrackIndex: startingAudioTrack(decision)?.audioTrackIndex ?? 0,
    isBoosted: decision.preferences.isDialogueBoostOn,
  };
}

/**
 * The stage and its video, the page's drawing over it inside the stage, where JASSUB places its
 * canvas too, then the page's drawing under it, and the spinner over the video while it waits for
 * data, its bar watched by its ladder's playback (FilmWaitsSpinner); a film on its ladder waiting
 * long at its lowest quality told it probably will not play here (useTellsTooSlowAtLowest, D506 §3).
 * The video refuses the browser's picture-in-picture, which is off until it is redesigned (D773 §1).
 */
export function Stage(
  props: FilmParts &
    Pick<
      FilmComposition,
      "hasControls" | "isAutoPlay" | "over" | "under" | "around" | "keptVideo"
    > &
    Partial<Pick<FilmComposition, "askAbout" | "playbackId">> & {
      readonly src?: string;
      readonly onError?: (error: MediaError | null) => void;
    },
): JSX.Element {
  const {
    over: Over,
    under: Under,
    around: Around,
    videoRef,
    readLinkKbps,
    failure,
    ladder,
  } = props;
  useScreenKeptAwake(videoRef);
  useHealedOnEmptied(videoRef);
  usePausedWhenHidden(videoRef);
  useWaitsStopWithTheVideo(videoRef, props.keptVideo);
  useStartsWithEnoughAhead(videoRef, props.isAutoPlay);
  useTellsTooSlowAtLowest(videoRef, ladder, {
    readLinkKbps,
    asked: { askAbout: props.askAbout, playbackId: props.playbackId },
  });
  const parts = { videoRef, readLinkKbps, failure, ladder };
  const drawn = (
    <>
      <FilmStage videoRef={videoRef}>
        {props.keptVideo === undefined ? (
          // eslint-disable-next-line jsx-a11y-x/media-has-caption -- the chosen subtitles add their own <track>, which the page or JASSUB draws (subtitles.ts, D612)
          <video
            className="film-player__video"
            ref={videoRef}
            src={props.src}
            controls={props.hasControls}
            playsInline
            disablePictureInPicture
            onError={(event) => props.onError?.(event.currentTarget.error)}
          />
        ) : (
          <KeptVideo {...props} video={props.keptVideo} />
        )}
        <FilmWaitsSpinner
          videoRef={videoRef}
          isFailed={failure !== undefined}
          watchLinkWait={ladder?.watchLinkWait}
        />
        {Over === undefined ? null : <Over {...parts} />}
      </FilmStage>
      {Under === undefined ? null : <Under {...parts} />}
    </>
  );
  return Around === undefined ? drawn : <Around {...parts}>{drawn}</Around>;
}

/**
 * The page's kept video, placed in the stage as the video the film plays in, as Stage's own would
 * be, and emptied as the film ends, for the next: a tap lets one video play with sound, and a new one
 * per film asked for a tap of its own (readyForSoundAtTap). Placed before any effect of the film's
 * runs, which finds it in videoRef.
 */
function KeptVideo(props: {
  readonly video: HTMLVideoElement;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly hasControls: boolean;
  readonly isAutoPlay: boolean;
  readonly src?: string | undefined;
  readonly onError?: ((error: MediaError | null) => void) | undefined;
}): JSX.Element {
  const slotRef = useRef<HTMLDivElement>(null);
  useKeptVideoPlaced(slotRef, props);
  return <div ref={slotRef} className="film-player__kept" />;
}

/** The original file, playing; when the browser cannot play it, why, in words. */
function DirectFilm(props: {
  readonly decision: PlaybackDecision;
  readonly composition: FilmComposition;
}): JSX.Element {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failure, setFailure] = usePlaybackFailure(props.composition, {
    onMediaBack: props.composition.onMediaBack,
    videoRef,
  });
  const readLinkKbps = useBufferMeter(videoRef, props.decision.fileBitRateKbps);
  const told = useFailureTold("play.directFailed", failure, props.composition.onFailed);
  return (
    <>
      <Stage
        {...props.composition}
        videoRef={videoRef}
        readLinkKbps={readLinkKbps}
        failure={failure}
        src={props.decision.url}
        onError={(error) => {
          const seen = mediaErrorFailure(error);
          const said = error?.message; // the browser's own words, for the log alone (D590 §2)
          setFailure(playbackFailureText(t, seen), seen, said === "" ? undefined : said);
        }}
      />
      {told === undefined || props.composition.isFailureHidden === true ? null : (
        <StatusNote told={{ kind: "problem", text: told }} />
      )}
    </>
  );
}

/**
 * What failed of a film on its ladder, in the viewer's words, and the way its playback says so, told
 * to the server beside the page's words (usePlaybackFailure).
 */
function useLadderFailure(
  composition: FilmComposition,
  videoRef: RefObject<HTMLVideoElement | null>,
): {
  readonly failure: string | undefined;
  readonly onFailed: (seen: PlaybackFailure, whatFailed?: string) => void;
} {
  const { t } = useTranslation();
  const [failure, setFailure] = usePlaybackFailure(composition, {
    onMediaBack: composition.onMediaBack,
    videoRef,
  });
  const onFailed = useCallback(
    (seen: PlaybackFailure, whatFailed?: string) => {
      setFailure(playbackFailureText(t, seen), seen, whatFailed);
    },
    [setFailure, t],
  );
  return { failure, onFailed };
}

/**
 * The film on its ladder, every quality of it cut into chunks, from the one offered, stepping down
 * by itself and back up with care: from where it starts (D260), or where a stalled player moved to
 * it (D247 §2, §10). It says which quality plays, and when its lowest cannot keep up (D247 §8). On
 * its film's ladder it starts with the sound the decision names, boosted as the person left the
 * boost, and plays another its page chooses once that one's chunk at the playhead has loaded,
 * playing on meanwhile (playSound).
 */
function ChunkedFilm(props: {
  readonly offer: LadderOffer;
  readonly positionMs: number;
  readonly isOnLadder?: boolean;
  readonly composition: FilmComposition;
  /** The playback's media token, which AirPlay's grant is asked for by (D473); none offers no AirPlay. */
  readonly mediaToken?: string | undefined;
  /** What the film on its ladder may play, which its tracks are named from as its level moves. */
  readonly tracks?: PlaybackDecision["tracks"] | undefined;
  readonly sound?: PlayingSound | undefined;
  /**
   * The audio track a ladder whose sounds no decision named plays, by its place: a lower quality a
   * stalled player moved to plays the one its original played (MovedDown), which AirPlay plays too
   * (D521 §2).
   */
  readonly playedTrack?: number | undefined;
}): JSX.Element {
  const { offer, positionMs, tracks, playedTrack } = props;
  const videoRef = useRef<HTMLVideoElement>(null);
  const { failure, onFailed } = useLadderFailure(props.composition, videoRef);
  // A playback's own start on its ladder starts by the link its device remembers (D381).
  const shouldStartByRememberedLink = props.isOnLadder === true && !isStartThePages(offer);
  const starting = { offer, positionMs, tracks, sound: props.sound, shouldStartByRememberedLink };
  const { playbackRef, playing, cannotKeepUp, sound, heardLevel, playSound } = useLadderPlayback(
    videoRef,
    { ...starting, playedTrack, mediaToken: props.mediaToken },
    onFailed,
  );
  const reads = usePlaybackReads(playbackRef);
  const height = playing?.height ?? offer.height;
  // Its tracks are named while the level playing is one of the pictures they list.
  const hasTracks = tracks !== undefined && playingPicture(tracks, height) !== undefined;
  const told = useFailureTold("play.ladderFailed", failure, props.composition.onFailed);
  return (
    <>
      <Stage
        {...props.composition}
        videoRef={videoRef}
        readLinkKbps={ladderLinkKbpsOf(playbackRef)}
        failure={failure}
        ladder={{
          offer,
          positionMs,
          playing,
          cannotKeepUp,
          ...reads,
          sound,
          heardLevel,
          playSound,
        }}
      />
      {hasTracks && sound !== undefined ? (
        <ForTesters>
          <TracksNote tracks={tracks} height={height} sound={sound} />
        </ForTesters>
      ) : null}
      <LadderNotes
        offer={offer}
        playing={playing}
        isOnLadder={props.isOnLadder === true}
        hasTracks={hasTracks}
      />
      {/* Its qualities are cut as it plays, no copy prepared (the owner's test, 2026-10-18). */}
      {told === undefined || props.composition.isFailureHidden === true ? null : (
        <StatusNote told={{ kind: "problem", text: told }} />
      )}
    </>
  );
}

/**
 * What a chunked playback says: the quality playing, to testers. That even the lowest quality cannot
 * keep up is the dialog's to say (useTellsTooSlowAtLowest, D506 §3), which replaced the note under
 * the film (the owner, 2026-11-17; D506 §5).
 */
export function LadderNotes(props: {
  readonly offer: LadderOffer;
  readonly playing: PlayedLevel | undefined;
  /** Whether the playback started on its film's ladder (D260), rather than moved to it after a stall (D253). */
  readonly isOnLadder?: boolean;
  /** Whether the tracks playing are named beside it, which say the quality in its place. */
  readonly hasTracks?: boolean;
}): JSX.Element | null {
  return props.hasTracks === true ? null : (
    <ForTesters>
      <QualityLine {...props} />
    </ForTesters>
  );
}

/** The quality a chunked playback plays, where no tracks are named: starting, then as it plays. */
function QualityLine(props: {
  readonly offer: LadderOffer;
  readonly playing: PlayedLevel | undefined;
  readonly isOnLadder?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { offer, playing } = props;
  const isOnLadder = props.isOnLadder === true;
  const startingKey = isOnLadder ? "play.ladderStarting" : "play.lowerQualityStarting";
  const playingKey = isOnLadder ? "play.ladderPlaying" : "play.lowerQuality";
  return (
    <p className="play__reason">
      {playing === undefined
        ? t(startingKey, { height: offer.height, rate: rateText(offer.qualityKbps) })
        : t(playingKey, { height: playing.height, rate: rateText(playing.averageBitrate / 1000) })}
    </p>
  );
}

/** Why a video could not play, in the viewer's words, by the player's code for it. */
export function playbackFailureText(t: TFunction, failure: PlaybackFailure): string {
  return t(`play.failure.${failure}`);
}
