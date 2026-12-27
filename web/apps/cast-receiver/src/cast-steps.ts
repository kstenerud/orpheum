// SPDX-License-Identifier: MPL-2.0

import type { OwnAskCause } from "@orpheum/player";
import type { CastToReceive } from "@orpheum/sdk/live-messages";
import type { LeftFor } from "@orpheum/sdk/playback-request";
import type { GroupView } from "@orpheum/sdk/together";

// What the receiver decides from what it is handed and what its session says, apart from the
// device that carries it out (device.ts).

/**
 * What the receiver does to have the session's film on its player: the group's film loaded at where
 * the group stands now, or none stopped. Playing, pausing and seeking along are the SDK's follower's
 * (followGroup), as on the Play page and a browser receiver (D555 §3).
 */
export type FilmStep =
  | {
      readonly step: "load";
      readonly fileId: number;
      /** The title it plays as, the group's (B0 question 20). */
      readonly itemId?: number | undefined;
      readonly positionMs: number;
    }
  | { readonly step: "stop" };

/**
 * The group the receiver follows: none while it has not yet been on handed's film since the hand,
 * the film the receiver itself puts on the session (putOnCommands), until when the group's own film,
 * or none, is no step. Once the group has had it on, every film the group puts on is followed: a
 * guest's cast is handed the film it started on and the core leaves it so as the session moves on,
 * its castee following the session itself (the together hub's castsMoveAlong); the Chromecast held on
 * the handed film, playing it on as the host put on another (the owner's walk, 2026-12-27).
 */
export function groupToFollow(
  group: GroupView | undefined,
  handed: { readonly fileId: number; readonly wasGroupOnIt: boolean },
): GroupView | undefined {
  const isHeld = handed.fileId !== 0 && !handed.wasGroupOnIt && group?.fileId !== handed.fileId;
  return isHeld ? undefined : group;
}

/**
 * The step that has the receiver's player, playing playingFileId (0 for none), on the group's film,
 * expectedMs being where the group stands now: its film loaded at that position, or none stopped;
 * nothing where it plays the group's film already, or before it is told the group.
 */
export function filmToFollow(
  group: GroupView | undefined,
  expectedMs: number | undefined,
  playingFileId: number,
): FilmStep | undefined {
  if (group === undefined || group.fileId === playingFileId) {
    return undefined;
  }
  if (group.fileId === 0) {
    return { step: "stop" };
  }
  const positionMs = Math.max(0, expectedMs ?? group.positionMs);
  return { step: "load", fileId: group.fileId, itemId: group.itemId, positionMs };
}

/**
 * What a cast handed to the receiver asks of it, taken being the cast it plays in, the session it
 * plays it in, that session's credential, and the film that cast last handed it: a new cast taken;
 * the same cast moved to another session, joined (its person started, joined or left a Watch
 * Together session, and the cast went with them, D555 §7: a receiver staying in the session it left
 * is silent in the new one, and its cast ends as gone); the same cast's film changed, put on (the
 * person played another on the sender, D364 §3, or nothing, ready for the next, §5); or nothing, the
 * same cast, session and film handed again as the connection came back. A move is told by the session
 * the core names; the core keeps the credential while the cast stays in its session, but makes a new
 * one too where it no longer admits the last, so a new one alone is no move (the Chromecast on
 * production, v0.8.26, went black and loaded its film again at every hand). From a core that names no
 * session, by the credential.
 */
export function handedWhat(
  handed: Pick<CastToReceive, "castId" | "fileId" | "membershipCredential" | "sessionId">,
  taken: {
    readonly castId: number | undefined;
    readonly credential: string;
    readonly sessionId?: number | undefined;
    readonly fileId: number;
  },
): "take" | "join" | "putOn" | "same" {
  if (handed.castId !== taken.castId) {
    return "take";
  }
  const isMoved =
    handed.sessionId === undefined || taken.sessionId === undefined
      ? handed.membershipCredential !== taken.credential
      : handed.sessionId !== taken.sessionId;
  if (isMoved) {
    return "join";
  }
  return handed.fileId === taken.fileId ? "same" : "putOn";
}

/**
 * Why the receiver asks for a film, and where: a cast handed or followed at its sender's place is a
 * place picked, taken over from the sender (castOver), asked at that place; one with no place is a
 * resume where the person left it (playPage). The session asks the start window by the cause, as a
 * person's start does (D633, playback-assembled-once.md B7).
 */
export function castStartOf(positionMs: number | undefined): {
  readonly cause: OwnAskCause;
  readonly startPositionMs?: number;
} {
  return positionMs === undefined
    ? { cause: "playPage" }
    : { cause: "castOver", startPositionMs: positionMs };
}

/**
 * Why the receiver lets go of the playback its film plays as (D309 §7), nextFileId being the film it
 * goes on to, 0 for none: replaced where it plays another, or the same again as another playback, as
 * the web app's Watching lets go of one, its runs stopped at once; left where it plays nothing, as
 * the Play page lets go of its own as it goes, its runs finishing what it keeps ahead.
 */
export function leftForNext(nextFileId: number): LeftFor {
  return nextFileId === 0 ? "left" : "replaced";
}
