// SPDX-License-Identifier: MPL-2.0

import { PlayUpwardContext } from "./play-upward.ts";
import type { SequenceMoves } from "./player-control.ts";
import "./cast.css";
import "./play-castee.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import { use, useRef, type ContextType, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useReceiverHeard } from "./cast-remote-heard.ts";
import { RemoteOffers, RemotePicture } from "./cast-remote-offer.tsx";
import type { Cast } from "./cast.ts";
import { filmOn, useHostedPanel, useRemoteTitle, type CastOn } from "./castee-film.tsx";
import {
  isServerLostIn,
  RemoteButtons,
  useEpisodesMovedTo,
  useHeldCast,
  usePlaysHere,
} from "./castee-session.tsx";
import { useRemoteMoves } from "./cast-remote-moves.ts";
import {
  useCastSession,
  useSwapsBackAtTheEnd,
  useTellsOfVersionStop,
  useWhereItStood,
  type PlaysHereFrom,
} from "./castee-cast-end.ts";
import {
  useAddressFollowsTheCast,
  useAroundTold,
  useLeavesAtTheCastsEnd,
} from "./castee-moves-followed.ts";
import { CasteeCentre } from "./castee-start.tsx";
import { useDeviceFilmPlayed } from "./device-film-played.ts";
import { useHoldsRemote } from "./session-store.ts";
import { useCasteeStart } from "./castee-starting.ts";
import {
  holdsNoFilmIn,
  useCasteeTarget,
  type CasteeTarget,
  type WorkedSession,
} from "./castee-target.ts";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import { useLeavesFullScreen } from "./film-fullscreen.ts";
import { useShowsARemote } from "./hidden-need.ts";
import { isOnTelevision } from "./input-mode.ts";
import { VolumeShown } from "./over-the-picture.tsx";
import { OverlayBack } from "./play-up.tsx";
import { parentOf } from "./upward.ts";
import { useLeavesForThePageAbove } from "./up-next.tsx";
import type { PlaybackTarget } from "./playback-target.ts";
import { useStageCommands, usePlayersControls } from "./player-commands.ts";
import { useStageNow } from "./overlay-stage.ts";
import type { Control } from "./control-set.ts";
import { useControlSet } from "./control-set-here.ts";
import { PhonePlayer } from "./phone-player.tsx";
import { remoteSoundMovesOf, type RemoteSoundMoves } from "./remote-pad.tsx";
import { TargetMenus } from "./target-menus.tsx";
import { useMembership } from "./together-membership.ts";
import { TogetherBehindTheRemote } from "./together-on-the-remote.tsx";
import type { AroundFile, UpNext } from "./around-file.ts";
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
  const { castId } = props;
  // Its end waits for this page's word on where the film goes (the session store's output).
  useHoldsRemote(castId);
  const sent = useHeldCast(castId);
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
  useTellsOfVersionStop(sent.castId, over);
  useSwapsBackAtTheEnd(sent.castId, over, {
    stoodRef,
    isInASession: useIsInASession(),
    playHere,
    fileId: sent.fileId,
    isFilmless: holdsNoFilmIn(worked),
  });
  useLeavesAtTheCastsEnd(
    { fileId: sent.fileId, pageFileId, episodeOf: episodes.of },
    useLeavesForThePageAbove(),
  );
  useAddressFollowsTheCast(sent.fileId, pageFileId, episodes.of);
  if (over !== undefined) {
    return null;
  }
  return (
    <>
      {sent.fileId === 0 ? (
        <div className="castee-play__page">
          <CasteeTop sign="cast.readyOn" receiverName={sent.receiverName} />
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
      <TogetherBehindTheRemote />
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
 * The cast's title (useRemoteTitle), put in the bar as this device's film, each episode as the cast
 * moves on, as the player puts its own (D787 §1); not a signed-in guest's, whose bar has the host's
 * (D787 §6).
 */
function useCastTitlePlayed(
  casts: Resource<readonly Cast[]>,
  sent: CastOn,
): ReturnType<typeof useRemoteTitle> {
  const title = useRemoteTitle(casts, sent);
  const isAGuest = useMembership(browserStorage, "viewer") !== undefined;
  useDeviceFilmPlayed(sent.fileId, title.itemId, !isAGuest);
  return title;
}

/**
 * The castee's stage holds no video: its presses, keys and commands go to the castee, its target.
 */
const noVideo: RefObject<HTMLVideoElement | null> = { current: null };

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
 * shows this same page. The phone's player (PhonePlayer, R42), its pad's target the castee: one
 * column upright, two on its side or a computer's wide window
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
  const title = useCastTitlePlayed(props.casts, sent);
  const start = useCasteeStart(target, isHeard, props.cast.snapshot); // D569 §2
  // The keys wait through the start as its buttons do (D569 §2): a TV loading may already say a place.
  const stageRef = useCasteeCommands(start.isDisabled ? { ...target, isReady: false } : target);
  const pageRef = useRef<HTMLDivElement>(null);
  usePlayersControls(pageRef, stageRef);
  const volume = useVolumeShown();
  useShowsACasteesVolume(target.sound, volume.show);
  const pad = useCasteePad(target, moves, volume.show);
  return (
    <CasteeContexts fileId={sent.fileId} upward={title.upward}>
      <PhonePlayer
        className="castee-play__page"
        rootRef={pageRef}
        isFocusContainer={false}
        above={
          <>
            <CasteeSaid receiverName={sent.receiverName} />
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
          </>
        }
        target={target}
        isDisabled={start.isDisabled}
        hasArrowsAsCommands={false}
        pad={{ ...pad, ...start.pad }}
        chips={
          <RemoteButtons isDisabled={start.isDisabled}>
            <TargetMenus target={target} />
          </RemoteButtons>
        }
      />
    </CasteeContexts>
  );
}

/**
 * The castee's pad (R43): its controls, its volume where the TV reports a level, the volume shown
 * a moment as the pad sets it (onShown).
 */
function useCasteePad(
  target: CasteeTarget,
  moves: SequenceMoves | undefined,
  onShown: () => void,
): {
  readonly moves: SequenceMoves | undefined;
  readonly shown: readonly Control[];
  readonly sound: RemoteSoundMoves | "awaited" | undefined;
} {
  const shown = useControlSet({
    source: target,
    isTv: isOnTelevision(),
    moves,
    form: "pad",
    hasLevel: target.sound !== undefined,
  });
  return { moves, shown, sound: casteeSoundMovesOf(target, onShown) };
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
 * While a film plays on the TV, nothing above its picture (P15): the bar has the way back and the
 * film's name, the pill the screen's. The page keeps its heading, the name of what plays (P4), and
 * the section its name, "On: ‹TV›", for a screen reader alone.
 */
function CasteeSaid(props: { readonly receiverName: string }): JSX.Element {
  const { t } = useTranslation();
  const upward = use(PlayUpwardContext);
  const parent = upward === undefined ? undefined : parentOf(upward);
  return (
    <>
      {parent === undefined ? null : <h1 className="castee-play__said">{parent.label}</h1>}
      <h2 id="castee-play-sign" className="castee-play__said">
        {t("cast.on", { name: props.receiverName })}
      </h2>
    </>
  );
}

/**
 * The castee page's bar before a film plays there, the bar of what plays showing none: the way up,
 * and under it its sign, "Ready on ‹TV›".
 */
function CasteeTop(props: {
  readonly sign: "cast.readyOn";
  readonly receiverName: string;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="castee-play__top" data-focus-container="">
      <div className="castee-play__heading">
        <OverlayBack />
      </div>
      <div className="castee-play__where">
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
          <RemotePicture fileId={sent.fileId} positionMs={target.reportedPositionMs} art={art} />
        </div>
        <div className="castee-play__offers">
          <RemoteOffers sent={sent} source={target} upNext={upNext} />
        </div>
        {centre}
      </div>
    </div>
  );
}
