// SPDX-License-Identifier: MPL-2.0

import type { RosterMember } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { TFunction } from "i18next";
import { Fragment, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useNowMs } from "./minutes-since.ts";
import { PersonChip } from "./person-chip.tsx";
import { chipLetter } from "./person-letter.ts";
import { personStatusOf, personStatusText } from "./person-status.ts";
import { rateText } from "./rate-text.ts";
import { groupEventText, isAction } from "./together-events.ts";
import { rosterNamesShown } from "./session-store.ts";

/**
 * What is happening in the session, for everyone in it: a drop as a state ("reconnecting"), the
 * group's last change as a named event where it is no one's deed, as waiting for a player (a deed
 * someone did is an action's notice, isAction), and who is here, by the names they chose (D188,
 * watch-together.md: What each person sees). Never the host's notes. A guest's says nothing of where
 * the leading screen plays, their own player following it (D774 §7).
 */
export function TogetherNews(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  /** Whether it is a guest's, beside the one player, which follows the group (D774 §7). */
  readonly isAGuests?: boolean | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { snapshot } = props;
  if (snapshot === undefined) {
    return null;
  }
  const event = eventText(t, snapshot, props.isAGuests === true);
  const shown = rosterNamesShown(t, snapshot.roster, snapshot.memberId);
  return (
    <div className="together-news">
      {snapshot.status === "connecting" || snapshot.status === "reconnecting" ? (
        <output>{t(`together.${snapshot.status}`)}</output>
      ) : null}
      {event === undefined ? null : <output>{event}</output>}
      {snapshot.roster.length === 0 ? null : <PeopleHere roster={snapshot.roster} shown={shown} />}
      <StatusLines roster={snapshot.roster} shown={shown} />
      {snapshot.roster.flatMap((member) => {
        const slow = member.devices.find(
          (device) => device.cannotKeepUp !== undefined,
        )?.cannotKeepUp;
        if (slow === undefined) {
          return [];
        }
        const lowest = rateText(slow.lowestKbps);
        return [
          <output key={`slow-${String(member.id)}`}>
            {slow.linkKbps === undefined
              ? t("together.cannotKeepUpUnmeasured", { name: shown(member), lowest })
              : t("together.cannotKeepUp", {
                  name: shown(member),
                  link: rateText(slow.linkKbps),
                  lowest,
                })}
          </output>,
        ];
      })}
    </div>
  );
}

/**
 * The group's last change in words where it is said: no one's deed (a deed is its notice's,
 * isAction), and to a guest nothing of where the leading screen plays (D774 §7).
 */
function eventText(
  t: TFunction,
  snapshot: TogetherSnapshot,
  isAGuests: boolean,
): string | undefined {
  const group = snapshot.group;
  if (group?.event === undefined || isAction(group.event)) {
    return undefined;
  }
  if (isAGuests && group.event === "leaderPlays") {
    return undefined;
  }
  return groupEventText(t, group, { roster: snapshot.roster, youId: snapshot.memberId });
}

/**
 * Who is here, each by their chip (D740 §2) and the name they chose, one whose connection was lost
 * said so (D867 §1), listed as the language lists names: "Here: Karl and Gran (Connection lost · 3
 * min)".
 */
function PeopleHere(props: {
  readonly roster: readonly RosterMember[];
  /** The name each member is shown by (rosterNamesShown). */
  readonly shown: (member: RosterMember) => string;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const nowMs = useNowMs();
  const { roster, shown } = props;
  const names = roster.map((member) => {
    const status = personStatusOf(member, false);
    return status?.kind === "lost"
      ? t("together.withStatus", {
          name: shown(member),
          status: personStatusText(t, status, nowMs),
        })
      : shown(member);
  });
  // What stands between the names, as the language lists them: ", " and " and " in English.
  const between = new Intl.ListFormat(i18n.language, { type: "conjunction" })
    .formatToParts(names)
    .filter((part) => part.type === "literal")
    .map((part) => part.value);
  return (
    <p>
      {t("together.here")}{" "}
      {roster.map((member, at) => (
        <Fragment key={member.id}>
          {at === 0 ? null : between[at - 1]}
          <PersonChip letters={chipLetter(member.name)} joinOrder={member.joinOrder} /> {names[at]}
        </Fragment>
      ))}
    </p>
  );
}

/**
 * Where each person's player stands, a line each, as the server reads it: what their page waits on,
 * their speakers or a tap, loading, catching up, or watching; nothing of a voice alone (the owner's
 * Watch Together session, 2026-10-18: a guest still choosing her speakers showed as nothing at
 * all, and the host could not tell why her film did not play).
 */
function StatusLines(props: {
  readonly roster: readonly RosterMember[];
  /** The name each member is shown by (rosterNamesShown). */
  readonly shown: (member: RosterMember) => string;
}): JSX.Element | null {
  const { t } = useTranslation();
  const lines = props.roster.flatMap((member) => statusText(t, member, props.shown(member)));
  return lines.length === 0 ? null : (
    <ul>
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** A member's status in words, by their first device with one; none for a member without. */
function statusText(t: TFunction, member: RosterMember, name: string): string[] {
  const status = member.devices.find((device) => device.status !== undefined)?.status;
  return status === undefined ? [] : [t(`together.status.${status}`, { name })];
}
