// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { CastSending } from "@orpheum/sdk/live-messages";
import type { PictureChoice } from "@orpheum/sdk/playback-picture";
import type { PlayerSoundRangeMode, SoundChoice } from "@orpheum/sdk/playback-sound";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { setMyDeviceSoundRangeMode } from "./accounts.ts";
import { keepAudioChoice } from "./file-preferences.ts";
import { keepOffset, keepSubtitleChoice } from "./file-subtitle-keeping.ts";
import { useIsGuest } from "./play-guest.ts";
import { keepOwnChoice } from "./own-sound-keeping.ts";
import { problemText } from "./problem.ts";
import { useServices } from "./services.ts";

/** What the remote's menus send the receiver: its sound's choices and its picture's (D434). */
export type ReceiverChoices = CarriesSoundChoices & CarriesPictureChoices;

/** The receiver's choices as the remote sends them, and why keeping the last failed, if it did. */
export interface KeptChoices {
  readonly connection: ReceiverChoices | undefined;
  /** Why keeping the last choice failed, in the viewer's words; undefined while nothing has. */
  readonly problem: string | undefined;
}

/**
 * The receiver's choices, each one the cast's remote sends to a guest receiver (a Chromecast, D465
 * §1) kept for the person here, as the Play page keeps it (sound.tsx, audio-tracks.ts,
 * subtitles.tsx): a guest receiver is refused the person's routes (D465 §2), so the sender, signed in
 * as the person, keeps them. A receiver signed in as the person (D469) keeps each choice itself, as
 * its own press would, so the sender keeps none of its: each choice has one keeper, and no two saves
 * of it race. A guest's remote keeps nothing, refused the person's routes as well (D469 §4). Only the
 * person's own choices are kept: the boost and levelling for every file; the audio track, the
 * subtitles and their timing in the receiver's file. The sound's timing on the device is its own.
 * The dynamic range is the receiving device's own (D336 §5), kept for it here by its id before the
 * receiver hears the choice, for the receiver asks for the film again at the range kept (D598 §3).
 * An audio track or subtitles chosen are kept only once the receiver's report, playback, shows them
 * (D903 §5): each is held until the report's audioStreamId or subtitleKey is the one sent, a later
 * choice of the same taking its place, so a choice the receiver ignores keeps nothing.
 */
export function useKeptByTheSender(
  connection: ReceiverChoices | undefined,
  sending: CastSending | undefined,
  playback: PlaybackReport | undefined,
): KeptChoices {
  const { api } = useServices();
  const isGuest = useIsGuest();
  const { keep, problem } = useKeeping();
  const fileId = sending?.fileId ?? 0;
  const receiverDeviceId = sending?.receiverDeviceId ?? 0;
  const isKeptHere = sending?.isGuestReceiver === true && !isGuest && fileId !== 0;
  const keepOnceShown = useKeptOnceShown(playback, fileId, keep);
  const kept = useMemo((): ReceiverChoices | undefined => {
    if (connection === undefined || !isKeptHere) {
      return connection;
    }
    return {
      chooseSound: (choice) => {
        if (choice.kind === "soundRangeMode") {
          keep(
            setMyDeviceSoundRangeMode(api, receiverDeviceId, choice.mode).then(() => {
              connection.chooseSound(choice);
            }),
          );
          return;
        }
        connection.chooseSound(choice);
        if (choice.kind === "audioTrack") {
          keepOnceShown({ sound: choice });
          return;
        }
        keep(keptSound(api, fileId, choice));
      },
      subscribeToSoundChoices: (listener) => connection.subscribeToSoundChoices(listener),
      choosePicture: (choice) => {
        connection.choosePicture(choice);
        if (choice.kind === "subtitles") {
          keepOnceShown({ subtitles: choice });
          return;
        }
        keep(keptPicture(api, fileId, choice));
      },
      subscribeToPictureChoices: (listener) => connection.subscribeToPictureChoices(listener),
    };
  }, [api, connection, fileId, receiverDeviceId, isKeptHere, keep, keepOnceShown]);
  return { connection: kept, problem };
}

