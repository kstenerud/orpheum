// SPDX-License-Identifier: MPL-2.0

import "./play.css";
import "./play-words.ts";

import type { PlaybackSession } from "@orpheum/player";
import type { CannotKeepUp } from "@orpheum/sdk/together";
import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import { OpeningTop, PlayTop } from "./play-up.tsx";
import { playsOf, usePlayUpward } from "./play-up-hooks.ts";
import { useOpenedAs, useTitleOpenedFrom } from "./around-file.ts";
import { useFilmInTheBar } from "./play-way-back.ts";
import { FilmPlayer, deliveryOf, heightOf } from "./film-player.tsx";
import type { FilmComposition } from "./film-player-hooks.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { ReopeningNote } from "./reopening-note.tsx";
import type { TellMediaBack } from "./playback-failure.ts";
import { usePlayedMediaMetadata } from "./media-metadata.ts";
import { usePlayerCommands } from "./player-commands.ts";
import { useFilmVolumeFollowed } from "./film-volume.ts";
import {
  decideAgainFor,
  useAttachedToItsSession,
  useCannotKeepUpTold,
  useMovedToLowerQuality,
  useNotesWhereItPlays,
  useStageAsTheDeviceHasIt,
  useVideoHandedUp,
} from "./play-video.ts";
import {
  useHandingOver,
  useStageVideo,
  videoKeptAcrossTheAsk,
  type HandingOver,
} from "./play-handover.ts";
import { useVideosPressedForPlay, type PressedVideos } from "./video-pressed-for-play.ts";
import type { Resource } from "./use-resource.ts";
import { layoutNow } from "./layout-decision.ts";
import { BarePlayer } from "./bare-player.tsx";
import { useWhenTheCapFallsUnder } from "./quality-choices.ts";
import { OriginalTries, OriginalTriesContext, useMovesUpToTheOriginal } from "./original-waits.ts";
import { ForTesters, ForTestersContext, ForTestersHome } from "./for-testers.tsx";
import { usePanel } from "./for-testers-panel.ts";
import { FrameTimingNote } from "./frame-timing-note.tsx";
import { soundOffsetsOf } from "./file-sound-offset.tsx";
import { LadderTracks, OwnFileTracks } from "./player-tracks.tsx";
import type { PlayerMenusWays } from "./player-menus-hooks.ts";
import { PlayerMenusGiven } from "./player-menus-given.tsx";
import {
  newPicturePanel,
  PicturePanelContext,
  useOriginalOfferedToARemote,
  useSubtitleFetchedByARemote,
} from "./picture-panel.ts";
import { newSoundPanel, SoundPanelContext } from "./sound-panel.ts";
import { PlaysAlong } from "./cast-receiver.tsx";
import { useReceiving } from "./cast-receiver-hooks.ts";
import type { Receiving } from "./cast-receiver-moves.ts";
import { PlayOrSendOn } from "./play-or-send-on.tsx";
import { PlayerHandOver } from "./player-hand-over.tsx";
import { useHasControlsOverThePicture } from "./upright.ts";
import type { PlayStart } from "./router.ts";
import { WhoseFilm } from "./together-guest-play.tsx";
import { WindowHeldForTheFilm } from "./play-window-held.tsx";
import { useIsOpenedOverAFilm } from "./window-held.ts";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import type { Opened } from "./play-start-timing.ts";
import {
  firstAskOf,
  shownOf,
  usePlaySession,
  type DecideAgain,
  type PlayedHereFrom,
} from "./play-opened.ts";
import { ControlsUnderTheFilm, LeavesAtTheEnd, overTheFilm, PlaysOffered } from "./up-next.tsx";
import { useIsNothingNext, useSequenceCommands, useUpNextOffered } from "./up-next-hooks.ts";
import { playsOwnFile, type PlaybackDecision } from "./watching.ts";
import { useScrubPictures } from "./scrub-pictures-read.ts";
import { OpeningNote } from "./play-opening-note.tsx";
import type { FilmParts } from "./film-parts.ts";

