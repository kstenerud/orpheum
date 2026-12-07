// SPDX-License-Identifier: MPL-2.0

import "./play.css";
import "./play-words.ts";

import type { CannotKeepUp } from "@orpheum/sdk";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import { OpeningTop, PlayTop } from "./play-up.tsx";
import {
  FilmPlayer,
  type FilmComposition,
  type FilmParts,
  deliveryOf,
  heightOf,
  type MovedDown,
} from "./film-player.tsx";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { ReopeningNote } from "./reopening-note.tsx";
import { pausedAndLengthOf, type ReopenAt } from "./reopen.ts";
import type { LadderOffer } from "./moving-down.ts";
import { usePlayState, watchPersonsPause } from "./play-state.ts";
import { usePlayerCommands } from "./player-commands.ts";
import { fillTheScreen, useStageFillingAsTheDeviceHasIt } from "./film-fullscreen.ts";
import { followFilmVolume } from "./film-volume.ts";
import { keepThePressForTheStart } from "./start-refused.ts";
import { useVideoPressedForPlay } from "./video-pressed-for-play.ts";
import { isBrowserFullscreen, isOnTelevision, thisBrowserWindow } from "./input-mode.ts";
import { useFullScreenLeftAsBack } from "./input-layer.tsx";
import { useServices } from "./services.tsx";
import { BarePlayer } from "./bare-player.tsx";
import { useWhenTheCapFallsUnder } from "./data-cap-choices.tsx";
import { OriginalTries, OriginalTriesContext, useMovesUpToTheOriginal } from "./original-waits.ts";
import {
  ForTesters,
  ForTestersContext,
  ForTestersHome,
  useForTestersPanel,
} from "./for-testers.tsx";
import { FrameTimingNote } from "./frame-timing-note.tsx";
import { soundOffsetsOf } from "./file-sound-offset.tsx";
import { LadderTracks, OwnFileTracks } from "./player-tracks.tsx";
import { LinkDebugTools } from "./link-debug-tools.tsx";
import { useIsFullScreen } from "./full-screen-button.tsx";
import { PlayerMenusContext, type PlayerMenusWays } from "./player-menus.tsx";
import { usePlaybackHere } from "./how-it-plays.tsx";
import {
  newPicturePanel,
  PicturePanelContext,
  useOriginalOfferedToARemote,
  useSubtitleFetchedByARemote,
} from "./picture-panel.ts";
import { newSoundPanel, SoundPanelContext } from "./sound-panel.ts";
import { Loaded } from "./title.tsx";
import { PlaysAlong, useReceiving, type Receiving } from "./cast-receiver.tsx";
import { PlayOrSendOn, type PlayedHereFrom } from "./play-or-send-on.tsx";
import { startPositionMsOf, type PlayStart } from "./router.ts";
import { WhoseFilm } from "./together-guest-play.tsx";
import { useIsOpenedOverAFilm, WindowHeldForTheFilm } from "./play-window-held.tsx";
import { useNotesPlayingHere } from "./playing-here.ts";
import { ScrubPicturesContext, useScrubPictures } from "./scrub-pictures.tsx";
import type { CopyGivenUpCause, Opened } from "./play-start-timing.ts";
import {
  shownOf,
  useOpenedPlayback,
  type DecideAgain,
  type DecideAgainCause,
  type FirstAsk,
} from "./play-opened.ts";
import {
  ControlsUnderTheFilm,
  LeavesAtTheEnd,
  overTheFilm,
  PlaysOffered,
  useIsNothingNext,
  useSequenceCommands,
  useUpNextOffered,
} from "./up-next.tsx";
import { playsOwnFile, type PlaybackDecision } from "./watching.ts";

