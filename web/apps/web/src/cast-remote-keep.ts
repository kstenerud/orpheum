// SPDX-License-Identifier: MPL-2.0

import type {
  Api,
  CarriesPictureChoices,
  CarriesSoundChoices,
  CastSending,
  PictureChoice,
  PlayerSoundRange,
  SoundChoice,
} from "@orpheum/sdk";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { keepAudioChoice } from "./file-preferences.ts";
import { keepOffset, keepSubtitleChoice } from "./file-subtitle-keeping.ts";
import { useIsGuest } from "./guest-page.ts";
import { keepOwnChoice } from "./own-sound-keeping.ts";
import { problemText, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.tsx";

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
 * §1) kept for the person here, as the Play page keeps it (sound.tsx, audio-tracks.tsx,
 * subtitles.tsx): a guest receiver is refused the person's routes (D465 §2), so the sender, signed in
 * as the person, keeps them. A receiver signed in as the person (D469) keeps each choice itself, as
 * its own press would, so the sender keeps none of its: each choice has one keeper, and no two saves
 * of it race. A guest's remote keeps nothing, refused the person's routes as well (D469 §4). Only the
 * person's own choices are kept: the boost and levelling for every file; the audio track, the
 * subtitles and their timing in the receiver's file. The sound's timing on the device is its own.
 * The dynamic range is the receiving device's own (D336 §5), kept for it here by its id before the
 * receiver hears the choice, for the receiver asks for the film again at the range kept (D598 §3).
 */
export function useKeptByTheSender(
  connection: ReceiverChoices | undefined,
  sending: CastSending | undefined,
): KeptChoices {
  const { t } = useTranslation();
  const { api } = useServices();
  const isGuest = useIsGuest();
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const fileId = sending?.fileId ?? 0;
  const receiverDeviceId = sending?.receiverDeviceId ?? 0;
  const isKeptHere = sending?.isGuestReceiver === true && !isGuest && fileId !== 0;
  const kept = useMemo((): ReceiverChoices | undefined => {
    if (connection === undefined || !isKeptHere) {
      return connection;
    }
    const keep = (keeping: Promise<void> | undefined): void => {
      keeping?.then(
        () => {
          setProblem(undefined);
        },
        (cause: unknown) => {
          setProblem(problemText(t, cause));
        },
      );
    };
    return {
      chooseSound: (choice) => {
        if (choice.kind === "soundRange") {
          keep(
            keepRangeFor(api, receiverDeviceId, choice.range).then(() => {
              connection.chooseSound(choice);
            }),
          );
          return;
        }
        connection.chooseSound(choice);
        keep(keptSound(api, fileId, choice));
      },
      subscribeToSoundChoices: (listener) => connection.subscribeToSoundChoices(listener),
      choosePicture: (choice) => {
        connection.choosePicture(choice);
        keep(keptPicture(api, fileId, choice));
      },
      subscribeToPictureChoices: (listener) => connection.subscribeToPictureChoices(listener),
    };
  }, [api, connection, fileId, receiverDeviceId, isKeptHere, t]);
  return { connection: kept, problem };
}

/**
 * Keeping the range a receiving device, by its id, plays sound at, as its own (keepRangeFor): the
 * tray's cast to a guest receiver as Watch Together's stage keeps it (together-on-the-remote.tsx).
 */
export function useRangeKeeping(): (deviceId: number, range: PlayerSoundRange) => Promise<void> {
  const { api } = useServices();
  return useCallback(
    async (deviceId, range) => {
      await keepRangeFor(api, deviceId, range);
    },
    [api],
  );
}

/** Keeps the range the receiving device plays sound at, as its own (D598 §3). */
async function keepRangeFor(api: Api, deviceId: number, range: PlayerSoundRange): Promise<void> {
  throwIfRefused(
    await api.PUT("/me/devices/{id}", {
      params: { path: { id: deviceId } },
      body: { soundRange: range },
    }),
  );
}

/** Keeps a sound choice the person keeps, as the Play page does; undefined for one they do not. */
function keptSound(api: Api, fileId: number, choice: SoundChoice): Promise<void> | undefined {
  switch (choice.kind) {
    case "boost":
      return keepOwnChoice(api, "isDialogueBoostOn", choice.isOn);
    case "levelling":
      return keepOwnChoice(api, "isLevellingOn", choice.isOn);
    case "audioTrack":
      return keepAudioChoice(api, fileId, choice.streamId);
    case "soundOffset":
    case "channel":
    case "soundRange":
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
