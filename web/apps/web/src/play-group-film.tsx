// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";
import {
  PlayItemContext,
  PlayLeavingContext,
  PlayUpwardContext,
  PlayWayBackFilmContext,
} from "./play-upward.ts";
import { useGuestsLeaving } from "./together-guest-held-hooks.ts";
import { useViewerMembership } from "./together-membership.ts";
import type { Membership } from "./together-storage.ts";
import "./together-viewer.css";

import type { CannotKeepUp } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { TellsCannotKeepUp } from "@orpheum/sdk/together-connection-abilities";
import type { PlayerSeen } from "@orpheum/player";

import { use, useMemo, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { FilmParts } from "./film-parts.ts";
import { FilmPlayer } from "./film-player.tsx";
import type { FilmComposition } from "./film-player-hooks.ts";
import { ForTestersContext, ForTestersHome } from "./for-testers.tsx";
import { usePanel } from "./for-testers-panel.ts";
import { useStageFillingFromTheVideo } from "./film-fullscreen.ts";
import { useHasControlsOverThePicture } from "./upright.ts";
import { useShowsAFilm } from "./film-showing.ts";
import { isOnTelevision } from "./input-mode.ts";
import { ownTrackPlaying } from "./ladder-sound.ts";
import { Loaded } from "./loaded.tsx";
import { OverTheFilm, PageControls } from "./page-controls.tsx";
import { PlayerMenusGiven } from "./player-menus-given.tsx";
import { useWhoIsHere } from "./who-is-here.ts";
import { IsGuestContext } from "./play-guest.ts";
import { useFilmInTheBar } from "./play-way-back.ts";
import { SoundOnPill } from "./sound-on-pill.tsx";
import { seekNeededMemory, startNeededMemory } from "./start-needed.ts";
import {
  useGroupFilmPlayback,
  useToldThePlayersLink,
  type GroupFilmShown,
} from "./together-film-session.ts";
import { GuestsCommands, GuestsUpNext } from "./together-guest-controls.tsx";
import { useGuestsKeys, useGuestsMoves } from "./together-guest-controls-hooks.ts";
import { GuestTracksProvider } from "./together-guest-tracks.tsx";
import { useGuestSound } from "./together-sound.ts";
import { viewersStartOf, viewersStartPlace } from "./together-start.ts";
import { membershipHeaders } from "./together-storage.ts";
import { useFollowing, type Following } from "./together-viewer-following.ts";
import { creditsStartOf } from "@orpheum/sdk/up-next-lead";
import { segmentsOf, SegmentsContext } from "./segments.tsx";
import { SkipOrUpNext } from "./up-next.tsx";
import type { OfferPlace } from "./offer-place.ts";
import { CommandRightsContext } from "./video-target.ts";
import type { PlaybackDecision } from "./watching.ts";
import { monotonicMs, useToldCannotKeepUp } from "./use-together.ts";
import {
  useKeptGuestFilm,
  type GuestFilm,
  useSessionsWayBackFilm,
  useGuestFilm,
  GuestFilmContext,
} from "./play-group-film-hooks.ts";

// The group's film as a guest's Play page plays it (D384 §2, D555 §8): following the group, its
// sound and subtitles the guest's own (D471), on their own device or a cast's receiver taking their
// part (play-group.tsx's FollowsTheGroupHere).

/**
 * The group's film, asked for afresh each time it changes, playing as the server decided, in the one
 * player every page composes: following the group, with the Play page's controls as far as the
 * guest's rights give them (D271 §4, D555 §8), Tap for sound over it, its play reported by the
 * membership, its sound and subtitles the guest's own (D471, IsGuestContext). A guest may not ask
 * why the host's file cannot be read: the player's own words are told. Its playback is its playback
 * session's (useGroupFilmPlayback), asked for again as the guest keeps a sound that needs one of its
 * own (D598 §2), each ask starting a point ahead of a playing group, or where a paused one is
 * (viewersStartOf, D628 §4).
 */
export function GroupFilm(props: GroupFilmOf): JSX.Element {
  const keeper = useGuestSound();
  const { connection } = props.following;
  const playback = useGroupFilmPlayback({
    credential: props.credential,
    keptVideo: props.keptVideo,
    sound: keeper,
    // Ahead of a playing group by what this device's last starts needed (D631 §3), waiting there no
    // longer than its last seeks needed (D802).
    startOf: () =>
      viewersStartOf(connection.snapshot(), monotonicMs(), {
        startMs: startNeededMemory().recall(),
        seekMs: seekNeededMemory().recall(),
      }),
    movedTo: (mediaToken, offer) => ({
      mediaToken,
      offer,
      positionMs: connection.snapshot().group?.positionMs ?? 0,
      audioTrackIndex: ownTrackPlaying(props.keptVideo),
    }),
  });
  const sound = useMemo(
    () => ({ keeper, onKept: playback.chooseSound }),
    [keeper, playback.chooseSound],
  );
  // An update waits while the film shows, and reloads the page as soon as it stops.
  useShowsAFilm();
  return (
    <Loaded
      resource={playback.shown}
      render={(shown) => (
        <GroupFilmPlays
          key={shown.decision.mediaToken}
          {...props}
          shown={shown}
          sound={sound}
          player={playback.player}
          askAgain={playback.askAgain}
        />
      )}
    />
  );
}

/** What the group's film plays for: the session's video, the film and the membership. */
export interface GroupFilmOf {
  readonly keptVideo: HTMLVideoElement;
  readonly isVoiceWaiting: boolean;
  readonly fileId: number;
  readonly credential: string;
  readonly following: Following;
  /** Whether a cast's receiver plays it, taking the guest's part (FollowsTheGroupHere). */
  readonly isOnAReceiver?: boolean | undefined;
}

/** One playback of the group's film, as its session attached it (GroupFilm), in the guest's page. */
function GroupFilmPlays(
  props: GroupFilmOf & {
    readonly shown: GroupFilmShown;
    readonly sound: GuestFilm["sound"];
    readonly player: PlayerSeen;
    readonly askAgain: GuestFilm["askAgain"];
  },
): JSX.Element {
  const { connection } = props.following;
  const { decision, start, moved } = props.shown;
  const headers = useMemo(() => membershipHeaders(props.credential), [props.credential]);
  const composition = guestsComposition(props.keptVideo);
  const place = viewersStartPlace(start, decision.resumePositionMs);
  const { aheadStartPositionMs } = place;
  // Its skips' and its Up next's (GuestsOffers); a commercial is skipped by the host's alone, which
  // the guest's follows.
  const segments = useMemo(() => segmentsOf(decision.segments), [decision.segments]);
  const { keptVideo, fileId, following, isVoiceWaiting, player, sound, isOnAReceiver, askAgain } =
    props;
  const film = useKeptGuestFilm({
    isOnAReceiver,
    keptVideo,
    fileId,
    following,
    isVoiceWaiting,
    decision,
    aheadStartPositionMs,
    headers,
    player,
    sound,
    askAgain,
  });
  return (
    <GuestFilmContext value={film}>
      <GuestsPage decision={decision} fileId={fileId} isOnAReceiver={isOnAReceiver === true}>
        <GuestsCommands
          connection={connection}
          fileId={props.fileId}
          headers={headers}
          creditsStartMs={creditsStartOf(decision.segments ?? [])}
        >
          <SegmentsContext value={segments}>
            <FilmPlayer
              decision={decision}
              moved={moved}
              ladderStartPositionMs={place.ladderStartPositionMs}
              composition={composition}
            />
          </SegmentsContext>
        </GuestsCommands>
      </GuestsPage>
    </GuestFilmContext>
  );
}

/**
 * The guest's player, composed as the Play page's (D555 §8): its own controls, never the browser's
 * (D369 §2), following the group. AirPlay is offered whatever the guest's rights give, signed in or
 * by link (D520 §2): the server refuses each control their rights do not give, and the page puts its
 * player back where the group is when the AirPlay device's remote moves it without the right.
 */
function guestsComposition(keptVideo: HTMLVideoElement): FilmComposition {
  return {
    hasControls: false,
    isAutoPlay: false,
    askAbout: undefined,
    over: FollowingGroup,
    under: UnderTheGuestsFilm,
    around: GuestsTracks,
    keptVideo,
    isOfferedToAirPlay: true,
  };
}

/**
 * The guest's page: no name over its player, as the own Play page draws none off a television (P4;
 * ui-duplicates-audit-2026-12-23.md), the page's heading said and not shown, a receiver's name
 * above its picture; its sound and subtitles the guest's own (IsGuestContext), and
 * its menus drawn (the owner, 2026-11-26: "put in their relative submenus") as the page's own, with no
 * page above it and so no Up (PlayUpwardContext), unless a cast's receiver takes the guest's part,
 * whose remote holds its choices (D407 §12): a receiver's page has no upward. Full screen's way back
 * names the film as the session names it (PlayWayBackFilmContext, P9), a guest by link reading no
 * title, and asks before the guest leaves (GuestsWayOut).
 */
function GuestsPage(props: {
  /** The playback's, by which the page names its film. */
  readonly decision: PlaybackDecision;
  /** The group's file: the guest's bar holds it as it plays, staying after they leave (D787 §6). */
  readonly fileId: number;
  readonly isOnAReceiver: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { isOnAReceiver } = props;
  const film = useSessionsWayBackFilm(useGuestFilm().following.connection);
  const { titleName } = props.decision;
  const upward = useMemo(
    () => (isOnAReceiver ? undefined : { crumbs: [], here: titleName ?? "" }),
    [isOnAReceiver, titleName],
  );
  useFilmInTheBar({ fileId: props.fileId, itemId: props.decision.plays?.itemId }, upward, {
    isPlayedHere: true,
  });
  const panel = usePanel("for-testers");
  // A receiver, a television, keeps the film's name above its picture, as the own Play page does on
  // one (play-up.tsx's PlayBack).
  const name =
    isOnAReceiver && titleName !== undefined ? (
      <p className="together-viewer__title">{titleName}</p>
    ) : null;
  return (
    <IsGuestContext value={true}>
      {name}
      <PlayUpwardContext value={upward}>
        {/* The notes for testing in ⚙'s For testers, as the Play page's own player keeps them
            (play.tsx's PlayArea), none under the film; a receiver's in place (D774 §7). */}
        <PlayItemContext value={props.decision.plays?.itemId}>
          <PlayWayBackFilmContext value={film}>
            <GuestsWayOut>
              <ForTestersContext value={isOnAReceiver ? undefined : panel}>
                {props.children}
                <ForTestersHome />
              </ForTestersContext>
            </GuestsWayOut>
          </PlayWayBackFilmContext>
        </PlayItemContext>
      </PlayUpwardContext>
    </IsGuestContext>
  );
}

/** Gives children the guest's leaving (PlayLeavingContext), where this browser keeps their membership. */
function GuestsWayOut(props: { readonly children: ReactNode }): ReactNode {
  const membership = useViewerMembership();
  return membership === undefined ? (
    props.children
  ) : (
    <LeavingGiven membership={membership}>{props.children}</LeavingGiven>
  );
}

function LeavingGiven(props: {
  readonly membership: Membership;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <PlayLeavingContext value={useGuestsLeaving(props.membership)}>
      {props.children}
    </PlayLeavingContext>
  );
}

/**
 * Around the guest's stage: the guest's own tracks and timing, for its menus (GuestTracksProvider),
 * and the menus' ways as the Play page gives them (GuestsMenus), but where a cast's receiver takes the
 * guest's part, whose remote holds its choices (D407 §12).
 */
function GuestsTracks(props: FilmParts & { readonly children: ReactNode }): JSX.Element {
  const film = useGuestFilm();
  return (
    <GuestTracksProvider {...props} {...film}>
      {film.isOnAReceiver === true ? (
        props.children
      ) : (
        <GuestsMenus videoRef={props.videoRef} isOnLadder={props.ladder !== undefined}>
          {props.children}
        </GuestsMenus>
      )}
    </GuestTracksProvider>
  );
}

/**
 * ⚙ and the Debug drawer's player tools on a guest's page, given as the Play page gives them
 * (PlayerMenusGiven; D754 §6): Data saver, For testers, and How it plays to every guest; Find
 * subtitles, asked by the membership over the group's film and asking for it again once one is
 * fetched, and Report a problem to a guest signed in, a fetch and a report being kept as a person's;
 * no original file nor bare player, which would leave the group's film.
 */
function GuestsMenus(props: {
  readonly videoRef: FilmParts["videoRef"];
  readonly isOnLadder: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { fileId, decision, headers, askAgain } = useGuestFilm();
  const isSignedIn = useWhoIsHere() === "signedIn";
  const ways = useMemo(
    () => ({
      fileId,
      playbackId: decision.playbackId,
      soundOffsetMs: decision.soundOffsetMs,
      // The file's timing too, which the Sound menu shows an admin alone (D754 §3).
      fileSoundOffsetMs: decision.fileSoundOffsetMs,
      fileBitRateKbps: decision.fileBitRateKbps,
      headers,
      onSubtitleFetched: isSignedIn
        ? () => {
            askAgain("subtitleFetched");
          }
        : undefined,
      isReportOffered: isSignedIn,
    }),
    [fileId, decision, headers, askAgain, isSignedIn],
  );
  return (
    <PlayerMenusGiven ways={ways} videoRef={props.videoRef} isOnLadder={props.isOnLadder}>
      {props.children}
    </PlayerMenusGiven>
  );
}

/**
 * Under the guest's film: its player told its playback session, which reports its play by the
 * membership (useGroupFilmPlayback; D191 §2), on a ladder too, there with its word that its lowest
 * cannot keep up (D247 §8). Its sound, subtitles and timing are its menus' (GuestsTracks), none under
 * the film (the owner, 2026-11-26).
 */
function GuestStalls(props: FilmParts): JSX.Element {
  const film = useGuestFilm();
  const { ladder } = props;
  return (
    <>
      <ToldTheSession {...props} player={film.player} />
      {ladder === undefined ? null : (
        <TellsCannotKeepUp
          connection={film.following.connection}
          cannotKeepUp={ladder.cannotKeepUp}
        />
      )}
    </>
  );
}

/**
 * The guest's player as its playback session reads it: its link's speed, and whether it failed, a
 * failed player's page reporting no stall (D533 §3).
 */
function ToldTheSession(
  props: Pick<FilmParts, "readLinkKbps" | "failure"> & { readonly player: PlayerSeen },
): null {
  useToldThePlayersLink(props.player, props.readLinkKbps, props.failure);
  return null;
}

/**
 * Over the guest's film: the video following the group, Tap for sound, and the Play page's own
 * overlay (OverTheFilm, D555 §8) on its side, full screen and on a computer, drawing only the
 * controls the guest's link gives (CommandRightsContext, D555 §10): play and pause, the steps and
 * the timeline's seeks where it may, and the skips with them (GuestsOffers), ⏮ and ⏭ and Up next where it may put on the episode before or
 * after (D471 §2, §3), full screen and the sound always; where it gives no play and pause, under the
 * overlay's way up and coming and going with it, a line saying the host controls the film
 * (HostControlsLine, D774 §7). Upright, the same controls and the line lie under the picture
 * (UnderTheGuestsFilm). The stage fills the window only in full screen, under the guest's
 * top bar out of it (D555 §9).
 */
function FollowingGroup(props: FilmParts): JSX.Element {
  const film = useGuestFilm();
  const { isVoiceWaiting, keptVideo } = film;
  const muted = useFollowing(props.videoRef, film);
  const isTv = isOnTelevision();
  useStageFillingFromTheVideo(props.videoRef, isTv);
  const { canPlayPause } = use(CommandRightsContext);
  const moves = useGuestsMoves();
  useGuestsKeys(keptVideo, moves);
  const hostControls = useHostControlsLine();
  return (
    <>
      {muted.isMuted || isVoiceWaiting ? (
        <SoundOnPill isForVoices={isVoiceWaiting} onPress={muted.turnSoundOn} />
      ) : null}
      <OverTheFilm
        {...props}
        offer={GuestsOffers}
        moves={moves}
        shouldOpenFullScreen={isTv}
        hasPressesOnTheFilm={!isTv && canPlayPause}
        note={hostControls}
      />
    </>
  );
}

/**
 * The guest's offers over the film, one at a time as the host's own (SkipOrUpNext): Skip intro,
 * recap, preview or credits where their link gives seeking, whose press seeks the group as their
 * timeline's does, the follower sending their seek (D471 §1: a guest is offered only what their
 * rights allow), none on a cast's receiver, whose presses are Take back control's; and Up next where
 * it puts on the episode after (GuestsUpNext), which takes Skip credits' place where it is offered.
 */
function GuestsOffers(props: FilmParts & OfferPlace): JSX.Element {
  const { canSeek } = use(CommandRightsContext);
  const { isOnAReceiver } = useGuestFilm();
  const isUpNextOffered = useGuestsMoves()?.next !== undefined;
  return (
    <SkipOrUpNext
      {...props}
      isSkipHere={canSeek && isOnAReceiver !== true}
      isCreditsLeftToUpNext={isUpNextOffered}
      upNext={GuestsUpNext}
    />
  );
}

/**
 * Under the guest's film: the Play page's bar on a device held upright out of full screen
 * (PageControls, D555 §8), with what the guest's link gives and, with it, the line saying the host
 * controls the film (HostControlsLine, D774 §7), which the overlay draws where the bar is not; then
 * its stalls and its own tracks.
 */
function UnderTheGuestsFilm(props: FilmParts): JSX.Element {
  const moves = useGuestsMoves();
  const isOver = useHasControlsOverThePicture();
  const hostControls = useHostControlsLine();
  return (
    <>
      <PageControls {...props} moves={moves} />
      {isOver ? null : hostControls}
      <GuestStalls {...props} />
    </>
  );
}

/**
 * The line saying the host controls the film for everyone, where the guest's link gives no play and
 * pause (D774 §7), drawn with the player's controls: in the overlay (FollowingGroup) and in the bar
 * under the picture (UnderTheGuestsFilm). Never on a cast's receiver, whose remote is the sender's.
 */
function useHostControlsLine(): ReactNode {
  const { t } = useTranslation();
  const { canPlayPause } = use(CommandRightsContext);
  const { isOnAReceiver } = useGuestFilm();
  return canPlayPause || isOnAReceiver === true ? null : (
    <p className="together-viewer__host-controls">{t("together.hostControls")}</p>
  );
}

/** A ladder's word that even its lowest quality cannot keep up, told the group (D247 §8). */
function TellsCannotKeepUp(props: {
  readonly connection: TogetherConnection & TellsCannotKeepUp;
  readonly cannotKeepUp: CannotKeepUp | undefined;
}): null {
  useToldCannotKeepUp(props.connection, props.cannotKeepUp);
  return null;
}
