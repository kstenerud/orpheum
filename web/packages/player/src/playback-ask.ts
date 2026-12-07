// SPDX-License-Identifier: MPL-2.0

import {
  leavePlayback,
  playOnWarmUp,
  requestPlayback,
  requestTogetherPlayback,
  windowAskedFor,
  type Api,
  type NextWarmUp,
  type PlayableFormats,
  type PlaybackAsked,
  type PlaybackDecision,
  type PlayerSoundRange,
  type ViewersStartAsked,
  type WarmUp,
} from "@orpheum/sdk";

/**
 * How a playback session asks the core for its file (playback-assembled-once.md §2): a person's own
 * playback at POST /playback, or a Watch Together session's film by a membership's credential at
 * POST /together/playback (D246 §3), and the warmed next episode's decision taken in its place.
 */

/** Why a person's own playback is asked for, as POST /playback takes it. */
export type OwnAskCause = NonNullable<PlaybackAsked["cause"]>;

/** How the file is asked for: a person's own playback, or a session's film by a membership. */
export type PlaybackAsk =
  | {
      readonly kind: "own";
      readonly fileId: number;
      /** The title it plays as, where the player names one (B0 question 20). */
      readonly itemId?: number | undefined;
      readonly cause: OwnAskCause;
      /**
       * Where the person's start is put, in ms of the film, where the player knows the place (a cast
       * handed from where its sender stood); where the core holds the film was left, where none.
       */
      readonly startsAtMs?: number | undefined;
    }
  | {
      readonly kind: "group";
      /** The membership's credential, which its chunks, reports and interest are sent by too. */
      readonly credential: string;
      /** The range its sound is asked at, the viewer's (D598 §2); the film's own where none. */
      readonly soundRange?: PlayerSoundRange | undefined;
      /** Whether the viewer's dialogue boost is asked for (D598 §2); the film's own sound where none. */
      readonly isDialogueBoostOn?: boolean | undefined;
      /**
       * Where the viewer's start is asked, read at each ask from the group as it is then (D628 §4);
       * where the core holds the film was left, where none.
       */
      readonly start?: (() => ViewersStartAsked) | undefined;
    };

/** What asking needs: the connection, what is asked, and what the player plays. */
export interface Asking {
  readonly api: Api;
  readonly ask: PlaybackAsk;
  readonly formats: PlayableFormats;
}

/**
 * Asks the core once how the asked file plays here. An own ask says cause where one is given, its
 * own else, and asks the start window by it, as a person's start does (D633, B7): at atMs where
 * given (the place a playback asked again stood), else at the ask's own place, else at the core's
 * resume. A group's says no cause, the core taking none at POST /together/playback.
 */
export async function askOnce(
  asking: Asking,
  cause?: OwnAskCause,
  atMs?: number,
): Promise<PlaybackDecision> {
  const { api, ask, formats } = asking;
  if (ask.kind === "group") {
    return await requestTogetherPlayback(api, ask.credential, groupAsked(ask, formats));
  }
  const asked = { cause: cause ?? ask.cause, startsAtMs: atMs ?? ask.startsAtMs };
  return await requestPlayback(api, {
    fileId: ask.fileId,
    ...(ask.itemId === undefined ? {} : { itemId: ask.itemId }),
    playableFormats: formats,
    cause: asked.cause,
    ...(asked.startsAtMs === undefined ? {} : { startsAtMs: Math.round(asked.startsAtMs) }),
    ...windowAskedFor(asked),
  });
}

/** What a group's ask sends: the formats, and the viewer's sound and start where it has any. */
function groupAsked(
  ask: Extract<PlaybackAsk, { readonly kind: "group" }>,
  formats: PlayableFormats,
): Parameters<typeof requestTogetherPlayback>[2] {
  const { soundRange, isDialogueBoostOn, start } = ask;
  if (soundRange === undefined && isDialogueBoostOn === undefined && start === undefined) {
    return formats;
  }
  return {
    playableFormats: formats,
    ...(soundRange === undefined ? {} : { soundRange }),
    ...(isDialogueBoostOn === undefined ? {} : { isDialogueBoostOn }),
    ...start?.(),
  };
}

/** The headers a playback asked by a membership is reported and told by; none for an own one. */
export function headersOf(ask: PlaybackAsk): Readonly<Record<string, string>> | undefined {
  return ask.kind === "group" ? { authorization: `Bearer ${ask.credential}` } : undefined;
}

/** Lets go of a warm-up not played on: its playback, once decided. */
export function letGoOfWarmUp(api: Api, warm: WarmUp<PlaybackDecision>): void {
  warm.decision.then(
    (decision) => {
      leavePlayback(api, decision.mediaToken, "replaced");
    },
    () => undefined,
  );
}

/**
 * The first decision of a session: for a person's start of a film (cause playPage), the next
 * episode's warmed as its Up next showed, where it is the file's as that title, fresh and on the
 * film's ladder (playOnWarmUp), else one asked now; for any other ask, one asked now. Any other
 * warm-up kept is let go of. warmUps is the view's, outliving each session.
 */
export async function firstDecision(
  asking: Asking,
  warmUps: NextWarmUp<PlaybackDecision> | undefined,
  nowMs: () => number,
): Promise<PlaybackDecision> {
  const { api, ask } = asking;
  if (ask.kind === "group" || ask.cause !== "playPage" || warmUps === undefined) {
    return await askOnce(asking);
  }
  const warm = warmUps.take(ask.fileId);
  if (warm === undefined) {
    return await askOnce(asking);
  }
  if (warm.itemId !== ask.itemId) {
    letGoOfWarmUp(api, warm);
    return await askOnce(asking);
  }
  return await playOnWarmUp(warm, {
    nowMs: nowMs(),
    askAgain: (cause) => askOnce(asking, cause),
    stale: () => {
      letGoOfWarmUp(api, warm);
    },
    offLadder: (decision) => {
      leavePlayback(api, decision.mediaToken, "replaced");
    },
    played: (decision) => decision,
  });
}
