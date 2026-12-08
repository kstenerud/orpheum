// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./play-castee.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk";
import {
  useEffect,
  useRef,
  type ContextType,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useReceiverHeard } from "./cast-remote-heard.ts";
import { RemoteOffers, RemotePicture } from "./cast-remote-offer.tsx";
import { endAskedOf, takeEndAnswerOf, type Cast } from "./cast.ts";
import {
  isServerLostIn,
  RemoteButtons,
  useCastSession,
  useAddressFollowsTheCast,
  useEpisodesMovedTo,
  filmOn,
  useHeldCast,
  useHostedPanel,
  useLeavesAtTheCastsEnd,
  usePlaysHere,
  useRemoteMoves,
  useRemoteTitle,
  useWhereItStood,
  type CastEnd,
  type CastOn,
  type PlaysHereFrom,
} from "./castee-session.tsx";
import { CasteeCentre, useCasteeStart } from "./castee-start.tsx";
import {
  holdsNoFilmIn,
  useCasteeTarget,
  type CasteeTarget,
  type WorkedSession,
} from "./castee-target.ts";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import { EndsAt, leftMsOf } from "./convenience-area.tsx";
import { useLeavesFullScreen } from "./film-fullscreen.ts";
import { useShowsARemote } from "./hidden-need.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useLatest } from "./latest.ts";
import { VolumeShown } from "./over-the-picture.tsx";
import { OverlayUp, PlayUpwardContext } from "./play-up.tsx";
import type { PlaybackTarget } from "./playback-target.ts";
import { useStageCommands, usePlayersControls } from "./player-commands.ts";
import { useStageNow } from "./overlay-stage.ts";
import { useControlsShown } from "./player-overlay.tsx";
import { isPausedHere, positionPlayedHere } from "./playing-here.ts";
import {
  PadMenus,
  PadTimeline,
  RemotePad,
  remoteSoundMovesOf,
  type RemoteSoundMoves,
} from "./remote-pad.tsx";
import type { ReopenAt } from "./reopen.ts";
import { TargetMenus } from "./target-menus.tsx";
import { useMembership } from "./together-membership.ts";
import { TogetherBehindTheRemote } from "./together-on-the-remote.tsx";
import { useAroundFile, type AroundFile, type UpNext } from "./around-file.ts";
import type { Resource } from "./use-resource.ts";
import { useShowsACasteesVolume, useVolumeShown } from "./volume-shown.ts";
import { useScrubPictures } from "./scrub-pictures-read.ts";

/**
 * The Play page while its device casts the cast castId (D555 §8, the rework plan's phase 4 item 3):
 * the same page with the other target, the castee (useCasteeTarget), laid out as the remote was
 * (D548; the owner, 2026-11-26), upright, on its side and on a computer alike, full screen or not
 * (CasteePlaying): the castee's picture of its place where the video would be, with Up next and the skips over
 * it; under it, or beside it on its side, the timeline, the 3×3 pad and the menus' row. Every end of
 * the cast swaps the target back to the video here at the castee's last place, paused alone (as the
 * castee had it, where this tab stopped the cast: D564 §1), playing on in a Watch Together session,
 * with no note and no press asked (D555 §5; useSwapsBackAtTheEnd). The cast moved into a Watch
 * Together part is no end (useCastSession). The castee not heard, the reconnecting sign shows on its
 * picture and nothing takes a press (D555 §6); the server alone ends the cast. The page fills the
 * window under the top bar, scrolling where it does not fit (play-castee.css).
 */
export function CasteePlay(props: {
  readonly castId: number;
  /** The film of the Play page. */
  readonly fileId: number;
  readonly onPlayHere: PlaysHereFrom;
}): JSX.Element | null {
  // Its page hidden, it keeps connecting as when shown, so the castee's controls stay at hand (D482 §3).
  useShowsARemote();
  const sent = useHeldCast(props.castId);
  if (sent === undefined) {
    return null;
  }
  return (
    <section className="castee-play" aria-labelledby="castee-play-sign">
      <CasteePlayOf sent={sent} pageFileId={props.fileId} onPlayHere={props.onPlayHere} />
    </section>
  );
}

/**
 * The page over the cast sent while it lasts; as it ends, nothing, the film played here again or the
 * page gone home where nothing was on (usePlaysHere). The film ended on the castee with nothing next,
 * the page goes above it, the cast going on (useLeavesAtTheCastsEnd); the cast moved on to
 * another episode, the page's address follows it (useAddressFollowsTheCast).
 */
