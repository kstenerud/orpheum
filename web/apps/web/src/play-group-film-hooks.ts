// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of play-group-film.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./cast-words.ts";
import type { WayBackFilm } from "./play-upward.ts";
import { wayBackLine } from "./player-back-model.ts";
import type { GroupView } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { PlayerSeen } from "@orpheum/player";
import type { OwnAskCause } from "@orpheum/sdk/playback-request";
import { createContext, use, useMemo, useSyncExternalStore, type Context } from "react";
import { useTranslation } from "react-i18next";
import type { GuestSoundOf } from "./together-sound.ts";
import type { Following } from "./together-viewer-following.ts";
import type { PlaybackDecision } from "./watching.ts";

/** film, the same object while none of its parts changes, so its context's readers draw again only then. */
export function useKeptGuestFilm(film: GuestFilm): GuestFilm {
  const { isOnAReceiver, keptVideo, fileId, following, isVoiceWaiting, decision } = film;
  const { aheadStartPositionMs, headers, player, sound, askAgain } = film;
  return useMemo<GuestFilm>(
    () => ({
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
    }),
    [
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
    ],
  );
}

/**
 * The film full screen's way back names on a guest's page (P9), as the session names it to every
 * member, a guest by link who reads no title among them too (D762, D787 §9): its name, else "A film",
 * its poster and its second line; undefined while nothing plays.
 */
export function useSessionsWayBackFilm(connection: TogetherConnection): WayBackFilm | undefined {
  return useGroupsWayBackFilm(
    useSyncExternalStore(connection.subscribe, () => connection.snapshot().group),
  );
}

/**
 * The film the way back names as the session's group tells it (useSessionsWayBackFilm), for a page
 * that holds the group already, a guest's cast page (guest-cast-page.tsx).
 */
export function useGroupsWayBackFilm(group: GroupView | undefined): WayBackFilm | undefined {
  const { t } = useTranslation();
  return useMemo(
    () =>
      group === undefined || group.fileId === 0
        ? undefined
        : {
            posterSha256: group.posterSha256,
            stillSha256: group.stillSha256,
            title: group.filmName ?? t("cast.aFilm"),
            line: wayBackLine(t, group),
          },
    [group, t],
  );
}

/** What the guest's pieces of the player need of its page: the film, the group, the membership. */
export interface GuestFilm {
  /** Whether a cast's receiver plays it, taking the guest's part (FollowsTheGroupHere). */
  readonly isOnAReceiver: boolean | undefined;
  /** The session's kept video, the one the film plays in (useKeptVideo). */
  readonly keptVideo: HTMLVideoElement;
  readonly fileId: number;
  readonly following: Following;
  /** Whether the voices wait for a tap, which is asked for over the film with its own. */
  readonly isVoiceWaiting: boolean;
  readonly decision: PlaybackDecision;
  /** Where its start began ahead of the playing group, to wait there for it (D628 §4). */
  readonly aheadStartPositionMs: number | undefined;
  /** The membership's authorization, by which the guest's menus tell the playback its sound. */
  readonly headers: Readonly<Record<string, string>>;
  /** What the player tells its playback session: its link and its failure (PlayerSeen). */
  readonly player: PlayerSeen;
  readonly sound: GuestSoundOf; // the guest's range and boost (D598 §2)
  /** Asks for the group's film again, from where the group is, for the cause given. */
  readonly askAgain: (cause: OwnAskCause) => void;
}

export const GuestFilmContext: Context<GuestFilm | undefined> = createContext<
  GuestFilm | undefined
>(undefined);

/** The guest's page, as GroupFilm gives it to the player's pieces. */
export function useGuestFilm(): GuestFilm {
  const film = use(GuestFilmContext);
  if (film === undefined) {
    throw new Error("a guest's piece of the player outside its GroupFilm");
  }
  return film;
}
