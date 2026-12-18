// SPDX-License-Identifier: MPL-2.0

import "./together-over-the-film.css";

import type { GroupEvent, TogetherSnapshot } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { use, useCallback, useRef, useState, type JSX, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { CornerNotes, useCornerNotes, type NoteTold } from "./corner-notes.tsx";
import { lettersOf } from "./person-chip.tsx";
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
import { eventText } from "./together-events.ts";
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

/**
 * The news of the others in the session over the film, so a person watching learns it without
 * opening the panel, a Pill each at the film's bottom-left (CornerNotes, D538 §1): a short note as
 * someone joins or leaves (D423), who was there as this page came no news; and a notice of what
 * someone else did, for about four seconds, the newest replacing the one before it
 * (useTellsOthersActions, D740 §6).
 */
export function NewsOfOthers(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly video: HTMLVideoElement | null;
}): JSX.Element | null {
  const { t } = useTranslation();
  const present = presentPeople(t, props.snapshot);
  const key = present === undefined ? undefined : keyOf(present);
  // Who was there as the page came is no news: the first connected roster is only the measure, and
  // who was there last stays it across a drop. Measured as the roster changes, during the render.
  const [measured, setMeasured] = useState<string | undefined>(undefined);
  const { notes, tell, forget } = useCornerNotes();
  useTellsOthersActions(tell);
  if (key !== undefined && key !== measured) {
    setMeasured(key);
    if (measured !== undefined) {
      // By member id, so a name shown anew as another of it comes is no one's coming or going.
      const was = presentOf(measured);
      const now = presentOf(key);
      const lines = [
        ...notIn(now, was).map((each) => noteOf(t, "together.cameIn", each)),
        ...notIn(was, now).map((each) => noteOf(t, "together.wentOut", each)),
      ];
      if (lines.length > 0) {
        tell(lines);
      }
    }
  }
  return notes.length === 0 ? null : (
    <OnTheFilmsStage video={props.video}>
      <CornerNotes notes={notes} onGone={forget} />
    </OnTheFilmsStage>
  );
}

/**
 * The group's events that are a person's deed, told as a notice when someone else does one: what
 * moves the picture under the viewer (D740 §6). Not a player's own coming and going, waiting for it
 * or playing on as it returns, which are no one's doing, nor the screens all gone.
 */
const deeds: ReadonlySet<GroupEvent> = new Set<GroupEvent>([
  "played",
  "paused",
  "seeked",
  "changedItem",
  "changedRate",
  "stopped",
]);

/**
 * Tells, by tell, a notice of each action someone else takes in the session this page is in, as the
 * store's "who did what last" says it (D740 §6, plans/playback-2026-12-17.md §4, slice 9): who and
 * what, "Ben paused at 33:45", with their chip; never one of this page's person's own, on whichever
 * of their devices. The action standing as the page came is the measure, no news; one after it, by
 * the group's change number, is, the last done while a drop kept the page away among them. Called as
 * its user renders.
 */
function useTellsOthersActions(tell: (notes: readonly NoteTold[]) => void): void {
  const { t } = useTranslation();
  const session = useSessionHere();
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  if (session?.status !== "connected") {
    return;
  }
  const seq = session.lastAction?.seq ?? 0;
  if (seq === measured) {
    return;
  }
  setMeasured(seq);
  if (measured === undefined || seq < measured) {
    return;
  }
  const notice = noticeOf(t, session);
  if (notice !== undefined) {
    tell([notice]);
  }
}

/** The notice of session's last action, where it is someone else's deed; undefined otherwise. */
function noticeOf(t: TFunction, session: SessionState): NoteTold | undefined {
  const action = session.lastAction;
  if (
    action?.byMemberId === undefined ||
    !deeds.has(action.event) ||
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
