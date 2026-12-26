// SPDX-License-Identifier: MPL-2.0

import type { RosterDevice, RosterMember } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";

import { minutesSince } from "./minutes-since.ts";

/**
 * A person's status, as their row and wherever they are listed say it in words (D867 §1): what their
 * player is doing, or lost since lostAtMs; "here" where they are connected and no player of theirs
 * says anything, nothing playing or a voice alone. Connection poor is said after it, as the row's
 * isLinkPoor (session-panel.tsx, D740 §10).
 */
export type PersonStatus =
  | { readonly kind: "here" | "watching" | "paused" | "loading" | "catchingUp" }
  | { readonly kind: "lost"; readonly lostAtMs: number };

/** The word a player's status gives, where it gives one; the group's pause reads as Paused. */
function playerWord(
  device: RosterDevice | undefined,
  isGroupPaused: boolean,
): PersonStatus | undefined {
  switch (device?.status) {
    case "needsTap":
    case "loading":
      return { kind: "loading" };
    case "catchingUp":
    case "buffering":
      return { kind: "catchingUp" };
    case "suspended":
      return { kind: "paused" };
    case "watching":
      return { kind: isGroupPaused ? "paused" : "watching" };
    case undefined:
      return undefined;
  }
}

/**
 * member's status: it follows the devices of their own, the one they joined on that holds their voice,
 * never a castee (D867 §12). With none attached, lost since the roster says, or undefined where they
 * were never connected; else what their player does, a player of their own first, then their
 * castee's, whose film is theirs.
 */
export function personStatusOf(
  member: RosterMember,
  isGroupPaused: boolean,
): PersonStatus | undefined {
  const own = member.devices.filter((device) => device.isCastee !== true);
  if (own.length === 0) {
    return member.lostAtMs === undefined ? undefined : { kind: "lost", lostAtMs: member.lostAtMs };
  }
  const player =
    own.find((device) => device.status !== undefined) ??
    member.devices.find((device) => device.status !== undefined);
  return playerWord(player, isGroupPaused) ?? { kind: "here" };
}

/**
 * Whether member's connection is poor: a device of their own, never a castee, judges its link so
 * (D740 §10, D867 §12).
 */
export function isOwnLinkPoor(member: RosterMember): boolean {
  return member.devices.some((device) => device.isLinkPoor === true && device.isCastee !== true);
}

/** status in words, a lost one's minutes counted to nowMs; undefined where there is none. */
export function personStatusText(
  t: TFunction,
  status: PersonStatus | undefined,
  nowMs: number,
): string | undefined {
  if (status === undefined) {
    return undefined;
  }
  if (status.kind === "lost") {
    return t("watchTogether.status.lost", { minutes: minutesSince(status.lostAtMs, nowMs) });
  }
  return t(`watchTogether.status.${status.kind}`);
}
