// SPDX-License-Identifier: MPL-2.0

import type { TFunction } from "i18next";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { chipLetter } from "./person-chip.tsx";
import { shownName, type SessionState } from "./session-store.ts";
import { useCredentialHere, useSessionHere } from "./together-membership.ts";
import { useUnheard } from "./voice-unheard.ts";

// A noteworthy change of another person's status, popped up in their talking circle over the picture
// for a few seconds (D867 §3, §12): their connection turning poor, each time it turns so, for everyone;
// lost; can't hear them; back, after it was lost; and left. Their joining stays a corner note
// (together-over-the-film.tsx). Measured during the render, as the corner notes' news is.

/** What popped up: the person's new status, in the talking circle's words. */
export type StatusPopUpKind = "poor" | "lost" | "unheard" | "back" | "left";

/** One pop-up: whose, by the name they are shown by and their chip, and what. */
export interface StatusPopUp {
  /** Its own, so the next pop-up, even of the same, is a new one with a timer of its own. */
  readonly id: string;
  readonly memberId: number;
  readonly kind: StatusPopUpKind;
  /** The name they are shown by (shownName). */
  readonly shown: string;
  readonly letters: string;
  readonly joinOrder: number;
}

/** How long a pop-up shows, in ms: about five seconds, a status read in a glance (D867 §3). */
export const statusPopUpShownMs = 5000;

/** Another person as the pop-ups measure them. */
interface Seen {
  readonly memberId: number;
  readonly shown: string;
  readonly letters: string;
  readonly joinOrder: number;
  /** Whether they have been connected: a status of theirs is known (person-status.ts). */
  readonly isPresent: boolean;
  readonly isLost: boolean;
  readonly isPoor: boolean;
  readonly isUnheard: boolean;
}

/**
 * The others in session as the pop-ups measure them, unheard those whom this tab cannot hear;
 * undefined while this page is not connected, its people then not the session's.
 */
function seenOf(
  t: TFunction,
  session: SessionState | undefined,
  unheard: ReadonlySet<number>,
): readonly Seen[] | undefined {
  if (session?.status !== "connected") {
    return undefined;
  }
  const { people } = session;
  return people
    .filter((person) => !person.isYou)
    .map((person) => ({
      memberId: person.memberId,
      shown: shownName(t, person, people),
      letters: chipLetter(person.name),
      joinOrder: person.joinOrder,
      isPresent: person.status !== undefined,
      isLost: person.status?.kind === "lost",
      isPoor: person.isLinkPoor,
      isUnheard: unheard.has(person.memberId),
    }));
}

/**
 * What a person's change from was to now pops up, undefined where nothing does: gone from the session
 * having been in it, left; a lost connection back, back; else newly lost, unheard or poor. One who was
 * never connected pops nothing up: their coming is a corner note.
 */
function changeOf(was: Seen, now: Seen | undefined): StatusPopUpKind | undefined {
  if (now === undefined) {
    return was.isPresent ? "left" : undefined;
  }
  if (!was.isPresent) {
    return undefined;
  }
  return was.isLost ? backOf(now) : worseOf(was, now);
}

/** What a person's return from a lost connection to now pops up: back, where they are. */
function backOf(now: Seen): StatusPopUpKind | undefined {
  return !now.isLost && now.isPresent ? "back" : undefined;
}

/** What a present person's change from was to now pops up: newly lost, unheard or poor. */
function worseOf(was: Seen, now: Seen): StatusPopUpKind | undefined {
  if (now.isLost) {
    return "lost";
  }
  if (now.isUnheard && !was.isUnheard) {
    return "unheard";
  }
  return now.isPoor && !was.isPoor ? "poor" : undefined;
}

/** The pop-ups a change of the others from was to now makes, measure the measure's number. */
function popUpsBetween(
  was: readonly Seen[],
  now: readonly Seen[],
  measure: number,
): readonly StatusPopUp[] {
  return was.flatMap((before): StatusPopUp[] => {
    const after = now.find((person) => person.memberId === before.memberId);
    const kind = changeOf(before, after);
    if (kind === undefined) {
      return [];
    }
    const { memberId, shown, letters, joinOrder } = after ?? before;
    return [
      { id: `${String(measure)}:${String(memberId)}`, memberId, kind, shown, letters, joinOrder },
    ];
  });
}

/** queue with news after it, a person's newer pop-up taking the place of one of theirs still waiting. */
function queued(
  queue: readonly StatusPopUp[],
  news: readonly StatusPopUp[],
): readonly StatusPopUp[] {
  const waiting = queue.filter((popUp) => !news.some((each) => each.memberId === popUp.memberId));
  return [...waiting, ...news];
}

/** What the pop-ups last measured: the store's session and unheard they came from, and the others. */
interface Measured {
  readonly session: SessionState | undefined;
  readonly unheard: ReadonlySet<number>;
  /** The others as last connected: kept across a drop, so its news is told as it ends. */
  readonly seen: readonly Seen[] | undefined;
  readonly count: number;
}

/** The measure after was of session and unheard, its count one more, the others kept across a drop. */
function measureAfter(
  t: TFunction,
  was: Measured | undefined,
  now: { readonly session: SessionState | undefined; readonly unheard: ReadonlySet<number> },
): Measured {
  const seen = seenOf(t, now.session, now.unheard) ?? was?.seen;
  return { ...now, seen, count: (was?.count ?? 0) + 1 };
}

/** The pop-ups the change from measure was to now makes; none from the first measure. */
function newsOf(was: Measured | undefined, now: Measured): readonly StatusPopUp[] {
  return was?.seen === undefined || now.seen === undefined
    ? []
    : popUpsBetween(was.seen, now.seen, now.count);
}

/** The updater taking the pop-up id out of a queue. */
function without(id: string): (queue: readonly StatusPopUp[]) => readonly StatusPopUp[] {
  return (queue) => queue.filter((popUp) => popUp.id !== id);
}

/**
 * The status pop-up to show now in the talking circle (D867 §3), each for statusPopUpShownMs, one
 * after another; undefined while none is. Who was there and how as the page came is no news.
 */
export function useStatusPopUp(): StatusPopUp | undefined {
  const { t } = useTranslation();
  const session = useSessionHere();
  const unheard = useUnheard(useCredentialHere());
  const [measured, setMeasured] = useState<Measured | undefined>(undefined);
  const [queue, setQueue] = useState<readonly StatusPopUp[]>([]);
  if (measured === undefined || measured.session !== session || measured.unheard !== unheard) {
    const now = measureAfter(t, measured, { session, unheard });
    setMeasured(now);
    const news = newsOf(measured, now);
    if (news.length > 0) {
      setQueue((was) => queued(was, news));
    }
  }
  const shown = queue[0];
  useEffect(() => {
    if (shown === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setQueue(without(shown.id));
    }, statusPopUpShownMs);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);
  return shown;
}