/** Keeps by a promise of keeping, and says why the last keeping failed, if it did. */
function useKeeping(): {
  readonly keep: (keeping: Promise<void> | undefined) => void;
  readonly problem: string | undefined;
} {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const keep = useCallback(
    (keeping: Promise<void> | undefined): void => {
      keeping?.then(
        () => {
          setProblem(undefined);
        },
        (cause: unknown) => {
          setProblem(problemText(t, cause));
        },
      );
    },
    [t],
  );
  return { keep, problem };
}

/**
 * The track choices sent a guest receiver playing file fileId that its report has not shown yet, the
 * last of each (useKeptByTheSender, D903 §5).
 */
interface AwaitedTracks {
  readonly fileId: number;
  readonly sound?: Extract<SoundChoice, { kind: "audioTrack" }> | undefined;
  readonly subtitles?: Extract<PictureChoice, { kind: "subtitles" }> | undefined;
}

/**
 * Holds a track choice sent a guest receiver playing file fileId, in place of the last of its kind,
 * until the receiver's report, playback, shows it, and keeps it by keep then, not before (D903 §5).
 * What waits for another file than fileId is forgotten.
 */
function useKeptOnceShown(
  playback: PlaybackReport | undefined,
  fileId: number,
  keep: (keeping: Promise<void> | undefined) => void,
): (choice: Omit<AwaitedTracks, "fileId">) => void {
  const { api } = useServices();
  const awaitedRef = useRef<AwaitedTracks>({ fileId: 0 });
  useEffect(() => {
    const held = awaitedRef.current;
    if (playback === undefined || held.fileId !== fileId) {
      return;
    }
    if (held.sound !== undefined && playback.sound?.audioStreamId === held.sound.streamId) {
      awaitedRef.current = { ...awaitedRef.current, sound: undefined };
      keep(keptSound(api, fileId, held.sound));
    }
    if (held.subtitles !== undefined && playback.picture?.subtitleKey === held.subtitles.key) {
      awaitedRef.current = { ...awaitedRef.current, subtitles: undefined };
      keep(keptPicture(api, fileId, held.subtitles));
    }
  }, [api, fileId, keep, playback]);
  return useCallback(
    (choice) => {
      const held = awaitedRef.current.fileId === fileId ? awaitedRef.current : { fileId };
      awaitedRef.current = { ...held, ...choice };
    },
    [fileId],
  );
}

/**
 * Keeping the range a receiving device, by its id, plays sound at, as its own (accounts.ts's
 * setMyDeviceSoundRangeMode): the tray's cast to a guest receiver as Watch Together's stage keeps it
 * (together-on-the-remote.tsx).
 */
export function useRangeKeeping(): (
  deviceId: number,
  range: PlayerSoundRangeMode,
) => Promise<void> {
  const { api } = useServices();
  return useCallback(
    async (deviceId, range) => {
      await setMyDeviceSoundRangeMode(api, deviceId, range);
    },
    [api],
  );
}

/** Keeps a sound choice the person keeps, as the Play page does; undefined for one they do not. */
function keptSound(api: Api, fileId: number, choice: SoundChoice): Promise<void> | undefined {
  switch (choice.kind) {
    case "boost":
      return keepOwnChoice(api, "isDialogueBoostOn", choice.isOn);
    case "audioTrack":
      return keepAudioChoice(api, fileId, choice.streamId);
    case "soundOffset":
    case "channel":
    case "soundRangeMode":
      return undefined;
  }
}

/** Keeps a picture choice the person keeps, as the Play page does; undefined for one they do not. */
function keptPicture(api: Api, fileId: number, choice: PictureChoice): Promise<void> | undefined {
  switch (choice.kind) {
    case "subtitles":
      return keepSubtitleChoice(api, fileId, choice.key);
    case "subtitleOffset":
      return keepOffset(api, fileId, choice.ms);
    case "original":
    case "subtitleFetched":
      return undefined;
  }
}