function CasteePlayOf(props: {
  readonly sent: CastSending;
  readonly pageFileId: number;
  readonly onPlayHere: PlaysHereFrom;
}): JSX.Element | null {
  const { pageFileId } = props;
  // Casting is never full screen (the owner, 2026-11-26: "Never offer the fullscreen mode button when
  // casting"): a cast started from the film full screen leaves it, as Ready on always did (D440 §5).
  useLeavesFullScreen();
  const { connection, snapshot, over, casts } = useCastSession(props.sent.castId);
  const episodes = useEpisodesMovedTo();
  const sent = filmOn(props.sent, snapshot, episodes.of);
  const hosted = useHostedPanel();
  const worked = hosted?.snapshot ?? snapshot;
  const stoodRef = useWhereItStood(worked);
  const playHere = usePlaysHere(sent, pageFileId, props.onPlayHere);
  useSwapsBackAtTheEnd(sent.castId, over, {
    stoodRef,
    isInASession: useIsInASession(),
    playHere,
    fileId: sent.fileId,
    isFilmless: holdsNoFilmIn(worked),
  });
  useLeavesAtTheCastsEnd(sent.fileId, pageFileId, episodes.of);
  useAddressFollowsTheCast(sent.fileId, pageFileId, episodes.of);
  if (over !== undefined) {
    return null;
  }
  return (
    <>
      {sent.fileId === 0 ? (
        <div className="castee-play__page">
          <CasteeTop sign="cast.readyOn" receiverName={sent.receiverName} leftMs={undefined} />
        </div>
      ) : (
        <CasteePlaying
          sent={sent}
          cast={{ snapshot, connection }}
          casts={casts}
          hosted={hosted}
          onAround={episodes.note}
        />
      )}
      <TogetherBehindTheRemote hostedSnapshot={hosted?.snapshot} />
    </>
  );
}

/** Whether this tab takes part in a Watch Together session, as its host or a signed-in guest. */
function useIsInASession(): boolean {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useMembership(browserStorage, "viewer") !== undefined;
  return isHosting || isViewing;
}

/**
 * Swaps the target back to the video here, once, as the cast castId ends, however it ends (D555 §5):
 * at the castee's last place, the server's answer to this tab's own Stop first, then where the castee
 * last stood (stoodRef), then where the cast's session stood as it ended, and none known, the film's
 * own start (D549 §3); playing on in a Watch Together session. The person alone, it comes back as the
 * castee had it where this tab's Stop ended the cast (D564 §1: the pad's, the panel's or Chrome's own
 * Stop for a Chromecast), playing where it played and paused where it was paused, and paused at every
 * other end. A cast ended before its castee put the film on in its session (holdsNoFilmIn), as
 * Cancel ends a start (D569 §5), stood nowhere there, and the server's answer, the empty session's
 * 0:00 paused, is no place of the film: it comes back where it stood here as it was cast, playing or
 * paused as the person had it (stoodHereOf; the lead's walk, staging, 2026-11-27: Cancel left it
 * black at 0:00). Only this tab's Stop of a film on the castee is a take-back (isTakenBack): any
 * other end may come when no one was watching. A start the browser refuses is the player's, as at any film's start
 * (start-refused.ts).
 */
function useSwapsBackAtTheEnd(
  castId: number,
  over: CastEnd | undefined,
  ways: {
    readonly stoodRef: RefObject<ReopenAt | undefined>;
    readonly isInASession: boolean;
    readonly playHere: PlaysHereFrom;
    /** The cast's film, where it stood here as it was cast. */
    readonly fileId: number;
    /** Whether the session the castee is commanded in holds no film yet (holdsNoFilmIn). */
    readonly isFilmless: boolean;
  },
): void {
  const { stoodRef } = ways;
  const waysRef = useLatest(ways);
  const hasSwappedRef = useRef(false);
  useEffect(() => {
    void takeEndAnswerOf(castId); // an answer to a Stop asked before this page was shown is not its own
  }, [castId]);
  useEffect(() => {
    if (over === undefined || hasSwappedRef.current) {
      return;
    }
    hasSwappedRef.current = true;
    const isStoppedHere = endAskedOf(castId) === "stopped";
    const answered = takeEndAnswerOf(castId) ?? Promise.resolve(undefined);
    void answered.then((ended) => {
      const { isFilmless, fileId } = waysRef.current;
      const from = isFilmless ? stoodHereOf(fileId) : (ended ?? stoodRef.current ?? over.stood);
      const isPausedAlone = isStoppedHere ? (from?.isPaused ?? true) : true;
      // This tab's Stop of a film the castee played takes it back: its person was watching it there
      // until now, and plays on as a restart in the middle of play (the owner, 2026-12-07, D633).
      const isPaused = !waysRef.current.isInASession && isPausedAlone;
      const isTakenBack = isStoppedHere && !isFilmless;
      waysRef.current.playHere(...playedHereAt(from, { isPaused, isTakenBack }));
    });
  }, [castId, over, stoodRef, waysRef]);
}