/** What PlayView is given: the file, its decision, and its ways to ask again. */
interface PlayViewProps {
  readonly fileId: number;
  readonly decision: PlaybackDecision;
  /**
   * Asks the server again how the file plays: after a subtitle was fetched, another audio track or
   * the original chosen, or the dialogue boost turned on over the original (D336 §3).
   */
  readonly onDecideAgain: DecideAgain;
  /**
   * Told that the server lost the playback, and how to read where it is: true when the page opens
   * it again from there; false, or undefined, tells the person.
   */
  readonly onPlaybackGone?: ((whereNow: () => ReopenAt) => boolean) | undefined;
  /** Told, with where the video stood, that its film can be read again after it could not. */
  readonly onMediaBack?: ((at: ReopenAt) => void) | undefined;
  /**
   * Told where the video stood when its player gave the film's own picture or sound up, and which,
   * for the page to ask for it again from there, at what the server makes instead (D323 §2, D533 §2).
   */
  readonly onCopyGivenUp?: ((at: ReopenAt, cause: CopyGivenUpCause) => void) | undefined;
  /** Whether the film waits to be played, as one the person had paused when it was opened again. */
  readonly isStartPaused?: boolean;
  /** The cast this device receives of the film, while it does (D337; cast-receiver.tsx). */
  readonly receiving?: Receiving | undefined;
  /**
   * Whether the page is opening the playback again, this one lost: what it plays is held on screen,
   * and its player's failures, its media gone with the playback, are not told.
   */
  readonly isReconnecting?: boolean;
}

/**
 * A decision, shown: the original playing, or its ladder. The reason is always on screen (D188).
 * Another audio track chosen in the original asks for the decision again, which plays it from the
 * ladder, since a browser plays the original's first (D230 §5).
 */
export function PlayView(props: PlayViewProps): JSX.Element {
  // Whether the film's own file plays in the bare player, nothing drawn over it (bare-player.tsx),
  // offered where the film plays its own file.
  const [isBare, setIsBare] = useState(false);
  // The sound controls under the film, as one panel a cast's remote shows and works.
  const [soundPanel] = useState(newSoundPanel);
  // What the film shows that its person may choose, as one panel a cast's remote shows and works.
  const [picturePanel] = useState(newPicturePanel);
  const onBare = useCallback(() => {
    setIsBare(true);
  }, []);
  const { decision } = props;
  const isOwnFile = playsOwnFile(decision);
  if (isBare && isOwnFile) {
    return (
      <BarePlayer
        url={decision.url}
        resumePositionMs={decision.resumePositionMs}
        soundOffsetMs={decision.soundOffsetMs}
        onBack={() => {
          setIsBare(false);
        }}
      />
    );
  }
  return (
    <SoundPanelContext value={soundPanel}>
      <PicturePanelContext value={picturePanel}>
        <PlayerView {...props} onBare={isOwnFile ? onBare : undefined} />
      </PicturePanelContext>
    </SoundPanelContext>
  );
}

/**
 * The lower quality a stalled player moved to, and where it was (D247 §2), per playback; and the way
 * to move, which keeps the first move and tells the film's try at the original (D501 §2).
 */
function useMoveToLowerQuality(
  mediaToken: string,
): [MovedDown | undefined, (offer: LadderOffer, positionMs: number) => void] {
  const [moved, setMoved] = useState<MovedDown | undefined>(undefined);
  const tries = use(OriginalTriesContext);
  const onLowerQuality = useCallback(
    (offer: LadderOffer, positionMs: number) => {
      tries?.movedDown();
      setMoved((already) => already ?? { mediaToken, offer, positionMs });
    },
    [mediaToken, tries],
  );
  return [moved, onLowerQuality];
}

