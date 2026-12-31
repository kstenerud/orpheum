// SPDX-License-Identifier: MPL-2.0

import type { Api } from "./client.ts";
import type { components } from "./gen/api.ts";
import type { PlayableFormats } from "./playable-formats.ts";
import { dataOrThrow } from "./problem.ts";
import { windowAskedFor } from "./start-window.ts";

/** What a player asks the core of a film it is to play: POST /playback's body. */
export type PlaybackAsked = components["schemas"]["StartPlaybackInputBody"];

/** How the core decides a film plays for the player that asked. */
export type PlaybackDecision = components["schemas"]["StartPlaybackOutputBody"];

/**
 * Asks the core how a film plays for this player (D555 §3): the one way the Play page and the
 * Google Cast receiver ask, each saying in asked what it says of itself. Given up as signal aborts:
 * a page left while its ask is unanswered waits on nothing (the owner's Chrome, 2026-12-31).
 */
export async function requestPlayback(
  api: Api,
  asked: PlaybackAsked,
  signal?: AbortSignal,
): Promise<PlaybackDecision> {
  return dataOrThrow(
    await api.POST("/playback", signal === undefined ? { body: asked } : { body: asked, signal }),
  );
}

/** Why a person's own playback is asked for, as POST /playback takes it. */
export type OwnAskCause = NonNullable<PlaybackAsked["cause"]>;

/**
 * What a device's player adds to each own ask, read as it is asked: the web's page counts its starts,
 * says whether its network is limited, so the device's quality for limited networks caps it (D769, D850 §1),
 * having written a quality just chosen first, and its network's kind for the log, and says when its sound through Web Audio plays too late to raise a sound by (D436). A Google Cast
 * receiver adds none.
 */
export type OwnAskExtras = () => Promise<OwnAskAdded>;

/** The fields OwnAskExtras adds to an own ask. */
export type OwnAskAdded = Pick<
  PlaybackAsked,
  "pageStarts" | "isWebAudioLate" | "isNetworkLimited" | "networkKind"
>;

/** A person's own playback of a file, as a player asks for it. */
export interface OwnAsk {
  readonly fileId: number;
  /** The title it plays as, where the player names one (B0 question 20). */
  readonly itemId?: number | undefined;
  readonly cause: OwnAskCause;
  /**
   * Where the person's start is put, in ms of the film, where the player knows the place (a cast
   * handed from where its sender stood); where the core holds the film was left, where none.
   */
  readonly startPositionMs?: number | undefined;
  /** What the player's device adds to each of its asks, where it adds any (OwnAskExtras). */
  readonly extras?: OwnAskExtras | undefined;
}

/**
 * An own ask asked again: why, from where its video stood (the start's point) and the film's length
 * where its video knows it, which its start window is asked by (D633).
 */
export interface AskedAgain {
  readonly cause: OwnAskCause;
  readonly positionMs?: number | undefined;
  readonly durationMs?: number | undefined;
}

/**
 * What an own ask sends (D633, B7): again's cause where given, its own else, and what that cause
 * carries; the start window asked by it, at again's place where given (where a playback asked again
 * stood), else at the ask's own place, else at the core's resume; and what its device adds
 * (OwnAskExtras). The one body of POST /playback, the Play page's and the Google Cast receiver's.
 */
export async function ownPlaybackAsked(
  ask: OwnAsk,
  formats: PlayableFormats,
  again?: AskedAgain,
): Promise<PlaybackAsked> {
  const cause = again?.cause ?? ask.cause;
  const startPositionMs = again?.positionMs ?? ask.startPositionMs;
  const added = await ask.extras?.();
  return {
    fileId: ask.fileId,
    ...(ask.itemId === undefined ? {} : { itemId: ask.itemId }),
    playableFormats: formats,
    cause,
    ...added,
    ...carriedBy(cause),
    // Where around its point a start on a ladder may begin, by what caused it, the core choosing (D633).
    ...windowAskedFor({ cause, startPositionMs, durationMs: again?.durationMs }),
    ...(startPositionMs === undefined ? {} : { startPositionMs: Math.round(startPositionMs) }),
  };
}

/** What an own ask's cause carries of itself. */
function carriedBy(
  cause: OwnAskCause,
): Pick<PlaybackAsked, "hasGivenUpOwnPicture" | "preferredDelivery"> {
  return {
    // Its player gave the film's own picture up, which the core keeps before it decides (D323 §2).
    ...(cause === "ownPictureGivenUp" ? { hasGivenUpOwnPicture: true } : {}),
    // The original chosen, and asked for again once a link short of it carries it (asksForTheOriginal).
    ...(asksForTheOriginal(cause) ? { preferredDelivery: "direct" as const } : {}),
  };
}

/**
 * Whether a playback asked for cause asks for the film's own file: its person chose it, or the link
 * a film waiting for it on its ladder was short of now carries it (the owner, 2026-11-15).
 */
function asksForTheOriginal(cause: OwnAskCause): boolean {
  return cause === "originalChosen" || cause === "linkCarriesOriginal";
}

/**
 * The sound a Watch Together viewer asks for with their playback (D598 §2): the range it is made at
 * and the dialogue boost, theirs alone, each as the server takes it where left out.
 */
export type ViewersSound = Pick<
  components["schemas"]["ViewerPlaybackInputBody"],
  "soundRangeMode" | "isDialogueBoostOn"
>;

/**
 * Where a Watch Together viewer's start asks to begin (D628 §4): a point, and how far behind and
 * ahead of it the core may begin it, on a chunk's start; the core answers the place it chose.
 */
export type ViewersStartAsked = Pick<
  components["schemas"]["ViewerPlaybackInputBody"],
  "startPointMs" | "startBehindMs" | "startAheadMs"
>;

/**
 * Asks how the film a Watch Together session has on plays for a viewer, by their membership's
 * credential (D246 §3): the same decision as POST /playback, its sound made as the viewer's sound
 * asked with the formats says, else as the film is, and starting where its start asked, else where
 * the core holds it was left. The one way a guest's page and a Chromecast taking a guest's part ask (D555 §3, D518 §1).
 */
export async function requestTogetherPlayback(
  api: Api,
  credential: string,
  asked:
    | PlayableFormats
    | ({ readonly playableFormats: PlayableFormats } & ViewersSound & ViewersStartAsked),
): Promise<PlaybackDecision> {
  const body = "playableFormats" in asked ? asked : { playableFormats: asked };
  return dataOrThrow(
    await api.POST("/together/playback", {
      headers: { authorization: `Bearer ${credential}` },
      body,
    }),
  );
}

/** Why a player let go of its playback (D309 §7): it left its page, or went on to another film. */
export type LeftFor = "left" | "replaced";

/**
 * Lets go of the playback mediaToken names, saying why (D258 §2, D309 §7): the one way the web app
 * and the Google Cast receiver let one go. A leave that fails costs only what the server keeps for
 * the playback until it idles out.
 */
export function leavePlayback(api: Api, mediaToken: string, reason: LeftFor): void {
  api
    .DELETE("/playback/{token}", { params: { path: { token: mediaToken }, query: { reason } } })
    .catch(() => undefined);
}