/** What PlayView is given: the file, its decision, its session, and its ways to ask again. */
interface PlayViewProps {
  readonly fileId: number;
  readonly decision: PlaybackDecision;
  /** The page's playback session, which each video the view shows attaches to (play-opened.ts). */
  readonly session: PlaybackSession;
  /** Why the core refused the playback's reports for good, once it has (play-state.md). */
  readonly refusal?: unknown;
  /**
   * Asks the server again how the file plays: after a subtitle was fetched, another audio track or
   * the original chosen, or the dialogue boost turned on over the original (D336 §3).
   */
  readonly onDecideAgain: DecideAgain;
  /** Told, with where the video stood, that its film can be read again after it could not. */
  readonly onMediaBack?: TellMediaBack | undefined;
  /** Whether the film waits to be played, as one the person had paused when it was opened again. */
  readonly isStartPaused?: boolean;
  /** The cast this device receives of the film, while it does (D337; cast-receiver.tsx). */
  readonly receiving?: Receiving | undefined;
  /**
   * Whether the page is opening the playback again, this one lost: what it plays is held on screen,
   * and its player's failures, its media gone with the playback, are not told.
   */
  readonly isReconnecting?: boolean;
  /** The video the film plays in, kept by the page; undefined, the player makes its own. */
  readonly keptVideo?: HTMLVideoElement | undefined;
  /**
   * Whether the playback is readied out of sight to take over from the one on screen
   * (play-handover.ts): it loads paused, and nothing follows its video until it shows. One readied so
   * waits to be played by the hand-over, not at once, from then on.
   */
  readonly isReadiedToTakeOver?: boolean;
  /** Told the video the film plays in by its media token, and null as it goes. */
  readonly onStageVideo?: (mediaToken: string, video: HTMLVideoElement | null) => void;
  /** Told what failed of its playback, in the viewer's words (FilmComposition's onFailed). */
  readonly onFailed?: ((told: string) => void) | undefined;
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

/** PlayView's player, and the bare player's button where onBare is given. */
function PlayerView(
  props: PlayViewProps & { readonly onBare: (() => void) | undefined },
): JSX.Element {
  // The video playing now, which the host's Watch Together session follows: kept here, above the
  // way of playing, so a move to a lower quality is no film stopped and put on again for everyone
  // (the owner's test, 2026-10-05).
  const { video, setVideo, isPlayedByHandOver } = useStageVideo(props);
  // Whether its lowest quality cannot keep up, which a host's session tells everyone (D247 §8).
  const [cannotKeepUp, setCannotKeepUp] = useState<CannotKeepUp | undefined>(undefined);
  const { fileId, decision, receiving, onBare, isStartPaused } = props;
  const { onDecideAgain, session, refusal } = props;
  const moved = useMovedToLowerQuality(decision, session, video);
  const offered = useUpNextOffered(fileId, video, { ...decision.preferences, receiving });
  const tracks = useSequenceCommands(offered);
  const isNothingNext = useIsNothingNext(offered);
  usePlayerCommands(video, tracks);
  useStageAsTheDeviceHasIt(video, receiving === undefined);
  // Every film plays at the device's volume, alone, leading a session or cast to (film-volume.ts).
  useFilmVolumeFollowed(video);
  const ways = useMemo(
    () => ({
      fileId,
      decision,
      onDecideAgain,
      session,
      refusal,
      onVideo: setVideo,
      onCannotKeepUp: setCannotKeepUp,
      onBare,
    }),
    [fileId, decision, onDecideAgain, session, refusal, onBare, setVideo],
  );
  const { titleName, resumePositionMs, plays } = props.decision;
  // Noted on a cast's receiver too: a cast it starts onward carries how it plays here (D809).
  useNotesWhereItPlays({ fileId, video, startPositionMs: resumePositionMs }, isStartPaused);
  // A cast's receiver shows the film and nothing else (D337 §3).
  const isOwn = receiving === undefined;
  usePlayedMediaMetadata(isOwn ? plays?.itemId : undefined, isOwn ? titleName : undefined);
  // The bar's film is the one this device plays, each episode as it comes (D787 §1).
  const upward = usePlayUpward(plays, titleName);
  useFilmInTheBar({ fileId, itemId: plays?.itemId }, upward, { video, isPlayedHere: isOwn });
  return (
    <PlaysOffered offered={offered} segments={decision.segments} video={video}>
      <PlayTop plays={decision.plays} titleName={titleName} isOwn={isOwn}>
        <LeavesAtTheEnd video={video} isNothingNext={isNothingNext} />
        <PlayContext value={ways}>
          <PlayArea isOwn={isOwn} fileId={fileId} video={video}>
            <FilmPlayer
              decision={props.decision}
              moved={moved}
              ladderStartPositionMs={resumePositionMs}
              composition={pageComposition(props, isPlayedByHandOver)}
            />
            <ForTesters>
              <FrameTimingNote video={video} />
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
 * testing, which the film filling the window hides (D418 §1), kept in ⚙'s For testers. A cast's
 * receiver has none, its notes in place; nor the film's scrub-bar pictures (scrub-pictures.tsx),
 * which the player's timeline shows where the film plays here.
 */
function PlayArea(props: {
  readonly isOwn: boolean;
  readonly fileId: number;
  readonly video: HTMLVideoElement | null;
  readonly children: ReactNode;
}): JSX.Element {
  const panel = usePanel("for-testers");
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
 * How the Play page composes its player: the player's own controls on every device, never the
 * browser's (D369 §2), and playing at once unless it waits. A cast's receiver autoplays too: with
 * autoplay off (837747a5) a Fire TV's cast started worse, jumping back and stalling, and flashed black
 * (the owner, 2026-10-28: "It's much worse now. It jittered a bunch, and on [a film] it
 * started flashing black when I first played"), so it was put back until the start is understood.
 * A playback readied to take over from the one on screen waits, the hand-over playing it where the
 * one on screen was playing (isPlayedByHandOver; play-handover.ts).
 */
function pageComposition(
  props: Parameters<typeof PlayView>[0],
  isPlayedByHandOver: boolean,
): FilmComposition {
  // On a television the player's overlay, which a remote reaches, and full screen at once; on a
  // computer or a phone the player's bar, which the arrows and Tab reach as well as a mouse or a
  // finger: the browser's own were in a shadow the arrows could not reach (the owner, 2026-10-27).
  // A cast's receiver, on any device, has a television's controls alone, over the film filling the
  // window (D338 §5).
  const hasTelevisionControls = layoutNow().form === "television" || props.receiving !== undefined;
  return {
    hasControls: false,
    // The person's own player, whatever draws its controls (D473): not a cast's receiver, which
    // another device's Cast menu drives.
    isOfferedToAirPlay: props.receiving === undefined,
    over: overTheFilm(hasTelevisionControls),
    isAutoPlay: props.isStartPaused !== true && !isPlayedByHandOver,
    isFailureHidden: props.isReconnecting === true,
    onFailed: props.onFailed,
    askAbout: props.fileId,
    playbackId: props.decision.playbackId,
    onMediaBack: props.onMediaBack,
    under: PlayUnderOfPage,
    around: PlayTracksOfPage,
    // An iPhone's, readied by the press that opened the page (video-pressed-for-play.ts).
    keptVideo: props.keptVideo,
  };
}

/**
 * What each way of playing is given: the file, the decision, its session, and what follows a sound
 * change or a fetched subtitle.
 */
type PlayProps = Parameters<typeof PlayView>[0] & {
  /** Told the video element each way of playing shows, and null as it goes. */
  readonly onVideo: (video: HTMLVideoElement | null) => void;
  /** Told when even the lowest quality cannot keep up, and undefined when it can (D247 §8). */
  readonly onCannotKeepUp: (cannotKeepUp: CannotKeepUp | undefined) => void;
  /** Plays the film's own file in the bare player, where it is offered. */
  readonly onBare: (() => void) | undefined;
};

/**
 * What sits under a playing video: the alert that its place is not kept.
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
): JSX.Element | null {
  const { t } = useTranslation();
  useAttachedToItsSession(props);
  const { onVideo, videoRef, refusal } = props;
  // A cast's remote that fetched a subtitle for the film has the tracks read again, as this page's
  // own Find subtitles does after a fetch: heard here, whatever controls are mounted under the film.
  useSubtitleFetchedByARemote(decideAgainFor(props, "subtitleFetched"));
  // Handed up in the commit that places the video, so the page's next drawing, with it, comes
  // before the first paint: no painted frame has the page without its video (the UI audit of
  // 2026-11-28). The stage places the video before this runs (film-player.tsx's Stage).
  useVideoHandedUp(onVideo, videoRef);
  return refusal === undefined ? null : (
    <StatusNote
      told={{
        kind: "problem",
        text: t("play.positionNotKept", { reason: problemText(t, refusal) }),
      }}
    />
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
        onSoundRangeModeKept={decideAgainFor(asked, "soundRangeModeChosen")}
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
      onSoundRangeModeKept={decideAgainFor(asked, "soundRangeModeChosen")}
    >
      <MenusOfPage asked={asked} isOnLadder waitsAtHeight={waitsAtHeight}>
        {children}
      </MenusOfPage>
    </LadderTracks>
  );
}

/**
 * Gives the overlay's menus the page's ways (menusWaysOf), around children, with how the film plays
 * here for the Debug drawer's How it plays (D444, R72): converted on its ladder, else its file as it is (deliveryOf); and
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
  const ways = useMemo(
    () => ({
      ...menusWaysOf(asked, isOnLadder),
      originalWaitsAtHeight: waitsAtHeight,
      isOnTheOriginal: isOnTheOriginal === true,
    }),
    [asked, isOnLadder, waitsAtHeight, isOnTheOriginal],
  );
  return (
    <PlayerMenusGiven ways={ways} videoRef={asked.videoRef} isOnLadder={isOnLadder}>
      {props.children}
    </PlayerMenusGiven>
  );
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
 * (D440 §5). Nothing is drawn: the original's offer is the Debug drawer's (debug-tools.tsx; R72).
 */
function LadderHeard(
  props: PlayProps &
    FilmParts & {
      readonly ladder: NonNullable<FilmParts["ladder"]>;
    },
): null {
  const { ladder, onCannotKeepUp } = props;
  useCannotKeepUpTold(ladder.cannotKeepUp, onCannotKeepUp);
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
 * For a guest in a Watch Together session that plays the film, signed in or by their link alone
 * (D740's slice 8), the page is the group's film, followed (WhoseFilm): the one page every film plays
 * on (D384 §2).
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
          playHere={(from) => <PlayHereAsked key={from.round} fileId={props.fileId} from={from} />}
        />
      }
    />
  );
}

/** Tells handingOver the playback readied of mediaToken failed, as told. */
function failedOfReadied(
  handingOver: Pick<HandingOver, "onReadiedFailed">,
  mediaToken: string,
): (told: string) => void {
  return (told) => {
    handingOver.onReadiedFailed(mediaToken, told);
  };
}

/**
 * The Play page playing its film here, drawn afresh, a new playback asked for, at each Try again of
 * a start that failed or went unanswered (OpeningNote).
 */
function PlayHereAsked(props: {
  readonly fileId: number;
  readonly from: PlayedHereFrom;
}): JSX.Element {
  const [asked, setAsked] = useState(0);
  return (
    <PlayHere
      key={asked}
      fileId={props.fileId}
      from={props.from}
      onAskAgain={() => {
        setAsked((times) => times + 1);
      }}
    />
  );
}

/** The Play page playing its film on this device, from where it is given to (from). */
function PlayHere(props: {
  readonly fileId: number;
  readonly from: PlayedHereFrom;
  readonly onAskAgain: () => void;
}): JSX.Element {
  const receiving = useReceiving(props.fileId);
  // Next, Previous and Up next draw the Play page again: the window stays covered meanwhile.
  const isOpenedOverAFilm = useIsOpenedOverAFilm();
  // An iPhone's or an iPad's, readied by the press that opened the page (video-pressed-for-play.ts).
  const pressed = useVideosPressedForPlay();
  const played = usePlaySession(props.fileId, firstAskOf(receiving, props.from), keptOf(pressed));
  const { session, opened, held, outgoing, refusal, decideAgain, reopenWhenBack } = played;
  // The film's one try at the original, across the decisions asked for as it plays (D501 §2).
  const [tries] = useState(() => new OriginalTries());
  const handingOver = useHandingOver(pressed, played);
  const render = ({ decision, isStartPaused }: Opened, isReadied: boolean): JSX.Element =>
    session === undefined ? (
      // a playback shown is its session's, opened before it: until then, the page loads
      <StartLoading />
    ) : (
      <PlayView
        fileId={props.fileId}
        decision={decision}
        session={session}
        refusal={refusal}
        onDecideAgain={decideAgain}
        onMediaBack={reopenWhenBack}
        isStartPaused={isStartPaused === true}
        isReconnecting={outgoing === undefined && opened.state !== "loaded"}
        receiving={receiving}
        keptVideo={handingOver.keptVideoOf(decision.mediaToken)}
        isReadiedToTakeOver={isReadied}
        onStageVideo={handingOver.onStageVideo}
        onFailed={isReadied ? failedOfReadied(handingOver, decision.mediaToken) : undefined}
      />
    );
  // While a lost playback is opened again, the one lost stays on screen, playing what it holds (the
  // owner's test, 2026-10-18: "the page should hold the video open if it can while it tries to
  // reconnect"); while one asked for again is readied, the one on screen plays on (play-handover.ts).
  const shown = outgoing ?? shownOf(opened, held);
  return (
    <OriginalTriesContext value={tries}>
      {isOpenedOverAFilm ? <WindowHeldForTheFilm isFailed={opened.state === "failed"} /> : null}
      {shown === undefined ? (
        <Opening
          fileId={props.fileId}
          opened={opened}
          isOwn={receiving === undefined}
          render={(value) => render(value, false)}
          onTryAgain={props.onAskAgain}
        />
      ) : (
        <>
          <ShownNote opened={opened} outgoing={outgoing} failed={handingOver.failed} />
          {/* Each playback keyed by its token, so the one readied out of sight is the one shown. */}
          {[shown, handingOver.readied].map((each) =>
            each === undefined ? null : (
              <PlayLayer key={each.decision.mediaToken} isReadied={each === handingOver.readied}>
                {render(each, each === handingOver.readied)}
              </PlayLayer>
            ),
          )}
        </>
      )}
    </OriginalTriesContext>
  );
}

/** The video an ask again keeps, of those pressed: read at each ask (videoKeptAcrossTheAsk). */
function keptOf(pressed: PressedVideos | undefined): () => HTMLVideoElement | undefined {
  return () => videoKeptAcrossTheAsk(pressed);
}

/** Loading…, while a playback answered waits for its session. */
function StartLoading(): JSX.Element {
  const { t } = useTranslation();
  return <StatusNote told={{ kind: "loading", text: t("common.loading") }} />;
}

/**
 * The page while nothing is shown: its opening top, the film in the bar until it loads where the
 * page is its own (isOwn: not receiving a cast), and how its start stands (OpeningNote).
 */
function Opening(props: {
  readonly fileId: number;
  readonly opened: Resource<Opened>;
  readonly isOwn: boolean;
  readonly render: (value: Opened) => JSX.Element;
  readonly onTryAgain: () => void;
}): JSX.Element {
  const { opened, isOwn } = props;
  return (
    <>
      {isOwn && opened.state !== "loaded" ? <StartInTheBar fileId={props.fileId} /> : null}
      <OpeningTop isOwn={isOwn && opened.state === "loading"}>
        <OpeningNote opened={opened} render={props.render} onTryAgain={props.onTryAgain} />
      </OpeningTop>
    </>
  );
}

/**
 * A film starting, or that failed to start, goes in the bar, its way back the bar's (D787 §1, §5):
 * the page draws no player until its playback answers, and the failed page none at all, so no way
 * back of the player's own; and the bar shows the film being started, not the one before it, whose
 * × left the opening page as it was (the owner's Chrome, 2026-12-31). The film is the title the page
 * was opened as, none where it was opened by its address alone; its parent the one the opening top
 * named.
 */
function StartInTheBar(props: { readonly fileId: number }): null {
  const title = useTitleOpenedFrom();
  const plays = useMemo(() => (title === undefined ? undefined : playsOf(title)), [title]);
  useFilmInTheBar(
    { fileId: props.fileId, itemId: useOpenedAs() },
    usePlayUpward(plays, title?.name),
    {
      isPlayedHere: true,
    },
  );
  return null;
}

/**
 * What the Play page says over what it shows: its problem (ShownProblem), and the hand-over's card,
 * the asking's not where the controls lie under the picture, whose pad it takes the place of (R44).
 */
function ShownNote(props: Parameters<typeof ShownProblem>[0]): JSX.Element {
  const isOver = useHasControlsOverThePicture();
  return (
    <>
      <ShownProblem {...props} />
      <PlayerHandOver shows={isOver ? "every" : "outcomes"} />
    </>
  );
}

/**
 * What the Play page says of a problem over what it shows: while what plays on screen is asked for
 * again (outgoing), why what was asked for failed, the ask's or the readied player's (failed), as the
 * page says it when nothing plays; else, while a lost playback is opened again, that it is.
 */
function ShownProblem(props: {
  readonly opened: Resource<Opened>;
  readonly outgoing: Opened | undefined;
  readonly failed: string | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { opened, outgoing, failed } = props;
  if (outgoing === undefined) {
    return opened.state === "loaded" ? null : <ReopeningNote />;
  }
  if (opened.state === "failed") {
    // Why, as OpeningNote says it, with no Try again: what is on screen plays on meanwhile.
    return <StatusNote told={{ kind: "problem", text: problemText(t, opened.cause) }} />;
  }
  return failed === undefined ? null : <StatusNote told={{ kind: "problem", text: failed }} />;
}

/**
 * One playback's place on the Play page: in the page's flow, or, readied to take over from the one
 * on screen (play-handover.ts), out of sight behind it, reached by nothing, its video loading.
 */
function PlayLayer(props: {
  readonly isReadied: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <div
      className={props.isReadied ? "play-layer play-layer--readied" : "play-layer"}
      inert={props.isReadied}
      aria-hidden={props.isReadied ? true : undefined}
    >
      {props.children}
    </div>
  );
}
