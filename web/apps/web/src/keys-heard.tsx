// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { keyCodeOf } from "./input-buttons.ts";

/** What became of a key the page heard. */
type KeyOutcome = "acted" | "browsers" | "stopped";

/** One key the page heard, as the Debug drawer lists it. */
interface HeardKey {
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

/**
 * The Debug drawer's Keys heard (the owner, 2026-12-25): the latest keys the page heard, newest
 * first, each with its key, code and key code, whether the app acted on it, left it to the browser or
 * had it stopped on its way, and where focus was before and after; and whether the page has the keys
 * now. It tells a browser that never hands the page a key from one whose keys the app drops, as TV
 * Bro's Direct navigation on the TCL left unclear.
 */
export function KeysHeard(): JSX.Element {
  const { t } = useTranslation();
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
  return (
    <section aria-labelledby="keys-heard-heading">
      <h3 id="keys-heard-heading">{t("debugTools.keysHeard")}</h3>
      <p>{t(hasTheKeys ? "debugTools.hasTheKeys" : "debugTools.lacksTheKeys")}</p>
      {heard.length === 0 ? (
        <p>{t("debugTools.noKeysHeard")}</p>
      ) : (
        <ol className="keys-heard">
          {heard.map((each) => (
            <li key={each.number}>
              {t("debugTools.keyHeard", {
                key: each.key,
                code: each.code,
                keyCode: each.keyCode,
                outcome: t(`debugTools.keyOutcome.${each.outcome}`),
                before: each.focusBefore,
                after: each.focusAfter,
              })}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
