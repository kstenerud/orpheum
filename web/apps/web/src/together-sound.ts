// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk";
import { useMemo, useState } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices, useToken } from "./services.tsx";
import { soundRanges, type SoundRange } from "./sound.tsx";

/**
 * A Watch Together guest's sound (D598 §2): the range it is made at and the dialogue boost, theirs
 * alone, sent with each ask for the group's film (requestTogetherPlayback). Where it is kept is
 * GuestSoundKeeper's.
 */
export interface GuestSound {
  readonly soundRange: SoundRange;
  readonly isDialogueBoostOn: boolean;
}

/** A guest's sound as they start: the film's own range, no boost, as on a person's own film. */
const asTheFilmIs: GuestSound = { soundRange: "full", isDialogueBoostOn: false };

/**
 * Where a guest's sound is kept (D598 §2): read before each ask for the group's film, and changed
 * as the guest's Sound menu changes it.
 */
export interface GuestSoundKeeper {
  readonly read: () => Promise<GuestSound>;
  readonly keep: (change: Partial<GuestSound>) => Promise<void>;
}

/** The storage key a guest by link's sound is kept under in their browser (client-keys.ts). */
export const guestSoundKey = "orpheum.together.sound";

/** The sound a kept value says, each part as the film is where the value says none this knows. */
function soundOf(kept: string | null): GuestSound {
  let parsed: unknown;
  try {
    parsed = JSON.parse(kept ?? "{}");
  } catch {
    return asTheFilmIs;
  }
  const keptAs = typeof parsed === "object" && parsed !== null ? parsed : {};
  const soundRange: unknown = Reflect.get(keptAs, "soundRange");
  const isDialogueBoostOn: unknown = Reflect.get(keptAs, "isDialogueBoostOn");
  return {
    soundRange: soundRanges.find((each) => each === soundRange) ?? asTheFilmIs.soundRange,
    isDialogueBoostOn: isDialogueBoostOn === true,
  };
}

/**
 * A guest by link's sound, which no device the server knows keeps: kept in this browser, as the
 * membership it joined with is (D598 §2, D267 §1).
 */
export function browserKeptSound(storage: () => StringStorage = browserStorage): GuestSoundKeeper {
  const read = (): GuestSound => soundOf(storage().getItem(guestSoundKey));
  return {
    read: () => Promise.resolve(read()),
    keep: (change) => {
      storage().setItem(guestSoundKey, JSON.stringify({ ...read(), ...change }));
      return Promise.resolve();
    },
  };
}

/**
 * A signed-in guest's sound: their device's range and their own boost, as on their own film (D598
 * §2), read and kept as their preferences (GET and PUT /me/preferences). The core sees only the
 * membership in the guest's ask, so the page sends it. A page whose sign-in is refused its
 * preferences, a guest receiver's (D469 §4), keeps the sound in its browser instead.
 */
export function preferencesKeptSound(
  api: Api,
  storage: () => StringStorage = browserStorage,
): GuestSoundKeeper {
  const inBrowser = browserKeptSound(storage);
  let isRefused = false;
  return {
    read: async () => {
      try {
        const kept = dataOrThrow(await api.GET("/me/preferences"));
        return { soundRange: kept.soundRange, isDialogueBoostOn: kept.isDialogueBoostOn };
      } catch {
        isRefused = true;
        return await inBrowser.read();
      }
    },
    keep: async (change) => {
      if (isRefused) {
        await inBrowser.keep(change);
        return;
      }
      throwIfRefused(await api.PUT("/me/preferences", { body: change }));
    },
  };
}

/**
 * Where a Watch Together guest's sound range and boost are kept (GuestSoundKeeper), and what follows
 * once another is kept: the group's film asked for again with it (D598 §2).
 */
export interface GuestSoundOf {
  readonly keeper: GuestSoundKeeper;
  readonly onKept: () => void;
}

/**
 * The guest's sound where the group's film plays (together-viewer.tsx's GroupFilm): kept as their
 * preferences where the page is signed in, else in this browser; and round, how many times another
 * was kept, each asking for the film again.
 */
export function useGuestSound(): { readonly sound: GuestSoundOf; readonly round: number } {
  const { api } = useServices();
  const isSignedIn = useToken() !== undefined;
  const [round, setRound] = useState(0);
  const sound = useMemo(
    () => ({
      keeper: isSignedIn ? preferencesKeptSound(api) : browserKeptSound(),
      onKept: () => {
        setRound((before) => before + 1);
      },
    }),
    [api, isSignedIn],
  );
  return { sound, round };
}