/** PlayView's player, and the bare player's button where onBare is given. */
function PlayerView(
  props: PlayViewProps & { readonly onBare: (() => void) | undefined },
): JSX.Element {
  const [moved, onLowerQuality] = useMoveToLowerQuality(props.decision.mediaToken);
  // The video playing now, which the host's Watch Together session follows: kept here, above the
  // way of playing, so a move to a lower quality is no film stopped and put on again for everyone
  // (the owner's test, 2026-10-05).
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  // Whether its lowest quality cannot keep up, which a host's session tells everyone (D247 §8).
  const [cannotKeepUp, setCannotKeepUp] = useState<CannotKeepUp | undefined>(undefined);
  const { fileId, decision, receiving, onBare, isStartPaused } = props;
  const { onDecideAgain, onPlaybackGone, onCopyGivenUp } = props;
  const pressedVideo = useVideoPressedForPlay();
  const offered = useUpNextOffered(fileId, video, { ...decision.preferences, receiving });
  const tracks = useSequenceCommands(offered);
  const isNothingNext = useIsNothingNext(offered);
  usePlayerCommands(video, tracks);
  useStageAsTheDeviceHasIt(video, receiving === undefined);
  // Every film plays at the device's volume, alone, leading a session or cast to (film-volume.ts).
  useEffect(() => (video === null ? undefined : followFilmVolume(video)), [video]);
  const ways = useMemo(
    () => ({
      fileId,
      decision,
      onDecideAgain,
      onPlaybackGone,
      onCopyGivenUp,
      onLowerQuality,
      onVideo: setVideo,
      onCannotKeepUp: setCannotKeepUp,
      onBare,
    }),
    [fileId, decision, onDecideAgain, onPlaybackGone, onCopyGivenUp, onLowerQuality, onBare],
  );
  const { titleName, resumePositionMs } = props.decision;
  // A cast's receiver shows the film and nothing else (D337 §3).
  const isOwn = receiving === undefined;
  useNotesWhereItPlays(isOwn, { fileId, video, startPositionMs: resumePositionMs }, isStartPaused);
  return (
    <PlaysOffered offered={offered} segments={decision.segments} video={video}>
      <PlayTop plays={decision.plays} titleName={titleName} isOwn={isOwn}>
        <LeavesAtTheEnd video={video} isNothingNext={isNothingNext} />
        <PlayContext value={ways}>
          <PlayArea isOwn={isOwn} fileId={fileId} video={video}>
            <FilmPlayer
              decision={props.decision}
              moved={moved}
              ladderStartMs={resumePositionMs}
              composition={pageComposition(props, pressedVideo)}
            />
            <ForTesters>
              <FrameTimingNote video={video} />
              {isOwn ? <UnderThePlayer onBare={props.onBare} /> : null}
            </ForTesters>
          </PlayArea>
        </PlayContext>
      </PlayTop>
      <PlaysAlong
        {...{ receiving, fileId, video, cannotKeepUp, playbackId: decision.playbackId }}
        delivery={deliveryOf(decision, moved)}
        startPositionMs={resumePositionMs}
        hasNext={tracks.hasNext}
      />
    </PlaysOffered>
  );
}

/**
 * The player and its notes, with the player's For testers (for-testers.tsx): the notes and tools for
 * testing, which the film filling the window hides (D418 §1), kept in ⁝'s For testers. A cast's
 * receiver has none, its notes in place; nor the film's scrub-bar pictures (scrub-pictures.tsx),
 * which the player's timeline shows where the film plays here.
 */
function PlayArea(props: {
  readonly isOwn: boolean;
  readonly fileId: number;
  readonly video: HTMLVideoElement | null;
  readonly children: ReactNode;
}): JSX.Element {
  const panel = useForTestersPanel();
  const pictures = useScrubPictures(props.isOwn ? props.fileId : undefined, props.video);
  return (
    // A remote's first arrow starts on the video, not the trail above it (focus-navigation.ts).
    <div className="play" data-focus-container="" data-focus-start="">
      <ForTestersContext value={props.isOwn ? panel : undefined}>
        <ScrubPicturesContext value={pictures}>{props.children}</ScrubPicturesContext>
        <ForTestersHome />
      </ForTestersContext>
    </div>
  );
}

/**
 * The bare player's button where onBare is given, and the debug link's tools (D380). Casting is no
 * longer offered here: it is started from the status tray's Cast, and moves this film with it (D364
 * §1, §12).
 */
function UnderThePlayer(props: { readonly onBare: (() => void) | undefined }): JSX.Element {
  const { t } = useTranslation();
  const isFullScreen = useIsFullScreen();
  return (
    <>
      {props.onBare === undefined ? null : (
        <button type="button" hidden={isFullScreen} onClick={props.onBare}>
          {t("play.bare.open")}
        </button>
      )}
      <LinkDebugTools />
    </>
  );
}

/**
 * The player's stage as the device has it: full screen as the browser is, filling the window, and
 * a television's leaving full screen a Back; a cast's receiver (isOwn false) fills the window itself
 * (cast-receiver.tsx).
 */
