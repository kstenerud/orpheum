// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

// Where Watch Together's panel is drawn (together-over-the-film.tsx): on its page, or moved into
// the dialog the sign over the film opens, and the dialog closed as the panel goes.

/**
 * Watch Together over the playing film (D423): the film fills the window over the page (D418 §1), so
 * the session's panel, drawn on the page under it, would be out of reach while it plays. A panel that
 * says so (TogetherPanel) is moved, never drawn again, into the dialog the sign over the film opens
 * (TogetherSignOverTheFilm), so its voice and its state go on as they were; closed, it goes back to
 * its page. One panel at a time, in this tab: the host's or the guest's.
 */
let panels = 0;
let dialogBody: HTMLElement | null = null;
const listeners = new Set<() => void>();

function tellChanged(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a session's panel is drawn now, which the sign over the film shows for. */
function hasPanel(): boolean {
  return panels > 0;
}

function currentDialogBody(): HTMLElement | null {
  return dialogBody;
}

/** Whether a session's panel is drawn now, as it changes: the sign over the film's colour. */
export function useHasPanel(): boolean {
  return useSyncExternalStore(subscribe, hasPanel, hasPanel);
}

/**
 * A session's panel's own box, counted as a panel drawn while it is, and moved into the dialog's
 * place for it while that is open (isInTheDialog), else into homeRef, where it stands.
 */
export function usePanelsBox(): {
  readonly box: HTMLElement;
  readonly homeRef: RefObject<HTMLDivElement | null>;
  readonly isInTheDialog: boolean;
} {
  const [box] = useState(() => document.createElement("div"));
  const homeRef = useRef<HTMLDivElement>(null);
  const target = useSyncExternalStore(subscribe, currentDialogBody, currentDialogBody);
  useEffect(() => {
    panels += 1;
    tellChanged();
    return () => {
      panels -= 1;
      tellChanged();
    };
  }, []);
  useEffect(() => {
    (target ?? homeRef.current)?.append(box);
  }, [target, box]);
  return { box, homeRef, isInTheDialog: target !== null };
}

/** The dialog's place for the panel, body, as it is drawn: the panel moves into it. */
export function placeDialogBody(body: HTMLElement | null): void {
  if (body !== null && dialogBody !== body) {
    dialogBody = body;
    tellChanged();
  }
}

/** The dialog closed: the panel goes back to its page. */
export function forgetDialogBody(): void {
  dialogBody = null;
  tellChanged();
}

/** Sends the panel back to its page as the button that opens the dialog goes. */
export function useForgetsTheDialogBodyAsItGoes(): void {
  useEffect(() => forgetDialogBody, []);
}

/**
 * Closes the dialog over the film as the session's panel goes while it is open, its session left or
 * ended (D433 §3): the dialog goes with the sign, and the overlay is told so. Opened with no session
 * to start one (D440 §6), it waits: only a panel drawn while it is open going closes it.
 */
export function useClosedAsThePanelGoes(
  isOpen: boolean,
  openOrClose: (isNowOpen: boolean) => void,
): void {
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    let isClosed = false;
    let wasPanelDrawn = hasPanel();
    return subscribe(() => {
      const isPanelDrawn = hasPanel();
      if (!isClosed && wasPanelDrawn && !isPanelDrawn) {
        isClosed = true;
        openOrClose(false);
      }
      wasPanelDrawn = isPanelDrawn;
    });
  }, [isOpen, openOrClose]);
}
