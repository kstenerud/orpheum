// SPDX-License-Identifier: MPL-2.0

import { isPausedAsAsked } from "@orpheum/sdk/playback-interest";
import type { PlaybackPicture } from "@orpheum/sdk/playback-picture";
import type { PlaybackSound } from "@orpheum/sdk/playback-sound";
import { everyRight, type PlaybackReport } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { followGroup } from "@orpheum/sdk/together-follow-group";
import { putOnCommands } from "@orpheum/sdk/together-put-on";
import { otherPlayersOf } from "@orpheum/sdk/together-roster";
import { use, useEffect, useRef } from "react";

import { resumes } from "./router.ts";
import { OpenedAsContext } from "./around-file.ts";
import { controlsBeyondThePageOf, pageThatPausesWhenHidden } from "./handheld.ts";
import { useServices } from "./services.ts";
import { monotonicMs } from "./use-together.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// A player leading its Watch Together session, the host's (together-host.tsx) or a cast's
// receiver's (D88, D371): its film put on for the session, the group following it, and the host's
// page taken to a film another member put on for the group.

/** A player leading its session: the host's in Watch Together, a cast's receiver (D88). */
export interface LeadingPlayer {
  readonly connection: TogetherConnection | undefined;
  /** Whether the connection is welcomed, and so may put the film on. */
  readonly isWelcomed: boolean;
  readonly fileId: number;
  readonly video: VideoElement | null;
  /** Where the film is put on from while the video cannot yet say where it stands. */
  readonly startPositionMs: number;
  /** Where the film is put on from whatever the video says: where a cast's sender stood. */
  readonly putOnPositionMs?: number | undefined;
  /**
   * Whether the first session is told the film waits paused at putOnPositionMs: a cast's sender had it so.
   * "asAsked" is whether the video is paused because it was asked to be (isPausedAsAsked), read as
   * the film is put on and not as the page is drawn: a video's pause is not the drawing's to keep,
   * and one read at the video's arrival, before its start played it, put every session's first film
   * on paused (the React Compiler, which keeps what a drawing works out, 2026-12-09).
   */
  readonly isPutOnPaused?: boolean | "asAsked" | undefined;
  /** How the film is given to the player, which the session is told (D371 §4). */
  readonly delivery?: PlaybackReport["delivery"] | undefined;
  /** How the film sounds now, which the session is told for a cast's remote (sound-panel.ts). */
  readonly readSound?: (() => PlaybackSound | undefined) | undefined;
  /** What the film shows that may be chosen, which the session is told for a cast's remote (picture-panel.ts). */
  readonly readPicture?: (() => PlaybackPicture | undefined) | undefined;
  /** The playback the film plays by, which the session is told for a cast's remote's report (E6). */
  readonly playbackId?: number | undefined;
  /**
   * Whether the session is the device's own (D829): while no other player is in it, its device's
   * unmarked pause and play are its person's (D840 §1). Absent for Watch Together and a receiver.
   */
  readonly isOwnSession?: true | undefined;
  /**
   * Whether the video plays its film on from another session it led on this page, the host's Watch
   * Together session ended here (R25): the film is put on from where the video stands, playing or
   * paused as it is, as for a session led on into later, and not taken up from where the session
   * held it, which is where the page began and paused (staging, 2026-12-27).
   */
  readonly isPlayedOn?: boolean | undefined;
}

/**
 * Leads a session from this player: once welcomed, puts its film on for the session from where the
 * video stands, unless the session plays it already; the session's roster names this player its
 * leader, which plays as it would alone, the group following it, and carries out another device's
 * play, pause and seek as its own press; its own play, pause and seeks are the session's (D371);
 * the film plays at the device's volume as every film on the Play page does (play.tsx; D281 §5).
 */
export function useLeadingPlayer(leading: LeadingPlayer): void {
  const { connection, isWelcomed, fileId, video, startPositionMs, putOnPositionMs, delivery } =
    leading;
  const { readSound, readPicture, isPutOnPaused, playbackId, isOwnSession, isPlayedOn } = leading;
  // The title the film plays as, which the session is told it plays as too (B0 question 20).
  const itemId = use(OpenedAsContext);
  // The session it put its film on for: each it comes to lead, once (a cast's receiver taking its
  // host's part in a Watch Together session started while it played, D364 §11).
  const putOnForRef = useRef<TogetherConnection | undefined>(undefined);
  useEffect(() => {
    if (connection === undefined || !isWelcomed || putOnForRef.current === connection) {
      return;
    }
    const isFirst = putOnForRef.current === undefined;
    putOnForRef.current = connection;
    const film = { fileId, itemId, video, startPositionMs, putOnPositionMs, isPutOnPaused };
    comesToLead(connection, { ...film, isOwnSession, isPlayedOn }, isFirst);
  }, [
    isOwnSession,
    isPlayedOn,
    connection,
    isWelcomed,
    fileId,
    itemId,
    video,
    startPositionMs,
    putOnPositionMs,
    isPutOnPaused,
  ]);
  useEffect(
    () =>
      video === null || connection === undefined
        ? undefined
        : followGroup(video, connection, {
            fileId,
            leads: everyRight,
            monotonicMs,
            page: pageThatPausesWhenHidden(),
            hasControlsBeyondThePage: controlsBeyondThePageOf(video),
            delivery,
            readSound,
            readPicture,
            playbackId,
            isOwnSession,
            hasPlayedAlong: isPlayedOn,
          }),
    [
      connection,
      fileId,
      video,
      delivery,
      readSound,
      readPicture,
      playbackId,
      isOwnSession,
      isPlayedOn,
    ],
  );
}