/**
 * The film played here from at, paused there where isPaused, said to be taken back only where it is
 * (isTakenBack), as PlaysHereFrom takes it.
 */
function playedHereAt(
  at: ReopenAt | undefined,
  how: { readonly isPaused: boolean; readonly isTakenBack: boolean },
): Parameters<PlaysHereFrom> {
  const atMs = at?.positionMs;
  return how.isTakenBack ? [atMs, how.isPaused, true] : [atMs, how.isPaused];
}

/** Where this tab played fileId as it was cast, and whether paused there; undefined where unknown. */
function stoodHereOf(fileId: number): ReopenAt | undefined {
  const positionMs = positionPlayedHere(fileId);
  return positionMs === undefined ? undefined : { positionMs, isPaused: isPausedHere(fileId) };
}

/** The castee's stage holds no video: its presses, keys and commands go to the castee, its target. */
const noVideo: RefObject<HTMLVideoElement | null> = { current: null };

/**
 * What plays after the cast's film and before it, read once for ⏮, ⏭ and Up next (D477 §2), told to
 * onAround as it is read.
 */
function useAroundTold(
  fileId: number,
  onAround: (around: AroundFile) => void,
): AroundFile | undefined {
  const around = useAroundFile(fileId, true);
  useEffect(() => {
    if (around !== undefined) {
      onAround(around);
    }
  }, [around, onAround]);
  return around;
}

/**
 * Works the Play page's keys and commands on the castee as on the video (D555 §8), the stage the
 * returned ref holds its picture: nothing taken while it is not heard (D555 §6).
 */
function useCasteeCommands(target: PlaybackTarget): RefObject<HTMLDivElement | null> {
  const stageRef = useRef<HTMLDivElement>(null);
  useStageCommands(useStageNow({ videoRef: noVideo, pictureRef: stageRef }, target));
  return stageRef;
}

/**
 * The pad's volume over the castee's level: "awaited" while the castee has said no sound at all,
 * the row drawn waiting (RemotePad), then its moves, or none where it says it has no level.
 */
function casteeSoundMovesOf(
  target: CasteeTarget,
  onShown: () => void,
): RemoteSoundMoves | "awaited" | undefined {
  return target.sound === undefined && target.choices.playback?.sound === undefined
    ? "awaited"
    : remoteSoundMovesOf(target.sound, onShown);
}

/**
 * The page while a film plays on the castee, the remote's layout (D548 §1; the owner, 2026-11-26:
 * "the remote-control looking layout (3x3 pad). That should be the layout for portrait and
 * landscape mode when casting"): the bar, the way up and under it "On: ‹TV›" with when the film ends;
 * the offer area, the castee's scrub-bar picture of its place (RemotePicture) with Up next or a skip over it (RemoteOffers)
 * and in its centre the reconnecting sign while the castee is not heard, the castee's wait for a
 * press on its own remote while it holds the cast for one (D564 §2), else the volume a moment after
 * the pad set it; the timeline, the time under it; the pad (RemotePad), its volume the castee's
 * film's level; the menus' row at the end, with no ⤢: casting is never full screen (the owner,
 * 2026-11-26: "Never offer the fullscreen mode button when casting"), and a browser's own full screen
 * shows this same page. One column upright, two on its side or a computer's wide window
 * (play-castee.css). The castee is the target (D555 §8); its session the one it is commanded in, the
 * hosted session's while this tab hosts Watch Together (D364 §11), its sound and choices the cast's.
 * While the castee is not heard, nothing takes a press (D555 §6); through the cast's start, from the
 * choice of the TV until its first picture, only Cancel and the volume do (D569 §2, castee-start.tsx). The page is the player's own
 * controls for the castee's stage (usePlayersControls), so Space and M are the player's on it.
 */
