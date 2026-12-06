// SPDX-License-Identifier: MPL-2.0

import type { Api } from "./client.ts";
import type { components } from "./gen/api.ts";
import type { PlayableFormats } from "./playable-formats.ts";
import { dataOrThrow } from "./problem.ts";

/** What a player asks the core of a film it is to play: POST /playback's body. */
export type PlaybackAsked = components["schemas"]["StartPlaybackInputBody"];

/** How the core decides a film plays for the player that asked. */
export type PlaybackDecision = components["schemas"]["StartPlaybackOutputBody"];

/**
 * Asks the core how a film plays for this player (D555 §3): the one way the Play page and the
 * Google Cast receiver ask, each saying in asked what it says of itself.
 */
export async function requestPlayback(api: Api, asked: PlaybackAsked): Promise<PlaybackDecision> {
  return dataOrThrow(await api.POST("/playback", { body: asked }));
}

/**
 * The sound a Watch Together viewer asks for with their playback (D598 §2): the range it is made at
 * and the dialogue boost, theirs alone, each as the server takes it where left out.
 */
export type ViewersSound = Pick<
  components["schemas"]["ViewerPlaybackInputBody"],
  "soundRange" | "isDialogueBoostOn"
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