/**
 * Takes up the film the device's own session holds already as this player comes to it, alone in it
 * and the session not opened to others (D840 §1, D841 §3), paused or playing as this player is
 * opened, its person's (D840 §1). Played by a player gone, a cast's receiver, its cast ended, and
 * opened here paused, as a cast's end alone brings it back (D555 §5), it is not played on by the
 * session's hold (D375 §2). Paused by its person on a Play page they left, and opened again by
 * Play, it plays, as a film opened by Play does (the owner, 2026-12-26: "If I pause a film and then
 * exit to the info page, pressing play there returns to the film paused. It should start it playing
 * again").
 */
function takeUpOwnSessionsFilm(connection: TogetherConnection, isOpenedPaused: boolean): void {
  const snapshot = connection.snapshot();
  const { group } = snapshot;
  if (group === undefined || snapshot.isOpen === true || otherPlayersOf(snapshot).length > 0) {
    return;
  }
  const isPausedByItsPerson = group.state === "paused" && !group.isHeldPlaying;
  if (isOpenedPaused && !isPausedByItsPerson) {
    connection.command({ command: "pause" });
  } else if (!isOpenedPaused && isPausedByItsPerson) {
    connection.command({ command: "play" });
  }
}

/**
 * Puts the leading player's film on for connection, the session it comes to lead, unless the session
 * plays it already, which the first own session takes up (takeUpOwnSessionsFilm); a film played on
 * from the session it led here is led on into from where the video stands, as a later session is,
 * whatever its own session held (R25).
 */
function comesToLead(
  connection: TogetherConnection,
  film: Pick<
    LeadingPlayer,
    | "fileId"
    | "video"
    | "startPositionMs"
    | "putOnPositionMs"
    | "isPutOnPaused"
    | "isOwnSession"
    | "isPlayedOn"
  > & { readonly itemId: number | undefined },
  isFirst: boolean,
): void {
  const isFresh = isFirst && film.isPlayedOn !== true;
  if (connection.snapshot().group?.fileId !== film.fileId || (isFirst && !isFresh)) {
    putOn(connection, film, isFresh);
  } else if (isFresh && film.isOwnSession === true) {
    takeUpOwnSessionsFilm(connection, isPutOnPausedOf(film));
  }
}

/** Whether the first session is told the film waits paused, as LeadingPlayer's isPutOnPaused says. */
function isPutOnPausedOf(film: Pick<LeadingPlayer, "video" | "isPutOnPaused">): boolean {
  return film.isPutOnPaused === "asAsked"
    ? film.video !== null && isPausedAsAsked(film.video)
    : film.isPutOnPaused === true;
}

/**
 * Puts the leading player's film on for the session connection: the first session it leads from
 * putOnPositionMs, else where the video stands, else where the film starts, paused there where
 * isPutOnPaused (a cast started from a film paused, the owner, 2026-11-08: "It should maintain the
 * paused status of the caster"); a session it is led on into later, the same film playing on, from
 * where the video stands, and paused if it is.
 */
function putOn(
  connection: TogetherConnection,
  film: Pick<
    LeadingPlayer,
    "fileId" | "video" | "startPositionMs" | "putOnPositionMs" | "isPutOnPaused"
  > & {
    readonly itemId: number | undefined;
  },
  isFirst: boolean,
): void {
  const { fileId, itemId, video, startPositionMs, putOnPositionMs } = film;
  const standingPositionMs = whereItStandsMs(video);
  const positionMs = isFirst
    ? (putOnPositionMs ?? standingPositionMs ?? startPositionMs)
    : (standingPositionMs ?? putOnPositionMs ?? startPositionMs);
  const isPaused = isFirst ? isPutOnPausedOf(film) : video?.paused === true;
  for (const each of putOnCommands({ fileId, itemId }, positionMs, isPaused)) {
    connection.command(each);
  }
}

/** Where video stands, in ms, once it knows; undefined while there is none or it cannot yet say. */
function whereItStandsMs(video: VideoElement | null): number | undefined {
  const haveMetadata = 1; // HTMLMediaElement.HAVE_METADATA, which a plain page may not define
  return video !== null && video.readyState >= haveMetadata ? video.currentTime * 1000 : undefined;
}

/**
 * Takes the host's page to a film another member put on for the group while it led its own: a
 * guest's next or previous (D471 §2), which is "for everyone". Only a group seen playing this
 * page's film and then another is followed: a page opened on a film the group does not play yet
 * puts its own on (useLeadingPlayer), and a group that stops takes the page nowhere. The host's page
 * stayed on its episode, playing on alone, while its guest watched the next (the owner, staging,
 * 2026-11-26: "only the guest changed videos").
 */
export function useGoesToAFilmPutOnForTheGroup(
  snapshot: TogetherSnapshot | undefined,
  fileId: number,
): void {
  const { navigation } = useServices();
  const groupsFileId = snapshot?.status === "connected" ? (snapshot.group?.fileId ?? 0) : 0;
  const groupsItemId = snapshot?.group?.itemId;
  const hasPlayedOursRef = useRef(false);
  useEffect(() => {
    if (groupsFileId === fileId) {
      hasPlayedOursRef.current = true;
    } else if (groupsFileId !== 0 && hasPlayedOursRef.current) {
      hasPlayedOursRef.current = false;
      navigation.replace({
        screen: "play",
        fileId: groupsFileId,
        start: resumes,
        ...(groupsItemId === undefined ? {} : { itemId: groupsItemId }),
      });
    }
  }, [groupsFileId, groupsItemId, fileId, navigation]);
}
