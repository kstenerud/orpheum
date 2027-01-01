// SPDX-License-Identifier: MPL-2.0

/**
 * A text field's on-screen keyboard comes up only when a person chooses the field: OK on it, or a tap
 * (D846). A field focus reaches by script, an arrow's move or a page's own, holds its keyboard down
 * (`inputmode="none"`, which a phone's and a television's browser honour and a desktop's ignores), so
 * a remote moving through a form is never stopped by a keyboard it must close with Back at each field
 * (the owner, 2026-12-25). Every script focus goes through focus-navigation.ts, which holds it here.
 *
 * A television's browser holds nothing: it already waits for OK before its keyboard comes up, and
 * Silk on a Fire TV keeps OK on a text field for itself, never passing it to the page, so a field
 * held there could never be opened (D847).
 */

import { caretOf } from "./focus-own-arrows.ts";
import { layoutNow } from "./layout-decision.ts";

/** The fields whose keyboard is held, each with the inputmode it had before, null for none. */
const heldInputModes = new WeakMap<HTMLElement, string | null>();

/** Whether the document listens for a held field's tap and its leaving. */
let isListening = false;

/**
 * Holds element's keyboard down as focus arrives on it by script, where it is a text field that has
 * no focus yet, off a television: one that has it keeps the keyboard the person opened.
 */
export function holdTheKeyboard(element: HTMLElement): void {
  if (
    layoutNow().form === "television" ||
    caretOf(element) === undefined ||
    heldInputModes.has(element) ||
    document.activeElement === element
  ) {
    return;
  }
  heldInputModes.set(element, element.getAttribute("inputmode"));
  element.setAttribute("inputmode", "none");
  listenForTheRelease();
}

/** Whether element is a field whose keyboard is held, which OK opens (focus-press.ts). */
export function isKeyboardHeld(element: HTMLElement): boolean {
  return heldInputModes.has(element);
}

/**
 * Brings element's keyboard up, as OK on it asks: its own inputmode given back, and the keyboard shown
 * where the browser lets a page show it (Chromium's VirtualKeyboard, which a key's press allows).
 */
export function openTheKeyboard(element: HTMLElement): void {
  releaseTheKeyboard(element);
  const keyboard = "virtualKeyboard" in navigator ? navigator.virtualKeyboard : undefined;
  if (isKeyboardShowing(keyboard)) {
    keyboard.show();
  }
}

/** Gives element back its own inputmode, the one its page set or none. */
function releaseTheKeyboard(element: HTMLElement): void {
  const own = heldInputModes.get(element);
  if (own === undefined) {
    return;
  }
  heldInputModes.delete(element);
  if (own === null) {
    element.removeAttribute("inputmode");
  } else {
    element.setAttribute("inputmode", own);
  }
}

/**
 * Releases a held field when it is tapped, so the tap's keyboard comes up, when it is typed into, and
 * when focus leaves it.
 */
function listenForTheRelease(): void {
  if (isListening) {
    return;
  }
  isListening = true;
  const release = (event: Event): void => {
    if (event.target instanceof HTMLElement) {
      releaseTheKeyboard(event.target);
    }
  };
  document.addEventListener("pointerdown", release, true);
  document.addEventListener("focusout", release, true);
  // Typing on a keyboard of its own chose the field: its Enter then submits, as a form's does.
  document.addEventListener("input", release, true);
}

/** What shows the keyboard: Chromium's navigator.virtualKeyboard, which TypeScript does not know. */
interface KeyboardShowing {
  readonly show: () => void;
}

function isKeyboardShowing(value: unknown): value is KeyboardShowing {
  return (
    typeof value === "object" &&
    value !== null &&
    "show" in value &&
    typeof value.show === "function"
  );
}
