// SPDX-License-Identifier: MPL-2.0

import {
  expectedGroupPositionMs,
  type TogetherSnapshot,
} from "@orpheum/sdk/together-connection-snapshot";
import type { TFunction } from "i18next";
import { useState, type JSX, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { CornerNotes, useCornerNotes, type NoteTold } from "./corner-notes.tsx";
import { clockText } from "./date-time-text.ts";
import { chipLetter } from "./person-letter.ts";
import { useLinkGuest } from "./play-guest.ts";
import { useFilmsStageAround } from "./drawn-film-stage.ts";
import { useSessionHere } from "./together-membership.ts";
import { eventText, isAction } from "./together-events.ts";
import { useTellsYourPoorLink } from "./together-poor-link.ts";
import { rosterNamesShown, shownName, type SessionState } from "./session-store.ts";

/**
 * A session's panel, drawn where it stands on its page. Where isHomeHidden, as on a guest's page
 * while it casts the group's film (play-group.tsx), it stays drawn, unseen, so what it holds goes on.
 */
export function TogetherPanel(props: {
  readonly children: ReactNode;
  readonly isHomeHidden?: boolean | undefined;
}): JSX.Element {
  return (
    <div className="together-panel" hidden={props.isHomeHidden === true}>
      {props.children}
    </div>
  );
}

/**
 * Its children drawn over the film, inside its stage, so they show while the film fills the window
 * or the screen; where video has no stage yet, where they stand, until it has.
 */
export function OnTheFilmsStage(props: {
  readonly video: HTMLVideoElement | null;
  readonly children: ReactNode;
}): ReactNode {
  const stage = useFilmsStageAround(props.video);
  return stage === null ? props.children : createPortal(props.children, stage);
}

/**
 * A person present, by their member id, the name they are shown by (shownName), and their chip's
 * letters and place in the join order, kept so one who has gone is still drawn by their chip.
 */
type Present = readonly [memberId: number, shown: string, letters: string, joinOrder: number];

/**
 * Those present in the session, by the roster, each by their member id and shown name: everyone it
 * holds who has come, a device of theirs in it now or their connection lost (lostAtMs), so a
 * connection dropping is no leaving and its coming back no joining (D867 §1, §2); undefined while this
 * page is not connected, its roster then not the session's.
 */
function presentPeople(
  t: TFunction,
  snapshot: TogetherSnapshot | undefined,
): readonly Present[] | undefined {
  if (snapshot?.status !== "connected") {
    return undefined;
  }
  const shown = rosterNamesShown(t, snapshot.roster, snapshot.memberId);
  return snapshot.roster.flatMap((member): Present[] =>
    member.devices.length === 0 && member.lostAtMs === undefined
      ? []
      : [[member.id, shown(member), chipLetter(member.name), member.joinOrder]],
  );
}

/** The key a roster's people present are measured by (NewsOfOthers). */
function keyOf(present: readonly Present[]): string {
  return present.map((each) => each.map(String).join("\u0001")).join("\u0000");
}

/** Those present a roster's key holds (keyOf). */
function presentOf(key: string): readonly Present[] {
  return key
    .split("\u0000")
    .filter((each) => each !== "")
    .map((each): Present => {
      const [memberId = "", shown = "", letters = "", joinOrder = ""] = each.split("\u0001");
      return [Number(memberId), shown, letters, Number(joinOrder)];
    });
}

/** Those in some who are not in others, by member id. */
function notIn(some: readonly Present[], others: readonly Present[]): readonly Present[] {
  return some.filter(([memberId]) => !others.some(([other]) => other === memberId));
}

/** The note of present's joining, drawn with their chip. */
function joinedNote(t: TFunction, present: Present): NoteTold {
  const [, name, letters, joinOrder] = present;
  return { text: t("together.cameIn", { name }), person: { letters, joinOrder } };
}

/** A move of the host's to another of their devices, as the session told it (D740 §4). */
type HostMoved = NonNullable<TogetherSnapshot["hostMoved"]>;

/**
 * The notes a change of those present from was to now tells, by member id, so a name shown anew as
 * another of it comes is no one's coming; none where was is undefined, the first roster only the
 * measure. Their leaving is no note: it pops up in their talking circle (status-pop-ups.ts, D867 §3).
 * The member movingId, the host moving to another device, does not come back: their move was told
 * (hostMovedNote), and their coming back ends it.
 */
function rosterNews(
  t: TFunction,
  change: { readonly was: string | undefined; readonly now: string },
  movingId: number | undefined,
): { readonly lines: readonly NoteTold[]; readonly movingId: number | undefined } {
  if (change.was === undefined) {
    return { lines: [], movingId };
  }
  const isMoving = ([memberId]: Present): boolean => memberId === movingId;
  const came = notIn(presentOf(change.now), presentOf(change.was));
  return {
    lines: came.filter((each) => !isMoving(each)).map((each) => joinedNote(t, each)),
    movingId: came.some(isMoving) ? undefined : movingId,
  };
}

/** Whether a group has a film on, which has a place to tell. */
function isFilmOn(snapshot: TogetherSnapshot): boolean {
  const state = snapshot.group?.state;
  return state === "playing" || state === "paused";
}

/**
 * The note telling a guest the host moved to another of their devices, "Karl moved to the Living
 * room TV · 12:34", the film's place as the move was heard, where one is on (D740 §4).
 */
function hostMovedNote(
  said: { readonly t: TFunction; readonly language: string },
  snapshot: TogetherSnapshot,
  move: HostMoved,
): NoteTold {
  const { t } = said;
  const { roster } = snapshot;
  const at = roster.findIndex((member) => member.id === move.memberId);
  const host = roster[at];
  const name = host === undefined ? "" : rosterNamesShown(t, roster, snapshot.memberId)(host);
  const positionMs = isFilmOn(snapshot)
    ? expectedGroupPositionMs(snapshot, move.heardAtMs)
    : undefined;
  const isNamed = move.device !== "";
  const words = { name, device: move.device };
  const text =
    positionMs === undefined
      ? t(isNamed ? "together.hostMoved" : "together.hostMovedUnnamed", words)
      : t(isNamed ? "together.hostMovedAt" : "together.hostMovedUnnamedAt", {
          ...words,
          position: clockText(positionMs, said.language),
        });
  const letters = chipLetter(host?.name ?? "");
  return host === undefined ? text : { text, person: { letters, joinOrder: host.joinOrder } };
}

/** The note of a move told, none where there is none. */
function movedNotes(
  said: { readonly t: TFunction; readonly language: string },
  snapshot: TogetherSnapshot | undefined,
  move: HostMoved | undefined,
): readonly NoteTold[] {
  return move === undefined || snapshot === undefined ? [] : [hostMovedNote(said, snapshot, move)];
}

/**
 * The host's move to another device the session told since the last render, measured during the
 * render; one told before the page came is no news (D740 §4).
 */
function useMoveNews(snapshot: TogetherSnapshot | undefined): HostMoved | undefined {
  const move = snapshot?.status === "connected" ? snapshot.hostMoved : undefined;
  const [heard, setHeard] = useState(move);
  if (move === heard) {
    return undefined;
  }
  setHeard(move);
  return move;
}

/**
 * The change of those present, by their key, since the last render, measured during the render: the
 * first connected roster is only the measure, its was undefined, and who was there last stays it
 * across a drop.
 */
function useRosterChange(
  key: string | undefined,
): { readonly was: string | undefined; readonly now: string } | undefined {
  const [measured, setMeasured] = useState<string | undefined>(undefined);
  if (key === undefined || key === measured) {
    return undefined;
  }
  setMeasured(key);
  return { was: measured, now: key };
}

/**
 * Tells, during the render, the notes of who comes and of the host's moves to another device
 * since the last render; who was there as the page came, and a move told before it, are no news.
 */
function useToldComingAndMoves(
  snapshot: TogetherSnapshot | undefined,
  tell: (lines: readonly NoteTold[]) => void,
): void {
  const { t, i18n } = useTranslation();
  const present = presentPeople(t, snapshot);
  const move = useMoveNews(snapshot);
  const change = useRosterChange(present === undefined ? undefined : keyOf(present));
  const [movingId, setMovingId] = useState<number | undefined>(undefined);
  if (move === undefined && change === undefined) {
    return;
  }
  const moving = move?.memberId ?? movingId;
  const roster =
    change === undefined ? { lines: [], movingId: moving } : rosterNews(t, change, moving);
  if (roster.movingId !== movingId) {
    setMovingId(roster.movingId);
  }
  const lines = [...movedNotes({ t, language: i18n.language }, snapshot, move), ...roster.lines];
  if (lines.length > 0) {
    tell(lines);
  }
}

/**
 * The news of the others in the session over the film, so a person watching learns it without
 * opening the panel, a Pill each at the film's bottom-left (CornerNotes, D538 §1): a short note as
 * someone joins (D423; their leaving pops up in their talking circle, D867 §3), who was there as this
 * page came no news, and, to a guest, as the
 * host moves to another of their devices (D740 §4); and a notice of what someone else did, for about
 * four seconds, the newest replacing the one before it (useTellsOthersActions, D740 §6); and, to this
 * person alone, that their connection is poor (useTellsYourPoorLink, D740 §10).
 */
export function NewsOfOthers(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly video: HTMLVideoElement | null;
}): JSX.Element | null {
  const { notes, tell, forget } = useCornerNotes();
  useTellsOthersActions(tell);
  useTellsYourPoorLink(tell);
  useToldComingAndMoves(props.snapshot, tell);
  return notes.length === 0 ? null : (
    <OnTheFilmsStage video={props.video}>
      <CornerNotes notes={notes} onGone={forget} />
    </OnTheFilmsStage>
  );
}

