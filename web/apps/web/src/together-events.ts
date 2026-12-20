// SPDX-License-Identifier: MPL-2.0

import type { GroupEvent, GroupView, RosterMember } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";

import { clockText } from "./date-time-text.ts"; // the one way a film's clock is written
import { i18n } from "./i18n.ts";
import { rosterNamesShown } from "./session-store.ts";

/** The catalogue key, under together.event, of each event the server names by its code. */
const eventKeys: Readonly<Record<Exclude<GroupEvent, "seeked">, string>> = {
  played: "played",
  paused: "paused",
  changedItem: "changedItem",
  stopped: "stopped",
  leaderPlays: "leaderPlays",
  changedRate: "changedRate",
  waitingFor: "waitingFor",
  everyoneLeft: "everyoneLeft",
  resumedOnReturn: "resumedOnReturn",
};

/** The group's events that are a person's deed (isAction). */
const actions: ReadonlySet<GroupEvent> = new Set<GroupEvent>([
  "played",
  "paused",
  "seeked",
  "changedItem",
  "changedRate",
  "stopped",
]);

/**
 * Whether event is a person's deed, told as a notice when someone else does one: what moves the
 * picture under the viewer (D740 §6). Not a player's own coming and going, waiting for it or playing
 * on as it returns, which are no one's doing, nor the screens all gone: those the session's news
 * keeps saying (TogetherNews), and a deed it no longer does (the owner, 2026-12-18).
 */
export function isAction(event: GroupEvent): boolean {
  return actions.has(event);
}

/**
 * The group's last change as a named event in the viewer's words, "Karl paused at 41:12" (D188,
 * watch-together.md), by the name its member is shown by among the session's roster (shownName),
 * this tab's member youId; undefined for an event this client does not
 * know.
 */
export function groupEventText(
  t: TFunction,
  group: GroupView,
  session: { readonly roster: readonly RosterMember[]; readonly youId: number | undefined },
): string | undefined {
  const { roster, youId } = session;
  const { event } = group;
  if (event === undefined) {
    return undefined;
  }
  const by = roster.find((member) => member.id === group.byMemberId);
  const name = by === undefined ? t("together.someone") : rosterNamesShown(t, roster, youId)(by);
  return eventText(t, { ...group, event }, name);
}

/** What eventText words of a group's change: the event, and where the film stood as it came. */
export type WordedEvent = Pick<GroupView, "positionMs" | "seekedFromMs" | "isHeldPlaying"> & {
  readonly event: GroupEvent;
};

/**
 * A group's change in the viewer's words, done by the person shown as name: "Karl paused at 41:12"
 * (D188). The one wording of an event, the session's news's and an action's notice's (D740 §6).
 */
export function eventText(t: TFunction, change: WordedEvent, name: string): string {
  const at = clockText(change.positionMs, i18n.language);
  if (change.event === "seeked") {
    const from = clockText(change.seekedFromMs, i18n.language);
    return t("together.event.seeked", { name, from, to: at });
  }
  if (change.event === "everyoneLeft" && change.isHeldPlaying) {
    return t("together.event.everyoneLeftWhilePlaying", { at }); // held, to play on (D375)
  }
  return t(`together.event.${eventKeys[change.event]}`, { name, at });
}
