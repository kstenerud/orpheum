// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { SoundChoice } from "@orpheum/sdk/playback-sound";
import { useMemo } from "react";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { dataOrThrow } from "./problem.ts";
import { putMyPreferences } from "./my-preferences.ts";
import { useServices } from "./services.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import { type SoundRangeMode, soundRangeModes } from "./own-sound-keeping.ts";

/**
 * A Watch Together guest's sound (D598 §2): the range it is made at and the dialogue boost, theirs
 * alone, sent with each ask for the group's film (together-film-session.ts). Where it is kept is
 * GuestSoundKeeper's.
 */
export interface GuestSound {
  readonly soundRangeMode: SoundRangeMode;
  readonly isDialogueBoostOn: boolean;
}

/** A guest's sound as they start: the film's own range, no boost, as on a person's own film. */
const asTheFilmIs: GuestSound = { soundRangeMode: "full", isDialogueBoostOn: false };

/**
 * Where a guest's sound is kept (D598 §2): read before each ask for the group's film, and changed
 * as the guest's Sound menu changes it.
 */
export interface GuestSoundKeeper {
  readonly read: () => Promise<GuestSound>;
  readonly keep: (change: Partial<GuestSound>) => Promise<void>;
}

/** The storage key a guest by link's sound is kept under in their browser (client-keys.ts). */
export const soundKey = "orpheum.together.sound";

/**
 * The fields D784 renamed in the kept value, by their old names: read once under the old where the
 * new is absent, and written under the new alone (D783 §7). Removed after one release.
 */
const renamedFields: readonly { readonly from: string; readonly to: string }[] = [
  { from: "soundRange", to: "soundRangeMode" },
  { from: "castSoundRanges", to: "castSoundRangeModeByDevice" },
];

/**
 * A kept value as the object it holds, everything in it, each renamed field under its new name;
 * empty where it holds none.
 */
function keptObjectOf(kept: string | null): object {
  let parsed: unknown;
  try {
    parsed = JSON.parse(kept ?? "{}");
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  const fields = new Map<string, unknown>(Object.entries(parsed));
  for (const { from, to } of renamedFields) {
    if (fields.has(from) && !fields.has(to)) {
      fields.set(to, fields.get(from));
    }
    fields.delete(from);
  }
  return Object.fromEntries(fields);
}

/** The sound a kept value says, each part as the film is where the value says none this knows. */
function soundOf(kept: string | null): GuestSound {
  const keptAs = keptObjectOf(kept);
  const soundRangeMode: unknown = Reflect.get(keptAs, "soundRangeMode");
  const isDialogueBoostOn: unknown = Reflect.get(keptAs, "isDialogueBoostOn");
  return {
    soundRangeMode:
      soundRangeModes.find((each) => each === soundRangeMode) ?? asTheFilmIs.soundRangeMode,
    isDialogueBoostOn: isDialogueBoostOn === true,
  };
}

/**
 * A guest by link's sound, which no device the server knows keeps: kept in this browser, as the
 * membership it joined with is (D598 §2, D267 §1).
 */
export function browserKeptSound(storage: () => StringStorage = browserStorage): GuestSoundKeeper {
  const read = (): GuestSound => soundOf(storage().getItem(soundKey));
  return {
    read: () => Promise.resolve(read()),
    keep: (change) => {
      // Kept beside what else the value holds: the ranges of the guest's Chromecasts.
      const kept = keptObjectOf(storage().getItem(soundKey));
      storage().setItem(soundKey, JSON.stringify({ ...kept, ...read(), ...change }));
      return Promise.resolve();
    },
  };
}

/** The field of the kept value holding a guest by link's Chromecasts' ranges, by their names. */
const castSoundRangeModeByDeviceField = "castSoundRangeModeByDevice";

/** The ranges kept for a guest by link's Chromecasts, by name, from the kept value's object. */
function castSoundRangeModeByDeviceIn(keptAs: object): Readonly<Record<string, SoundRangeMode>> {
  const ranges: unknown = Reflect.get(keptAs, castSoundRangeModeByDeviceField);
  const kept: Record<string, SoundRangeMode> = {};
  if (typeof ranges !== "object" || ranges === null) {
    return kept;
  }
  for (const [name, range] of Object.entries(ranges)) {
    const known = soundRangeModes.find((each) => each === range);
    if (known !== undefined) {
      kept[name] = known;
    }
  }
  return kept;
}

/**
 * The dynamic range a guest by link chose for their Chromecast of name (D598 §3), kept in this
 * browser beside their own sound, by the Chromecast's name, as a signed-in person's is kept by the
 * Chromecast's name (D602 §1); undefined where none was chosen, the film's own then playing.
 */
export function castSoundRangeModeKept(
  name: string,
  storage: () => StringStorage = browserStorage,
): SoundRangeMode | undefined {
  const ranges = castSoundRangeModeByDeviceIn(keptObjectOf(storage().getItem(soundKey)));
  return Object.hasOwn(ranges, name) ? ranges[name] : undefined;
}

/** Keeps range as the one a guest by link chose for their Chromecast of name (castSoundRangeModeKept). */
export function keepCastSoundRangeMode(
  name: string,
  range: SoundRangeMode,
  storage: () => StringStorage = browserStorage,
): void {
  const kept = keptObjectOf(storage().getItem(soundKey));
  const ranges = { ...castSoundRangeModeByDeviceIn(kept), [name]: range };
  storage().setItem(
    soundKey,
    JSON.stringify({ ...kept, [castSoundRangeModeByDeviceField]: ranges }),
  );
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
        return { soundRangeMode: kept.soundRangeMode, isDialogueBoostOn: kept.isDialogueBoostOn };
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
      await putMyPreferences(api, change);
    },
  };
}

/**
 * Where a Watch Together guest's sound range and boost are kept (GuestSoundKeeper), and what follows
 * once another is kept: its playback session carries the choice out, asking for the group's film
 * again where it needs a playback of its own (PlaybackSession.chooseSound, D598 §2).
 */
export interface GuestSoundOf {
  readonly keeper: GuestSoundKeeper;
  readonly onKept: (choice: SoundChoice) => void;
}

/**
 * Where the guest's sound is kept where the group's film plays (play-group-film.tsx's GroupFilm):
 * as their preferences where the page is signed in, else in this browser.
 */
export function useGuestSound(): GuestSoundKeeper {
  const { api, storage } = useServices();
  const isSignedIn = useWhoIsHere() === "signedIn";
  return useMemo(() => {
    const storageHere = (): StringStorage => storage;
    return isSignedIn ? preferencesKeptSound(api, storageHere) : browserKeptSound(storageHere);
  }, [api, isSignedIn, storage]);
}