/**
 * Tells, by tell, a notice of each action someone else takes in the session this page is in, as the
 * store's "who did what last" says it (D740 §6, plans/playback-2026-12-17.md §4, slice 9): who and
 * what, "Ben paused at 33:45", with their chip; never one of this page's person's own, on whichever
 * of their devices. The action standing as the page came is the measure, no news (a guest by link's
 * page the one around their Play page, which they keep across its films, D740's slice 8); one after it, by
 * the group's change number, is, the last done while a drop kept the page away among them. Called as
 * its user renders.
 */
function useTellsOthersActions(tell: (notes: readonly NoteTold[]) => void): void {
  const { t } = useTranslation();
  const session = useSessionHere();
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const asCame = useActionSeqAsCame();
  if (session?.status !== "connected") {
    return;
  }
  const seq = session.lastAction?.seq ?? 0;
  if (seq === measured) {
    return;
  }
  setMeasured(seq);
  if (seq <= (measured ?? asCame(seq))) {
    return;
  }
  const notice = noticeOf(t, session);
  if (notice !== undefined) {
    tell([notice]);
  }
}

/**
 * The change number of the action standing as the page came, given the one standing now: a guest by
 * link's page came before the Play page it moves to (LinkGuest's actionSeqAsCame); any other page
 * came now.
 */
function useActionSeqAsCame(): (seq: number) => number {
  return useLinkGuest()?.actionSeqAsCame ?? cameNow;
}

/** The action standing now, as the action standing as a page that comes now came. */
function cameNow(seq: number): number {
  return seq;
}

/** The notice of session's last action, where it is someone else's deed; undefined otherwise. */
function noticeOf(t: TFunction, session: SessionState): NoteTold | undefined {
  const action = session.lastAction;
  if (
    action?.byMemberId === undefined ||
    !isAction(action.event) ||
    action.byMemberId === session.you?.memberId
  ) {
    return undefined;
  }
  const { people } = session;
  const at = people.findIndex((person) => person.memberId === action.byMemberId);
  const by = people[at];
  if (by === undefined) {
    return { text: eventText(t, action, t("together.someone")), isAction: true };
  }
  return {
    text: eventText(t, action, shownName(t, by, people)),
    person: { letters: chipLetter(by.name), joinOrder: by.joinOrder },
    isAction: true,
  };
}
