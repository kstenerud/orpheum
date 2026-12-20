// SPDX-License-Identifier: MPL-2.0

import type { PlaybackSession } from "@orpheum/player";
import { createContext, type Context } from "react";

/**
 * The guest's film as their Leave reaches it: the playback session playing it under their membership
 * now, if any. The Leave spends the membership, and with it the page's way to the core (the offer
 * key it reaches the core by); a report sent after, as the film's end sends its last, needs a way
 * that is refused, and the page said it had lost its server (staging, 2026-12-20). So the Leave first
 * reports where the film stands and holds its later reports (beforeLeave), and releases them only
 * where the membership outlived it. A module of its own, the player's type alone imported: the
 * Leave's dialog, on pages that play nothing, loads no player (home-imports.test.ts).
 */
export class FilmUnderTheMembership {
  private session: PlaybackSession | undefined;

  /** Holds session as the film playing now; returns its letting go, as it ends. */
  plays(session: PlaybackSession): () => void {
    this.session = session;
    return () => {
      if (this.session === session) {
        this.session = undefined;
      }
    };
  }

  /** Reports where the film stands and holds its later reports; answers their release. */
  async beforeLeave(): Promise<() => void> {
    return (await this.session?.reportedThenHeld()) ?? (() => undefined);
  }
}

/** The guest's film under their membership, for their Leave; none where no guest's film plays. */
export const FilmUnderTheMembershipContext: Context<FilmUnderTheMembership | undefined> =
  createContext<FilmUnderTheMembership | undefined>(undefined);
