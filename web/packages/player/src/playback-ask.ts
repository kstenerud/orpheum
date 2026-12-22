// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { PlayableFormats } from "@orpheum/sdk/playable-formats";
import {
  leavePlayback,
  ownPlaybackAsked,
  requestPlayback,
  requestTogetherPlayback,
  type AskedAgain,
  type OwnAsk,
  type PlaybackDecision,
  type ViewersStartAsked,
} from "@orpheum/sdk/playback-request";
import type { PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import { playOnWarmUp, type NextWarmUp, type WarmUp } from "@orpheum/sdk/warm-up";

// An own ask's cause, what it is asked again with, and what its device adds to it are the SDK's, which
// the web's page asks by too before its player's code has loaded.
export type {
  AskedAgain,
  OwnAskAdded,
  OwnAskCause,
  OwnAskExtras,
} from "@orpheum/sdk/playback-request";

/**
 * How a playback session asks the core for its file (playback-assembled-once.md §2): a person's own
 * playback at POST /playback, or a Watch Together session's film by a membership's credential at
 * POST /together/playback (D246 §3), and the warmed next episode's decision taken in its place.
 */

/** How the file is asked for: a person's own playback, or a session's film by a membership. */
export type PlaybackAsk =
  | ({ readonly kind: "own" } & OwnAsk)
  | {
      readonly kind: "group";
      /** The membership's credential, which its chunks, reports and interest are sent by too. */
      readonly credential: string;
      /** The range its sound is asked at, the viewer's (D598 §2); the film's own where none. */
      readonly soundRangeMode?: PlayerSoundRangeMode | undefined;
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
 * Asks the core once how the asked file plays here: an own ask as ownPlaybackAsked says, asked again
 * where again says why and from where; a group's with no cause, the core taking none at POST
 * /together/playback.
 */
export async function askOnce(asking: Asking, again?: AskedAgain): Promise<PlaybackDecision> {
  const { api, ask, formats } = asking;
  if (ask.kind === "group") {
    return await requestTogetherPlayback(api, ask.credential, groupAsked(ask, formats));
  }
  return await requestPlayback(api, await ownPlaybackAsked(ask, formats, again));
}

/** What a group's ask sends: the formats, and the viewer's sound and start where it has any. */
function groupAsked(
  ask: Extract<PlaybackAsk, { readonly kind: "group" }>,
  formats: PlayableFormats,
): Parameters<typeof requestTogetherPlayback>[2] {
  const { soundRangeMode, isDialogueBoostOn, start } = ask;
  if (soundRangeMode === undefined && isDialogueBoostOn === undefined && start === undefined) {
    return formats;
  }
  return {
    playableFormats: formats,
    ...(soundRangeMode === undefined ? {} : { soundRangeMode }),
    ...(isDialogueBoostOn === undefined ? {} : { isDialogueBoostOn }),
    ...start?.(),
  };
}

/** The headers a playback asked by a membership is reported and told by; none for an own one. */
export function headersOf(ask: PlaybackAsk): Readonly<Record<string, string>> | undefined {
  return ask.kind === "group" ? { authorization: `Bearer ${ask.credential}` } : undefined;
}

/** Lets go of a warm-up not played on: its playback, once decided. */
function letGoOfWarmUp(api: Api, warm: WarmUp<PlaybackDecision>): void {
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
    askAgain: (cause) => askOnce(asking, { cause }),
    stale: () => {
      letGoOfWarmUp(api, warm);
    },
    offLadder: (decision) => {
      leavePlayback(api, decision.mediaToken, "replaced");
    },
    played: (decision) => decision,
  });
}
