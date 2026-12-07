// SPDX-License-Identifier: MPL-2.0

import type { ViewsPlayer } from "./playback-session-parts.ts";

/**
 * What a view's own player shows its playback session (ViewsPlayer): its link's speed, and whether
 * it failed, a failed player's page reporting no stall (D533 §3); told by the view as its player
 * says, and forgotten as another playback is attached. The web's Play page's and its Watch Together
 * guest's page's, each of which attaches its own player.
 */
export class PlayerSeen implements ViewsPlayer {
  #readLinkKbps: () => number | undefined = noLink;
  #failure: string | undefined;

  readonly readLinkKbps = (): number | undefined => this.#readLinkKbps();
  readonly hasFailed = (): boolean => this.#failure !== undefined;

  /** The view's player as it is now. */
  sees(player: {
    readonly readLinkKbps: () => number | undefined;
    readonly failure: string | undefined;
  }): void {
    this.#readLinkKbps = player.readLinkKbps;
    this.#failure = player.failure;
  }

  /** Another playback is attached: nothing is known of its player yet. */
  forget(): void {
    this.#readLinkKbps = noLink;
    this.#failure = undefined;
  }
}

/** No measure of the link. */
function noLink(): undefined {
  return undefined;
}
