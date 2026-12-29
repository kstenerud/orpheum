// SPDX-License-Identifier: MPL-2.0

import type { Device } from "./accounts.ts";
import type { ChangePreview } from "./change-preview.ts";
import { buttonWithText, click, settleAnswers, type Answers } from "./test-dom.tsx";
import type { PlaybackDecision } from "./watching.ts";

/** One of a decision's sounds. */
type SoundTrack = NonNullable<PlaybackDecision["tracks"]["sounds"]>[number];

/** A sound not measured yet: played as it is (D226). */
const unlevelled = { levelling: { isMeasured: false, gainDb: 0 }, carriedGainDb: 0 };

/**
 * What a sound in a decision's tracks says of itself beyond its form, for a test that reads none of
 * it: its stream unnamed, its loudness not measured, carrying no gain.
 */
export const unmeasuredSound: Pick<SoundTrack, "stream" | "levelling" | "carriedGainDb"> = {
  stream: "",
  ...unlevelled,
};

/** A decision to play the original as it is, with what a test changes of it. */
export function directDecision(changes: Partial<PlaybackDecision> = {}): PlaybackDecision {
  return {
    delivery: "direct",
    url: "/api/v1/bytes/media/direct/abc",
    notDirectReasons: [],
    subtitles: [],
    audioTracks: [],
    segments: [],
    preferences: {
      subtitleOffsetMs: 0,
      isDialogueBoostOn: false,
      isAutoplayOn: true,
      soundRangeMode: "full",
    },
    resumePositionMs: 0,
    mediaToken: "t",
    playbackId: 7,
    soundOffsetMs: 0,
    fileSoundOffsetMs: 0,
    levelling: unlevelled.levelling,
    fileBitRateKbps: 2400,
    durationMs: 0,
    tracks: {
      pictures: [{ codec: "h264", width: 1920, height: 1080, kbps: 2400, isOriginal: true }],
      sounds: [
        {
          audioTrackIndex: 0,
          isBoosted: false,
          codec: "aac",
          channelCount: 2,
          kbps: 0,
          isOriginal: true,
          ...unmeasuredSound,
        },
      ],
      filePicture: { codec: "h264", width: 1920, height: 1080 },
      fileSounds: [{ audioTrackIndex: 0, codec: "aac", channelCount: 2 }],
    },
    ...changes,
  };
}

/** Another of the person's devices, the living room's television, with what a test changes of it. */
export function television(changes: Partial<Device> = {}): Device {
  return {
    id: 7,
    name: "Living room TV",
    platform: "web",
    addedAtMs: 1,
    lastUsedAtMs: 1,
    isSignedIn: true,
    isByCode: false,
    isThisDevice: false,
    soundOffsetMs: 0,
    ...changes,
  };
}

/**
 * A change's preview (D671 §6) where nothing moves: no other library loses or gains a video, so the
 * change is made with no question asked.
 */
export const nothingMoves: ChangePreview = {
  libraries: null,
  gainsReach: false,
  changesKindCount: 0,
  isInsideOneTitle: false,
};

/** A change's preview (D671 §6) in which the library libraryId, named name, loses count videos. */
export function leavesLibrary(libraryId: number, name: string, count: number): ChangePreview {
  return {
    ...nothingMoves,
    libraries: [
      { libraryId, libraryName: name, losesCount: count, gainsCount: 0, gainsReach: false },
    ],
  };
}

/**
 * What the Network page reads beside its discovery and its own relay, for a test that asks after none
 * of it: no network settings kept, no address at home yet, an admin, and no settings.
 */
export const networkPageReads: Answers = {
  "GET /system/network": [409, { error: { code: "conflict", message: "no network settings" } }],
  "GET /system/address-at-home": [200, { address: "", origin: "", isGuessDoubted: false }],
  "GET /me": [
    200,
    {
      id: 1,
      name: "admin",
      role: "admin",
      isAdmin: true,
      rights: ["browse", "signOut", "administer"],
      canManageAccount: true,
    },
  ],
  "GET /config": [200, { settings: [] }],
};

/** The nodes as the server lists them: one machine, nas, its one folder /tank. */
export const nodesOfOne = [
  200,
  {
    nodes: [
      {
        name: "nas",
        isConnected: true,
        rootPaths: ["/tank"],
        roots: [{ path: "/tank", isOpen: true, isSystem: false }],
      },
    ],
  },
] as const;

/** Opens each folder named in the file picker, in turn, from where it opened. */
export async function openInPicker(page: HTMLElement, names: readonly string[]): Promise<void> {
  for (const name of names) {
    await click(page.querySelector(`.file-picker [data-row-key="${name}"]`));
    await settleAnswers();
  }
}

/** Adds, in the create-library form, the folder Add a folder's picker opens in: the one machine's one. */
export async function chooseTheFolderItOpensIn(page: HTMLElement): Promise<void> {
  await click(buttonWithText(page, "Add a folder…"));
  await settleAnswers();
  await click(page.querySelector(".file-picker__use"));
  await settleAnswers();
}

/** The server's settings: a new library's scan every 24 hours. */
export const scanSetting = [
  200,
  {
    settings: [
      {
        key: "newLibraryDefaultScanEveryHours",
        kind: "integer",
        value: 24,
        startingValue: 24,
        isModified: false,
        isImportant: false,
        section: "libraries",
        description: "",
        setAtMs: 1,
      },
    ],
  },
] as const;
