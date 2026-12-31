// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useEffect } from "react";

import { feedSession } from "./session-store.ts";

/** The gallery's membership of its made-up session, by which the one store holds its roster. */
const galleryCredential = "ui-gallery";

/** The gallery session's roster: this tab's person, then the others in the order they joined in. */
const gallerySnapshot: TogetherSnapshot = {
  status: "connected",
  memberId: 1,
  isHost: true,
  rights: noRight,
  group: undefined,
  groupReceivedMonoMs: 0,
  groupPlacedByRttMs: undefined,
  endReason: undefined,
  tracks: [],
  endPlace: undefined,
  minimumRttMs: undefined,
  lastRejectionCode: undefined,
  answersHeard: 0,
  tuning: startingTuning,
  roster: [
    { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] },
    { id: 2, name: "Gran", joinOrder: 1, isHost: false, devices: [] },
    { id: 3, name: "Gail", joinOrder: 2, isHost: false, devices: [] },
    { id: 4, name: "Dan", joinOrder: 3, isHost: false, devices: [] },
  ],
};

/**
 * Feeds the one store the gallery's made-up session while the gallery is shown, so its people are
 * drawn as a session's are; the membership's credential, by which its parts read it.
 */
export function useGallerySession(): string {
  useEffect(
    () =>
      feedSession(galleryCredential, {
        subscribe: () => () => undefined,
        snapshot: () => gallerySnapshot,
      }),
    [],
  );
  return galleryCredential;
}
