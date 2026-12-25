// SPDX-License-Identifier: MPL-2.0

/**
 * The Debug drawer's Keys heard, its behaviour (the owner, 2026-12-25; `keys-heard.tsx` draws it).
 */

import { useEffect, useState } from "react";

import { keyCodeOf } from "./input-buttons.ts";

/** What became of a key the page heard. */
export type KeyOutcome = "acted" | "browsers" | "stopped";

/** One key the page heard, as the Debug drawer lists it. */
export interface HeardKey {
  /** Counts the keys heard since the page opened: each row's own, as React keys them. */
  readonly number: number;
  readonly key: string;
  readonly code: string;
  readonly keyCode: number;
  readonly outcome: KeyOutcome;
  readonly focusBefore: string;
  readonly focusAfter: string;
}

/** How many of the latest keys the list keeps. */
const keysKept = 8;

/** How many characters of a control's name the list shows. */
const nameShown = 24;

/** What has focus, named as a person finds it on the page: its label, else its text, else its tag. */
function focusedName(): string {
  const focused = document.activeElement;
  if (focused === null || focused === document.body) {
    return "—";
  }
  const name = focused.getAttribute("aria-label") ?? focused.textContent.trim();
  return name === "" ? focused.tagName.toLowerCase() : name.slice(0, nameShown);
}

/**
 * Hears every keydown at the window's capture, before anything of the app's, and again at the
 * window's bubble, after all of it (input-commands.ts listens on the document): one the app acted on
 * has its default prevented by then; one that never reaches the bubble was stopped on its way. Says
 * each to onHeard once its focus has moved. Returns the stopping.
 */
function listenForKeys(onHeard: (heard: Omit<HeardKey, "number">) => void): () => void {
  let pending: { readonly event: KeyboardEvent; readonly focusBefore: string } | undefined;
  let didReachEnd = false;
  const told = (): void => {
    if (pending === undefined) {
      return;
    }
    const { event, focusBefore } = pending;
    pending = undefined;
    let outcome: KeyOutcome = "stopped";
    if (didReachEnd) {
      outcome = event.defaultPrevented ? "acted" : "browsers";
    }
    onHeard({
      key: event.key,
      code: event.code,
      keyCode: keyCodeOf(event),
      outcome,
      focusBefore,
      focusAfter: focusedName(),
    });
  };
  const atCapture = (event: KeyboardEvent): void => {
    told();
    pending = { event, focusBefore: focusedName() };
    didReachEnd = false;
    setTimeout(told, 0);
  };
  const atBubble = (): void => {
    didReachEnd = true;
  };
  window.addEventListener("keydown", atCapture, true);
  window.addEventListener("keydown", atBubble);
  return () => {
    window.removeEventListener("keydown", atCapture, true);
    window.removeEventListener("keydown", atBubble);
  };
}

/** Whether this page has the keys now: the browser's focus is in it, kept as it comes and goes. */
function useHasTheKeys(): boolean {
  const [hasTheKeys, setHasTheKeys] = useState(() => document.hasFocus());
  useEffect(() => {
    const read = (): void => {
      setHasTheKeys(document.hasFocus());
    };
    window.addEventListener("focus", read);
    window.addEventListener("blur", read);
    return () => {
      window.removeEventListener("focus", read);
      window.removeEventListener("blur", read);
    };
  }, []);
  return hasTheKeys;
}

/** The keys heard since the view drew, newest first, and whether the page has the keys now. */
export function useKeysHeard(): {
  readonly heard: readonly HeardKey[];
  readonly hasTheKeys: boolean;
} {
  const [heard, setHeard] = useState<readonly HeardKey[]>([]);
  const hasTheKeys = useHasTheKeys();
  useEffect(() => {
    let count = 0;
    return listenForKeys((key) => {
      count += 1;
      const number = count;
      setHeard((before) => [{ ...key, number }, ...before].slice(0, keysKept));
    });
  }, []);
  return { heard, hasTheKeys };
}
