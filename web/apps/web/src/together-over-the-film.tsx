// SPDX-License-Identifier: MPL-2.0

import "./together-over-the-film.css";

import { expectedGroupPositionMs, type TogetherSnapshot } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { use, useCallback, useEffect, useRef, useState, type JSX, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { CornerNotes, useCornerNotes, type NoteTold } from "./corner-notes.tsx";
import { clockText } from "./date-time-text.ts";
import { lettersOf } from "./person-chip.tsx";
import { useLinkGuest } from "./play-guest.ts";
import { useFilmsStageAround } from "./drawn-film-stage.ts";
import { IconButton } from "./icon-button.tsx";
import { TogetherIcon } from "./icons.tsx";
import { GrownFromOpener } from "./popover.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { signMark } from "./sign-mark.tsx";
import { TogetherDialog } from "./together-dialog-code.tsx";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { useMembership, useSessionHere } from "./together-membership.ts";
import { useHostedElsewhereHere } from "./together-mine.ts";
import { PanelInTheDialogContext } from "./together-panel-place.tsx";
import {
  forgetDialogBody,
  placeDialogBody,
  useClosedAsThePanelGoes,
  useForgetsTheDialogBodyAsItGoes,
  useHasPanel,
  usePanelsBox,
} from "./together-panel-move.ts";
import { useLive } from "./page-live.ts";
import { eventText, isAction } from "./together-events.ts";
import { rosterNamesShown, shownName, type SessionState } from "./together-state.ts";

/**
 * A session's panel: drawn where it stands, and moved into the dialog the sign over the film opens
 * while that is open. Its children are drawn once, into a box of their own, which is what moves, and
 * are told whether it is in the dialog (PanelInTheDialogContext). Where isHomeHidden, as on the
 * cast's remote, whose Watch Together button holds the rest (D440 §5, §6), it shows only in the
 * dialog: on its page it stays drawn, unseen, so what it holds goes on.
 */
export function TogetherPanel(props: {
  readonly children: ReactNode;
  readonly isHomeHidden?: boolean | undefined;
}): JSX.Element {
  const { box, homeRef, isInTheDialog } = usePanelsBox();
  return (
    <div ref={homeRef} className="together-panel" hidden={props.isHomeHidden === true}>
      {createPortal(
        <PanelInTheDialogContext value={isInTheDialog}>{props.children}</PanelInTheDialogContext>,
        box,
      )}
    </div>
  );
}

/**
 * Watch Together's sign over the film, in the player's top row. While a session's panel is drawn it
 * is blue, as the tray's is while its session is on, and opens Watch Together's dialog, the one the
 * tray's sign opens, over the film, which plays on, with the panel moved in under its controls
 * (D433): the host's controls with End, or the guest's Leave. With no session it shows, white, to one
 * who may start one (CanStartTogetherContext), and opens the same dialog, whose start is the tray's,
 * so a session starts from full screen; the new session's panel is moved in as it is drawn, and the
 * dialog is then the host's (D440 §6). A host whose session is on another of their devices is told
 * so, and the dialog offers to move it here (D442 §2). A member of a session whose panel is not drawn
 * here is offered nothing, as before, nor is a device receiving a cast, which is passive (D446 §4). Ending or leaving the session there closes it, as the tray's does. While it is
 * open, onOpenChange holds the overlay shown and gives the dialog its presses, as the menus do.
 */
export function TogetherSignOverTheFilm(props: {
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  return <TogetherButton isOverVideo onOpenChange={props.onOpenChange} />;
}

/**
 * What Watch Together's button offers with no session here: the start, to one who may host, or the
 * session the person hosts on another device, said to be on there and offered to move here (D442 §2),
 * never the start then, which would end it. A device receiving a cast offers no start: it plays the
 * cast's session, not one of its own (PlaysAlong, D88), nor a move here, even of the session its
 * person hosts: a receiver is passive, and takes no cast over (D446 §4).
 */
function useWhatTheButtonOffers(canStart: boolean): {
  readonly showsStart: boolean;
  readonly showsElsewhere: boolean;
  /** How many are in the session this page is in, this page's person among them; 0 in none. */
  readonly count: number;
} {
  const hosting = useMembership(tabStorage, "host");
  const viewing = useMembership(browserStorage, "viewer");
  const session = useSessionHere();
  const isReceiving = useLive().receiving !== undefined;
  const elsewhere = useHostedElsewhereHere();
  const isFree = hosting === undefined && viewing === undefined && !isReceiving;
  const showsElsewhere = isFree && elsewhere !== undefined;
  return {
    showsStart: canStart && isFree && !showsElsewhere,
    showsElsewhere,
    count: session?.people.length ?? 0,
  };
}

/**
 * Watch Together's one button (D440 §6), over the film (TogetherSignOverTheFilm) or on the cast's
 * remote (together-on-the-remote.tsx), as TogetherSignOverTheFilm says: the session's panel moved
 * into the dialog it opens, or, with no session, the start to one who may host. In a session it
 * carries how many are in it, you among them (D740, board 22).
 */
export function TogetherButton(props: {
  readonly isOverVideo: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const isOn = useHasPanel();
  const canStart = use(CanStartTogetherContext);
  const { showsStart, showsElsewhere, count } = useWhatTheButtonOffers(canStart);
  const [isOpen, setIsOpen] = useState(false);
  const openerRef = useRef<HTMLDivElement>(null);
  const { onOpenChange } = props;
  const openOrClose = useCallback(
    (isNowOpen: boolean): void => {
      if (!isNowOpen) {
        forgetDialogBody();
      }
      setIsOpen(isNowOpen);
      onOpenChange(isNowOpen);
    },
    [onOpenChange],
  );
  useForgetsTheDialogBodyAsItGoes();
  useClosedAsThePanelGoes(isOpen, openOrClose);
  // Open, it stays while the session it started is had back and its panel drawn.
  if (!isOn && !showsStart && !showsElsewhere && !isOpen) {
    return null;
  }
  return (
    <span className={props.isOverVideo ? "player-overlay__together" : "together-button"}>
      <IconButton
        ref={openerRef}
        label={t(buttonLabel(isOn, showsElsewhere))}
        icon={<TogetherIcon />}
        mark={signMark(isOn)}
        isOverVideo={props.isOverVideo}
        onClick={() => {
          openOrClose(true);
        }}
      />
      {isOn && count > 0 ? (
        // How many watch, you among them, on the button (D740, board 22); the panel names them.
        <span className="together-button__count" aria-hidden="true">
          {count}
        </span>
      ) : null}
      {isOpen ? (
        <GrownFromOpener
          openerRef={props.isOverVideo ? openerRef : undefined}
          tab={<TogetherIcon />}
        >
          <TogetherDialogOverTheFilm
            onClose={() => {
              openOrClose(false);
            }}
          />
        </GrownFromOpener>
      ) : null}
    </span>
  );
}

/** What the button says: the session on here, on another device of the host's, or none. */
function buttonLabel(isOn: boolean, isElsewhere: boolean): string {
  if (isOn) {
    return "status.togetherOn";
  }
  return isElsewhere ? "status.togetherElsewhere" : "status.together";
}

/**
 * Watch Together's dialog, the tray's (TogetherDialog, its code loaded as the tray's is), opened over
 * the film with a place under its controls the session's panel is moved into (D433 §2).
 */
function TogetherDialogOverTheFilm(props: { readonly onClose: () => void }): JSX.Element {
  return (
    <LaterScreen resetKey="together-dialog">
      <TogetherDialog onClose={props.onClose} panelPlace={<div ref={placeDialogBody} />} />
    </LaterScreen>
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
 * Those in the session with a device in it now, each by their member id and shown name; undefined
 * while this page is not connected, its roster then not the session's.
 */
function presentPeople(
  t: TFunction,
  snapshot: TogetherSnapshot | undefined,
): readonly Present[] | undefined {
  if (snapshot?.status !== "connected") {
    return undefined;
  }
  const shown = rosterNamesShown(t, snapshot.roster, snapshot.memberId);
  const letters = lettersOf(snapshot.roster.map((member) => member.name));
  return snapshot.roster.flatMap((member, at): Present[] =>
    member.devices.length === 0
      ? []
      : [[member.id, shown(member), letters[at] ?? "?", member.joinOrder]],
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

/** A note of what present did, key its words' key, drawn with their chip. */
function noteOf(
  t: TFunction,
  key: "together.cameIn" | "together.wentOut",
  present: Present,
): NoteTold {
  const [, name, letters, joinOrder] = present;
  return { text: t(key, { name }), person: { letters, joinOrder } };
}

/** A move of the host's to another of their devices, as the session told it (D740 §4). */
type HostMoved = NonNullable<TogetherSnapshot["hostMoved"]>;

/**
 * The notes a change of those present from was to now tells, by member id, so a name shown anew as
 * another of it comes is no one's coming or going; none where was is undefined, the first roster
 * only the measure. The member movingId, the host moving to another device, neither leaves nor comes
 * back: their move was told (hostMovedNote), and their coming back ends it.
 */
function rosterNews(
  t: TFunction,
  change: { readonly was: string | undefined; readonly now: string },
  movingId: number | undefined,
): { readonly lines: readonly NoteTold[]; readonly movingId: number | undefined } {
  if (change.was === undefined) {
    return { lines: [], movingId };
  }
  const was = presentOf(change.was);
  const now = presentOf(change.now);
  const isMoving = ([memberId]: Present): boolean => memberId === movingId;
  const came = notIn(now, was);
  return {
    lines: [
      ...came.filter((each) => !isMoving(each)).map((each) => noteOf(t, "together.cameIn", each)),
      ...notIn(was, now)
        .filter((each) => !isMoving(each))
        .map((each) => noteOf(t, "together.wentOut", each)),
    ],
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
  const letters = lettersOf(roster.map((member) => member.name))[at] ?? "?";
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
 * Tells, during the render, the notes of who comes and goes and of the host's moves to another device
 * since the last render; who was there as the page came, and a move told before it, are no news.
 */
function useToldComingAndGoing(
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
 * someone joins or leaves (D423), who was there as this page came no news, and, to a guest, as the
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
  useToldComingAndGoing(props.snapshot, tell);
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

/**
 * How long this person's connection must have been fine before its turning poor again is told again:
 * a minute (D740 §10), so a link that comes and goes is told once, not each time it goes.
 */
export const poorLinkToldAgainAfterFineMs = 60_000;

/**
 * Tells, by tell, "Your connection is poor" as one of this page's person's devices judges its link so
 * (D740 §10): once, and again only after it has been fine for poorLinkToldAgainAfterFineMs. Only the
 * person whose connection it is is told; the others see its mark on their chip. Called as its user
 * renders.
 */
function useTellsYourPoorLink(tell: (notes: readonly NoteTold[]) => void): void {
  const { t } = useTranslation();
  const session = useSessionHere();
  const isConnected = session?.status === "connected";
  const isPoor = isConnected && session.you?.isLinkPoor === true;
  const isFine = isConnected && !isPoor;
  const [isTold, setIsTold] = useState(false);
  if (isPoor && !isTold) {
    setIsTold(true);
    tell([t("together.link.yoursPoor")]);
  }
  useEffect(() => {
    if (!isTold || !isFine) {
      return undefined;
    }
    const armed = setTimeout(() => {
      setIsTold(false);
    }, poorLinkToldAgainAfterFineMs);
    return () => {
      clearTimeout(armed);
    };
  }, [isTold, isFine]);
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
  const letters = lettersOf(people.map((person) => person.name));
  return {
    text: eventText(t, action, shownName(t, by, people)),
    person: { letters: letters[at] ?? "?", joinOrder: by.joinOrder },
    isAction: true,
  };
}