function CasteePlaying(props: {
  readonly sent: CastOn;
  readonly cast: WorkedSession;
  readonly casts: Resource<readonly Cast[]>;
  readonly hosted: WorkedSession | undefined;
  readonly onAround: (around: AroundFile) => void;
}): JSX.Element {
  const { sent, hosted, onAround } = props;
  const isHeard = useReceiverHeard(sent, props.cast.snapshot);
  const target = useCasteeTarget({ worked: hosted ?? props.cast, cast: props.cast, sent, isHeard });
  const around = useAroundTold(sent.fileId, onAround);
  const moves = useRemoteMoves(sent, around);
  const title = useRemoteTitle(props.casts, sent);
  const start = useCasteeStart(target, isHeard, props.cast.snapshot); // D569 §2
  // The keys wait through the start as its buttons do (D569 §2): a TV loading may already say a place.
  const stageRef = useCasteeCommands(start.isDisabled ? { ...target, isReady: false } : target);
  const pageRef = useRef<HTMLDivElement>(null);
  usePlayersControls(pageRef, stageRef);
  const volume = useVolumeShown();
  useShowsACasteesVolume(target.sound, volume.show);
  const shown = useControlsShown(isOnTelevision(), moves);
  return (
    <CasteeContexts fileId={sent.fileId} upward={title.upward}>
      <div ref={pageRef} className="castee-play__page" data-player-controls="">
        <CasteeTop sign="cast.on" receiverName={sent.receiverName} leftMs={leftMsOf(target)} />
        <CasteeStage
          stageRef={stageRef}
          sent={sent}
          target={target}
          upNext={around?.upNext}
          art={title.art}
          centre={
            <CasteeCentre
              sent={sent}
              shown={start}
              isServerLost={isServerLostIn([props.cast, hosted])}
            >
              <VolumeShown sound={target.sound} isShown={volume.isShown} />
            </CasteeCentre>
          }
        />
        <PadTimeline source={target} isDisabled={start.isDisabled} hasArrowsAsCommands={false} />
        <RemotePad
          source={target}
          moves={moves}
          shown={shown}
          sound={casteeSoundMovesOf(target, volume.show)}
          isDisabled={start.isDisabled}
          {...start.pad}
        />
        <PadMenus
          menus={
            <RemoteButtons isDisabled={start.isDisabled}>
              <TargetMenus target={target} />
            </RemoteButtons>
          }
        />
      </div>
    </CasteeContexts>
  );
}

/**
 * The page's way up, and the film's scrub-bar pictures (scrub-pictures.tsx), read once for the page:
 * the stage's picture and the timeline's (D571 §1), loaded at once, as the film plays on the
 * television, not here.
 */
function CasteeContexts(props: {
  readonly fileId: number;
  readonly upward: ContextType<typeof PlayUpwardContext>;
  readonly children: ReactNode;
}): JSX.Element {
  const pictures = useScrubPictures(props.fileId, "elsewhere");
  return (
    <PlayUpwardContext value={props.upward}>
      <ScrubPicturesContext value={pictures}>{props.children}</ScrubPicturesContext>
    </PlayUpwardContext>
  );
}

/**
 * The castee page's bar: the way up, and directly under it when the film ends (the owner, 2026-11-26:
 * "The "Ends" line ... should be under the backlink at the top"), its sign after it on its line; the
 * same bar before a film plays there, with no end to say.
 */
function CasteeTop(props: {
  /** Its sign's words: "On: ‹TV›" while a film plays there, "Ready on ‹TV›" before one does. */
  readonly sign: "cast.on" | "cast.readyOn";
  readonly receiverName: string;
  readonly leftMs: number | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="castee-play__top" data-focus-container="">
      <div className="castee-play__heading">
        <OverlayUp />
      </div>
      <div className="castee-play__where">
        <EndsAt leftMs={props.leftMs} isShown />
        <h2 id="castee-play-sign" className="castee-play__sign">
          {t(props.sign, { name: props.receiverName })}
        </h2>
      </div>
    </div>
  );
}

/**
 * The offer area (D548 §2): where the video would be, the castee's scrub-bar picture where it says it stands
 * (RemotePicture), 16:9 and as large as its cell lets it, with Up next or a skip over it
 * (RemoteOffers) and its centre's one sign (centre).
 */
function CasteeStage(props: {
  /** The stage itself, the castee's picture to the player's keys and commands (PlayerStage). */
  readonly stageRef: RefObject<HTMLDivElement | null>;
  readonly sent: CastSending;
  readonly target: PlaybackTarget;
  readonly upNext: UpNext | undefined;
  readonly art: Parameters<typeof RemotePicture>[0]["art"];
  readonly centre: ReactNode;
}): JSX.Element {
  const { sent, target, stageRef, art, upNext, centre } = props;
  return (
    <div className="castee-play__offer-cell">
      <div ref={stageRef} className="castee-play__stage">
        <div className="castee-play__picture" aria-hidden="true">
          <RemotePicture fileId={sent.fileId} atMs={target.reportedAtMs} art={art} />
        </div>
        <div className="castee-play__offers">
          <RemoteOffers sent={sent} source={target} upNext={upNext} />
        </div>
        {centre}
      </div>
    </div>
  );
}
