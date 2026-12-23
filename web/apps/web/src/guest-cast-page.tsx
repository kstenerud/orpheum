// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import type { PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import { noRight } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useMemo, useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import {
  CasteeContexts,
  CasteePanel,
  CasteeWindow,
  type CastEnded,
  useCasteeCommands,
  useCasteePad,
} from "./cast-page.tsx";
import { ownCasteePlaybackIn, type CasteeTarget } from "./castee-target.ts";
import { useShowsARemote } from "./hidden-need.ts";
import { VolumeShown } from "./over-the-picture.tsx";
import { useIsGuest } from "./play-guest.ts";
import { problemText } from "./problem.ts";
import { useReceiverFilmSound } from "./receiver-film-sound.ts";
import { useRemoteSource, type RemoteSource } from "./remote-source.ts";
import { useHasControlsOverThePicture } from "./upright.ts";
import { StatusNote } from "./status-note.tsx";
import { useShowsACasteesVolume, useVolumeShown } from "./volume-shown.ts";

/** The guest's session as their cast's remote works it: the group's controls, and the device's sound and subtitles. */
export type GuestsRemote = TogetherConnection & CarriesSoundChoices & CarriesPictureChoices;

/** Keeps a range chosen for the device a guest casts to, before the device hears it (D598 §3). */
export type KeepsRange = (range: PlayerSoundRangeMode) => Promise<void>;

/** What the guest's cast page is drawn from: their session, and where a range chosen is kept. */
interface GuestsCast {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly connection: GuestsRemote | undefined;
  readonly keepRange: KeepsRange;
}

/**
 * A Watch Together guest's page while their device casts the group's film (D797 §1): the cast page
 * every cast draws (cast-page.tsx), the castee's picture of its place where the video would be,
 * upright the talking face and offers over it and the timeline, the pad and the menus under it, else
 * the player's overlay over it, End cast in full screen's place where the cast is the tray's. Its target
 * is the group's film as the guest's session commands it, its sound and its choices those the guest's
 * device says in that session (useGuestsCastTarget). Talk and the session are the bar's (D752 §4).
 */
export function GuestsCastPage(
  props: GuestsCast & {
    readonly castingTo: string;
    /**
     * A guest by link's page, which keeps their own top bar, with Cast and Stop casting, and their
     * panel (D518): the cast page stands in the page under them, not over the whole window.
     */
    readonly isInPage: boolean;
    /** The cast its End cast ends (D803); none for a guest by link's, whose top bar stops it. */
    readonly ending: CastEnded | undefined;
  },
): JSX.Element {
  const { t } = useTranslation();
  // Its page hidden, it keeps connecting as when shown, so the group's controls stay at hand (D482 §3).
  useShowsARemote();
  const { target, problem } = useGuestsCastTarget(props);
  const fileId = props.snapshot?.group?.fileId ?? 0;
  const stageRef = useCasteeCommands(target);
  const volume = useVolumeShown();
  useShowsACasteesVolume(target.sound, volume.show);
  const pad = useCasteePad(target, undefined, volume.show);
  const isOver = useHasControlsOverThePicture();
  const playRef = useRef<HTMLDivElement>(null);
  const isDisabled = !target.isReady;
  const stage = {
    stageRef,
    fileId,
    target,
    art: undefined,
    centre: <VolumeShown sound={target.sound} isShown={volume.isShown} />,
  };
  return (
    <section
      className={props.isInPage ? "castee-play castee-play--in-page" : "castee-play"}
      aria-label={t("cast.on", { name: props.castingTo })}
    >
      <CasteeContexts fileId={fileId} upward={undefined}>
        {isOver ? (
          <CasteeWindow
            stage={stage}
            target={target}
            moves={{}}
            start={{ isDisabled, pad: { playRef } }}
            ending={props.ending}
          />
        ) : (
          <CasteePanel
            stage={stage}
            target={target}
            isDisabled={isDisabled}
            pad={{ ...pad, playRef, isSoundDisabled: false }}
            ending={props.ending}
          />
        )}
      </CasteeContexts>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </section>
  );
}

/**
 * The guest's castee as the playback target: the group's film's place as their session says it,
 * play, pause and seeks sent through it (useRemoteSource) where the guest's rights give them, none
 * drawn where not (R24), the length the group's; its film's level
 * and its choices the guest's device's, as it says them in the session (ownCasteePlaybackIn). A range
 * chosen is kept first, and sent only once kept (useKeptFirst). ⚙'s Report a problem is a signed-in
 * guest's alone: a guest by link is refused the person's routes (D469 §4).
 */
function useGuestsCastTarget(cast: GuestsCast): {
  readonly target: CasteeTarget;
  readonly problem: string | undefined;
} {
  const { snapshot, connection } = cast;
  const group = snapshot?.group;
  const source = useRemoteSource({ snapshot, connection, durationMs: group?.durationMs ?? 0 });
  const playback = ownCasteePlaybackIn(snapshot);
  const sound = useReceiverFilmSound(playback?.sound?.channels?.[0], connection);
  const { kept, problem } = useKeptFirst(connection, cast.keepRange);
  const isGuest = useIsGuest();
  const fileId = group?.fileId ?? 0;
  const target: CasteeTarget = {
    ...withRightsOf(source, snapshot),
    kind: "castee",
    sound,
    choices: {
      kind: "castee",
      playback,
      connection: kept,
      report: isGuest ? undefined : { fileId, snapshot },
    },
  };
  return { target, problem };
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
