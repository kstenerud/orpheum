// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of guest-cast-page.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./cast-words.ts";
import type { PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import { noRight } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import { casteeTracksIn, type TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useKeptByTheSender } from "./cast-remote-keep.ts";
import { ownCasteePlaybackIn, type CasteeTarget } from "./castee-target.ts";
import { useLive } from "./page-live.ts";
import { useIsGuest } from "./play-guest.ts";
import { problemText } from "./problem.ts";
import { useReceiverFilmSound } from "./receiver-film-sound.ts";
import { useRemoteSource, type RemoteSource } from "./remote-source.ts";
import { useCasteeTracks } from "./target-tracks.ts";

/** The guest's session as their cast's remote works it: the group's controls, and the device's sound and subtitles. */
export type GuestsRemote = TogetherConnection & CarriesSoundChoices & CarriesPictureChoices;

/** Keeps a range chosen for the device a guest casts to, before the device hears it (D598 §3). */
export type KeepsRange = (range: PlayerSoundRangeMode) => Promise<void>;

/** What the guest's cast page is drawn from: their session, and where a range chosen is kept. */
export interface GuestsCast {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: GuestsRemote | undefined;
  readonly keepRange: KeepsRange;
}

/**
 * The guest's castee as the playback target: the group's film's place as their session says it,
 * play, pause and seeks sent through it (useRemoteSource) where the guest's rights give them, none
 * drawn where not (R24), the length the group's; its film's level
 * and its choices the guest's device's, as it says them in the session (ownCasteePlaybackIn). A range
 * chosen is kept first, and sent only once kept (useKeptFirst), and each choice the person keeps
 * kept where the castee cannot keep it (useKeptByTheSender); its tracks as it reports them
 * (useCasteeTracks, D903 §1). ⚙'s Report a problem is a signed-in
 * guest's alone: a guest by link is refused the person's routes (D469 §4).
 */
export function useGuestsCastTarget(cast: GuestsCast): {
  readonly target: CasteeTarget;
  readonly problem: string | undefined;
} {
  const { snapshot, connection } = cast;
  const group = snapshot?.group;
  const source = useRemoteSource({ snapshot, connection, durationMs: group?.durationMs ?? 0 });
  const playback = ownCasteePlaybackIn(snapshot);
  const sound = useReceiverFilmSound(playback?.sound?.channels?.[0], connection);
  const { kept, problem } = useKeptFirst(connection, cast.keepRange);
  // Each choice the person keeps, kept here where the receiver cannot keep it (cast-remote-keep.ts).
  const keeping = useKeptByTheSender(kept, useLive().sending, playback);
  const isGuest = useIsGuest();
  const target: CasteeTarget = {
    ...withRightsOf(source, snapshot),
    kind: "castee",
    sound,
    choices: {
      kind: "castee",
      playback,
      connection: keeping.connection,
      report: isGuest ? undefined : reportOf(snapshot),
    },
    tracks: useCasteeTracks({
      playback,
      listed: casteeTracksIn(snapshot, playback?.playbackId),
      connection: keeping.connection,
      problem: keeping.problem,
    }),
  };
  return { target, problem };
}

/** What ⚙'s Report a problem names: the session's film, as the session last said it. */
function reportOf(snapshot: TogetherSnapshot | undefined): {
  readonly fileId: number;
  readonly snapshot: TogetherSnapshot | undefined;
} {
  return { fileId: snapshot?.group?.fileId ?? 0, snapshot };
}

/**
 * The session's film as the guest may command it (R24): its play, pause and seeks taken only where
 * the roster gives them now, and said not taken where not, so none of their controls is drawn; none
 * until the session says any.
 */
function withRightsOf(source: RemoteSource, snapshot: TogetherSnapshot | undefined): RemoteSource {
  const rights = snapshot?.rights ?? noRight;
  return {
    ...source,
    canPlayPause: rights.canPlayPause,
    canSeek: rights.canSeek,
    canNext: rights.canNext,
    playOrPause: () => {
      if (rights.canPlayPause) {
        source.playOrPause();
      }
    },
    seekTo: (positionMs) => {
      if (rights.canSeek) {
        source.seekTo(positionMs);
      }
    },
  };
}

/** The connection's choices kept first (keptFirst), and why the last range chosen was not kept. */
function useKeptFirst(
  connection: GuestsRemote | undefined,
  keepRange: KeepsRange,
): {
  readonly kept: (CarriesSoundChoices & CarriesPictureChoices) | undefined;
  readonly problem: string | undefined;
} {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const kept = useMemo(
    () =>
      keptFirst(connection, keepRange, (cause) => {
        setProblem(cause === undefined ? undefined : problemText(t, cause));
      }),
    [connection, keepRange, t],
  );
  return { kept, problem };
}

/**
 * The connection's choices, a range chosen sent once keepRange has kept it, and never where it could
 * not, onProblem told why (undefined once one is kept).
 */
function keptFirst(
  connection: GuestsRemote | undefined,
  keepRange: KeepsRange,
  onProblem: (cause: unknown) => void,
): (CarriesSoundChoices & CarriesPictureChoices) | undefined {
  if (connection === undefined) {
    return undefined;
  }
  return {
    chooseSound: (choice) => {
      if (choice.kind !== "soundRangeMode") {
        connection.chooseSound(choice);
        return;
      }
      keepRange(choice.mode).then(
        () => {
          onProblem(undefined);
          connection.chooseSound(choice);
        },
        (cause: unknown) => {
          onProblem(cause);
        },
      );
    },
    subscribeToSoundChoices: (listener) => connection.subscribeToSoundChoices(listener),
    choosePicture: (choice) => {
      connection.choosePicture(choice);
    },
    subscribeToPictureChoices: (listener) => connection.subscribeToPictureChoices(listener),
  };
}