function useStageAsTheDeviceHasIt(video: HTMLVideoElement | null, isOwn: boolean): void {
  useFullscreenAsTheBrowserIs(video);
  useStageFillingAsTheDeviceHasIt(isOwn ? video : null, isOnTelevision());
  useFullScreenLeftAsBack(isOwn && isOnTelevision());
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
 * How the Play page composes its player: the player's own controls on every device, never the
 * browser's (D369 §2), and playing at once unless it waits. A cast's receiver autoplays too: with
 * autoplay off (837747a5) a Fire TV's cast started worse, jumping back and stalling, and flashed black
 * (the owner, 2026-10-28: "It's much worse now. It jittered a bunch, and on [a film] it
 * started flashing black when I first played"), so it was put back until the start is understood.
 */
function pageComposition(
  props: Parameters<typeof PlayView>[0],
  keptVideo: HTMLVideoElement | undefined,
): FilmComposition {
  // On a television the player's overlay, which a remote reaches, and full screen at once; on a
  // computer or a phone the player's bar, which the arrows and Tab reach as well as a mouse or a
  // finger: the browser's own were in a shadow the arrows could not reach (the owner, 2026-10-27).
  // A cast's receiver, on any device, has a television's controls alone, over the film filling the
  // window (D338 §5).
  const hasTelevisionControls = isOnTelevision() || props.receiving !== undefined;
  return {
    hasControls: false,
    // The person's own player, whatever draws its controls (D473): not a cast's receiver, which
    // another device's Cast menu drives.
    isOfferedToAirPlay: props.receiving === undefined,
    over: overTheFilm(hasTelevisionControls),
    isAutoPlay: props.isStartPaused !== true,
    isFailureHidden: props.isReconnecting === true,
    askAbout: props.fileId,
    playbackId: props.decision.playbackId,
    onMediaBack: props.onMediaBack,
    under: PlayUnderOfPage,
    around: PlayTracksOfPage,
    // An iPhone's, readied by the press that opened the page (video-pressed-for-play.ts).
    keptVideo,
  };
}

/**
 * What each way of playing is given: the file, the decision, what follows a sound change or a
 * fetched subtitle, and where a lower quality a stalled player is offered goes (D247 §2).
 */
type PlayProps = Parameters<typeof PlayView>[0] & {
  readonly onLowerQuality: (offer: LadderOffer, positionMs: number) => void;
  /** Told the video element each way of playing shows, and null as it goes. */
  readonly onVideo: (video: HTMLVideoElement | null) => void;
  /** Told when even the lowest quality cannot keep up, and undefined when it can (D247 §8). */
  readonly onCannotKeepUp: (cannotKeepUp: CannotKeepUp | undefined) => void;
  /** Plays the film's own file in the bare player, where it is offered. */
  readonly onBare: (() => void) | undefined;
};

/**
 * A handler that asks how the file plays again, saying why, from where the video stands: the
 * server's answer starts where the person last left the file, by the resume thresholds, so a film
 * whose audio track was changed three minutes in started again from its beginning (a film on
 * staging, 2026-10-26).
 */
function decideAgainFor(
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
 * Notes where this device's own film stands, for a cast started on the casting page to move it to
 * the receiver at its position (D364 §1; playing-here.ts).
 */
function useNotesWhereItPlays(
  isOwn: boolean,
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
  useNotesPlayingHere(isOwn, fileId, { positionMs: positionNow, isPaused: isPausedNow });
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
 * Keeps the playback's play state on the server, and hands a lower quality the server offered a
 * stalled player on, with where the video is (D247 §2).
 */
function useReportedPlayState(
  props: PlayProps & {
    readonly videoRef: RefObject<HTMLVideoElement | null>;
    readonly readLinkKbps: () => number | undefined;
    readonly failure: string | undefined;
  },
): { readonly refusal: unknown; readonly stopMessage: string | undefined } {
  const { api } = useServices();
  const { onLowerQuality, videoRef } = props;
  const { refusal, stopMessage, lowerQuality } = usePlayState(api, videoRef, {
    mediaToken: props.decision.mediaToken,
    resumePositionMs: props.decision.resumePositionMs,
    readLinkKbps: props.readLinkKbps,
    onGone: props.onPlaybackGone,
    onCopyGivenUp: props.onCopyGivenUp,
    failure: props.failure,
  });
  const startPositionMs = props.decision.resumePositionMs;
  useEffect(() => {
    if (lowerQuality !== undefined) {
      onLowerQuality(lowerQuality, positionToMoveFrom(videoRef.current, startPositionMs));
    }
  }, [lowerQuality, onLowerQuality, videoRef, startPositionMs]);
  return { refusal, stopMessage };
}

/**
 * What sits under a playing video: the alerts that the playback was stopped or its place not kept.
 * Its choices, the subtitles, the sound track, the levelling and the timings, are the menus' in
 * every layout (player-menus.tsx), the bar's under the film held upright, the overlay's elsewhere
 * (the owner, 2026-11-26). It keeps the playback's play state on the server, starting where the
 * person left the file.
 */
function UnderTheVideo(
  props: PlayProps & {
    readonly videoRef: RefObject<HTMLVideoElement | null>;
    /** The link's speed as the playback measures it, undefined until it can say (D247 §1). */
    readonly readLinkKbps: () => number | undefined;
    /** What failed in the player, in the viewer's words; undefined while nothing has. */
    readonly failure: string | undefined;
  },
): JSX.Element {
  const { t } = useTranslation();
  const { refusal: reportRefusal, stopMessage } = useReportedPlayState(props);
  const { onVideo, videoRef } = props;
  // A cast's remote that fetched a subtitle for the film has the tracks read again, as this page's
  // own Find subtitles does after a fetch: heard here, whatever controls are mounted under the film.
  useSubtitleFetchedByARemote(decideAgainFor(props, "subtitleFetched"));
  // Handed up in the commit that places the video, so the page's next drawing, with it, comes
  // before the first paint: no painted frame has the page without its video (the UI audit of
  // 2026-11-28). The stage places the video before this runs (film-player.tsx's Stage).
  useLayoutEffect(() => {
    onVideo(videoRef.current);
    return () => {
      onVideo(null);
    };
  }, [onVideo, videoRef]);
  return (
    <>
      {stopMessage === undefined ? null : (
        <StatusNote
          told={{ kind: "problem", text: t("play.stoppedByAdmin", { message: stopMessage }) }}
        />
      )}
      {reportRefusal === undefined || stopMessage !== undefined ? null : (
        <StatusNote
          told={{
            kind: "problem",
            text: t("play.positionNotKept", { reason: problemText(t, reportRefusal) }),
          }}
        />
      )}
    </>
  );
}

/** What the Play page gives what it draws under the film: PlayView's props and its ways. */
const PlayContext = createContext<PlayProps | undefined>(undefined);

/**
 * The player's Under piece: its controls under the film outside full screen (D407 §9), then
 * PlayUnder with the page's props from PlayContext.
 */
function PlayUnderOfPage(props: FilmParts): JSX.Element {
  const ways = use(PlayContext);
  return (
    <>
      <ControlsUnderTheFilm {...props} />
      {ways === undefined ? null : <PlayUnder {...ways} {...props} />}
    </>
  );
}

/**
 * The film's tracks for what the Play page draws over and under it, chosen as its way of playing
 * plays them (player-tracks.tsx), with the page's ways from PlayContext: another track or the boost
 * that cannot play in place asks for the film again from where the video stands.
 */
function PlayTracksOfPage(props: FilmParts & { readonly children: ReactNode }): JSX.Element {
  const ways = use(PlayContext);
  const { ladder, videoRef, children } = props;
  // A film playing its own file, the cap falling under the file's rate, asks for its ladder from
  // where it stands (D489, D491): its own file is no rung a cap can choose under.
  useWhenTheCapFallsUnder(
    ways?.decision.fileBitRateKbps ?? 0,
    ways === undefined || ladder !== undefined
      ? undefined
      : decideAgainFor({ ...ways, videoRef }, "dataCapStarted"),
  );
  // The original chosen on a short link starts on the ladder, moving up once it carries it (D501).
  const tries = use(OriginalTriesContext);
  const isOriginalWaiting = useMovesUpToTheOriginal(ways?.decision, props, (positionMs) => {
    if (ways !== undefined) {
      const decision = { ...ways.decision, resumePositionMs: Math.round(positionMs) };
      decideAgainFor({ ...ways, videoRef, decision }, "linkCarriesOriginal")();
    }
  });
  if (ways === undefined) {
    return <>{children}</>;
  }
  const film = { fileId: ways.fileId, decision: ways.decision, videoRef };
  if (ladder === undefined) {
    const asked = { ...ways, videoRef };
    const askAgain = {
      audio: decideAgainFor(asked, "audioChosen"),
      boost: decideAgainFor(asked, "boostChosen"),
      raise: decideAgainFor(asked, "raiseWanted"),
    };
    return (
      <OwnFileTracks
        {...film}
        askAgain={askAgain}
        onSoundRangeKept={decideAgainFor(asked, "soundRangeChosen")}
      >
        <MenusOfPage asked={asked} isOnLadder={false} isOnTheOriginal={tries?.isOnTheOriginal}>
          {children}
        </MenusOfPage>
      </OwnFileTracks>
    );
  }
  const decision = { ...ways.decision, resumePositionMs: Math.round(ladder.positionMs) };
  const asked = { ...ways, videoRef, decision };
  const waitsAtHeight = isOriginalWaiting ? heightOf(ladder) : undefined;
  return (
    <LadderTracks
      {...film}
      ladder={ladder}
      askAgain={decideAgainFor(asked, "audioChosen")}
      onSoundRangeKept={decideAgainFor(asked, "soundRangeChosen")}
    >
      <MenusOfPage asked={asked} isOnLadder waitsAtHeight={waitsAtHeight}>
        {children}
      </MenusOfPage>
    </LadderTracks>
  );
}

/**
 * Gives the overlay's menus the page's ways (menusWaysOf), around children, with how the film plays
 * here for ⁝'s How it plays (D444): converted on its ladder, else its file as it is (deliveryOf); and
 * the rung the original waits at (waitsAtHeight), or that it moved up to it (isOnTheOriginal; D501 §3).
 */
function MenusOfPage(props: {
  readonly asked: PlayProps & { readonly videoRef: RefObject<HTMLVideoElement | null> };
  readonly isOnLadder: boolean;
  readonly waitsAtHeight?: number | undefined;
  readonly isOnTheOriginal?: boolean | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  const { asked, isOnLadder, waitsAtHeight, isOnTheOriginal } = props;
  const playback = usePlaybackHere(asked.videoRef, isOnLadder ? "converted" : "direct");
  const ways = useMemo(
    () => ({
      ...menusWaysOf(asked, isOnLadder),
      playback,
      originalWaitsAtHeight: waitsAtHeight,
      isOnTheOriginal: isOnTheOriginal === true,
    }),
    [asked, isOnLadder, playback, waitsAtHeight, isOnTheOriginal],
  );
  return <PlayerMenusContext value={ways}>{props.children}</PlayerMenusContext>;
}

/**
 * What the overlay's menus are given by the Play page (player-menus.tsx): the file, the device's
 * sound timing, and what a subtitle fetched, the original chosen (on a ladder) and the bare player
 * ask for, each as the page under the film asks for it.
 */
function menusWaysOf(
  asked: PlayProps & { readonly videoRef: RefObject<HTMLVideoElement | null> },
  isOnLadder: boolean,
): PlayerMenusWays {
  return {
    fileId: asked.fileId,
    playbackId: asked.decision.playbackId,
    ...soundOffsetsOf(asked.decision),
    fileBitRateKbps: asked.decision.fileBitRateKbps,
    onSubtitleFetched: decideAgainFor(asked, "subtitleFetched"),
    onOriginalChosen: isOnLadder ? decideAgainFor(asked, "originalChosen") : undefined,
    onBare: asked.onBare,
  };
}

/**
 * What the Play page draws under the film, by the way it plays: what sits under every video, and on
 * a ladder what is heard of it (LadderHeard). The dialogue boost and the original's offer are the
 * menus' in every layout (player-menus.tsx; the owner, 2026-11-26).
 */
function PlayUnder(props: PlayProps & FilmParts): JSX.Element {
  const { ladder } = props;
  const decision =
    ladder === undefined
      ? props.decision
      : { ...props.decision, resumePositionMs: Math.round(ladder.positionMs) };
  return (
    <>
      <UnderTheVideo {...props} decision={decision} />
      {ladder === undefined ? null : <LadderHeard {...props} ladder={ladder} />}
    </>
  );
}

/**
 * What is heard of the film on its ladder: its lowest quality's word that it cannot keep up, which
 * goes to a host's session (D247 §8), and a cast's remote's choice of the original, carried out here
 * (D440 §5). Nothing is drawn: the original's offer is ⁝'s Quality's (player-menus.tsx).
 */
function LadderHeard(
  props: PlayProps &
    FilmParts & {
      readonly ladder: NonNullable<FilmParts["ladder"]>;
    },
): null {
  const { ladder, onCannotKeepUp } = props;
  useEffect(() => {
    onCannotKeepUp(ladder.cannotKeepUp);
    return () => {
      onCannotKeepUp(undefined);
    };
  }, [ladder.cannotKeepUp, onCannotKeepUp]);
  useOriginalOfferedToARemote(decideAgainFor(props, "originalChosen"));
  return null;
}

/**
 * The player's screen for one file, playing at once: nothing is asked of how the device makes sound
 * (D336 §4). A playback the server lost, as when it restarted, is opened again where it was,
 * playing or paused as it was, while the server answers within about a minute (askUntilAnswered);
 * one lost again within reopenAtMostEveryMs is told. On a device that casts, the film goes on to
 * its receiver instead (D364 §3), unless shouldPlayHere, the page staying where it is, its video's
 * area the cast's remote, until the cast is stopped and the film plays here again (D384 §2). It
 * starts where start says (PlayStart), as a cast's film played here from where its receiver stood.
 * For a signed-in guest in a Watch Together session that plays the film, the page is the group's
 * film, followed (WhoseFilm): the one page every film plays on (D384 §2).
 */
export function Play(props: {
  readonly fileId: number;
  readonly start: PlayStart;
  /** Whether the film waits paused at its start, as a cast's receiver had it (D385 §2). */
  readonly isPaused?: boolean | undefined;
  readonly shouldPlayHere?: boolean | undefined;
}): ReactNode {
  return (
    <WhoseFilm
      fileId={props.fileId}
      own={
        <PlayOrSendOn
          fileId={props.fileId}
          start={props.start}
          isPaused={props.isPaused}
          shouldPlayHere={props.shouldPlayHere === true}
          playHere={(from) => <PlayHere key={from.round} fileId={props.fileId} from={from} />}
        />
      }
    />
  );
}

/** The Play page playing its film on this device, from where it is given to (from). */
function PlayHere(props: { readonly fileId: number; readonly from: PlayedHereFrom }): JSX.Element {
  const receiving = useReceiving(props.fileId);
  // Next, Previous and Up next draw the Play page again: the window stays covered meanwhile.
  const isOpenedOverAFilm = useIsOpenedOverAFilm();
  const { opened, held, decideAgain, reopenPlayback, startAtTheMade, reopenWhenBack } =
    useOpenedPlayback(props.fileId, firstAskOf(receiving, props.from));
  // The film's one try at the original, across the decisions asked for as it plays (D501 §2).
  const [tries] = useState(() => new OriginalTries());
  const render = ({ decision, isStartPaused }: Opened): JSX.Element => (
    <PlayView
      key={decision.mediaToken}
      fileId={props.fileId}
      decision={decision}
      onDecideAgain={decideAgain}
      onPlaybackGone={reopenPlayback}
      onMediaBack={reopenWhenBack}
      onCopyGivenUp={startAtTheMade}
      isStartPaused={isStartPaused === true}
      isReconnecting={opened.state !== "loaded"}
      receiving={receiving}
    />
  );
  // While a lost playback is opened again, the one lost stays on screen, playing what it holds (the
  // owner's test, 2026-10-18: "the page should hold the video open if it can while it tries to
  // reconnect").
  const shown = shownOf(opened, held);
  return (
    <OriginalTriesContext value={tries}>
      {isOpenedOverAFilm ? <WindowHeldForTheFilm isFailed={opened.state === "failed"} /> : null}
      {shown === undefined ? (
        <OpeningTop isOwn={receiving === undefined && opened.state === "loading"}>
          <Loaded resource={opened} render={render} />
        </OpeningTop>
      ) : (
        <>
          {opened.state === "loaded" ? null : <ReopeningNote />}
          {render(shown)}
        </>
      )}
    </OriginalTriesContext>
  );
}

/**
 * Where the Play page's first playback starts in place of the resume position, and why: a cast
 * received, from where its sender stood; else where its start says, as a cast's film taken back
 * from where its receiver stood, paused there as it had it (D385 §2, D633; staging 2026-10-27).
 */
export function firstAskOf(
  receiving: Receiving | undefined,
  from: PlayedHereFrom,
): FirstAsk | undefined {
  if (receiving !== undefined) {
    const { positionMs, isPaused } = receiving.cast;
    return positionMs === undefined
      ? undefined
      : { cause: "playPage", atMs: positionMs, isPaused: isPaused === true };
  }
  const atMs = startPositionMsOf(from.start);
  const cause = from.isTakenBack === true ? "castTakenBack" : "castOver";
  return atMs === undefined ? undefined : { cause, atMs, isPaused: from.isPaused === true };
}
