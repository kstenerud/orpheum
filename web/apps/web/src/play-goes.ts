// SPDX-License-Identifier: MPL-2.0

/**
 * Where the one Play button's Play goes (D740 §1, play-button.tsx): read from what is on now, and the
 * words its right part says it by.
 */

import "./play-words.ts";

import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useLive } from "./page-live.ts";
import { useMembership } from "./together-membership.ts";
import { othersShown, useSessionState } from "./together-state.ts";

/**
 * Where a Play goes and what its left part does, from what is on now: a cast this device sends
 * (castTo), a Watch Together session this tab hosts, both, or neither.
 */
export interface PlayGoes {
  /** The device a cast this device sends plays on, its receiver having taken it; undefined for none. */
  readonly castTo: string | undefined;
  /** The film that cast plays, 0 while its receiver is ready with none. */
  readonly castFileId: number;
  readonly isHosting: boolean;
  /**
   * Who watches with this tab's person in the session it hosts, each by shownName (D740 §7); none
   * until someone has joined, or while none is hosted.
   */
  readonly withNames: readonly string[];
}

/** Where a Play goes now (PlayGoes). */
export function usePlayGoes(): PlayGoes {
  const { t } = useTranslation();
  const { sending } = useLive();
  const hosting = useMembership(tabStorage, "host");
  const people = useSessionState(hosting?.credential)?.people ?? [];
  const taken = sending?.isAccepted === true ? sending : undefined;
  return {
    castTo: taken?.receiverName,
    castFileId: taken?.fileId ?? 0,
    isHosting: hosting !== undefined,
    withNames: hosting === undefined ? [] : othersShown(t, people),
  };
}

/**
 * The right part's words, where every Play goes (the handoff's board 1): "on this device", on a
 * television "on this TV" (D740's board 41), or "on"
 * the cast's device; while this tab hosts a session, " · with" who watches with its person, or
 * " · together" until someone has joined.
 */
export function destinationText(t: TFunction, goes: PlayGoes): string {
  const where =
    goes.castTo === undefined
      ? t(isOnTelevision() ? "playButton.onThisTelevision" : "playButton.onThisDevice")
      : t("playButton.onDevice", { name: goes.castTo });
  if (!goes.isHosting) {
    return where;
  }
  return goes.withNames.length === 0
    ? t("playButton.together", { where })
    : t("playButton.with", { where, names: goes.withNames });
}
