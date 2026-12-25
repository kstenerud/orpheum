// SPDX-License-Identifier: MPL-2.0

/**
 * Pressing what has focus, as OK on a remote or a controller does (controller-input-2026-10-25.md
 * §6.1): the input layer's press, beside its arrows' moves (focus-navigation.ts).
 */

import { isKeyboardHeld, openTheKeyboard } from "./field-keyboard.ts";

/** The input types whose value is typed. */
const typedInputTypes: readonly string[] = [
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
];

/** The input types whose Enter is the browser's own: a typed one's submits its form, a button's presses. */
const enterOwnInputTypes: readonly string[] = [
  ...typedInputTypes,
  "submit",
  "button",
  "reset",
  "image",
];

/** Whether a key's Enter on element is the browser's own to act on: a link's, a button's, a form's. */
function isEntersOwn(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement) {
    return enterOwnInputTypes.includes(element.type);
  }
  return (
    element instanceof HTMLAnchorElement ||
    element instanceof HTMLButtonElement ||
    element instanceof HTMLTextAreaElement ||
    element.tagName === "SUMMARY"
  );
}

/**
 * Presses what has focus, as OK on a remote or a controller does: a text field an arrow reached has
 * its keyboard brought up (field-keyboard.ts), a list's choices opened by a key,
 * its next chosen by a controller, anything else clicked. A key's Enter is left to the browser where it acts on its own (a link, a button, a
 * text field submitting its form), and a controller's OK does nothing to a text field, whose typing
 * is the keyboard's; a checkbox, which a browser's Enter does not tick, is clicked. Whether it
 * pressed anything.
 */
export function pressFocused(isFromAController: boolean): boolean {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || focused === document.body) {
    return false;
  }
  if (focused instanceof HTMLSelectElement) {
    return isFromAController ? chooseNext(focused) : openChoices(focused);
  }
  if (isKeyboardHeld(focused)) {
    // A field an arrow reached: OK chooses it, its keyboard coming up, and submits nothing (D846).
    openTheKeyboard(focused);
    return true;
  }
  if (!isFromAController && isEntersOwn(focused)) {
    return false;
  }
  if (focused instanceof HTMLTextAreaElement || isTextInput(focused)) {
    return false;
  }
  focused.click();
  return true;
}

/** Whether element is an input whose value is typed. */
function isTextInput(element: HTMLElement): boolean {
  return element instanceof HTMLInputElement && typedInputTypes.includes(element.type);
}

/**
 * Opens a list's choices, where the browser lets a page (showPicker, which wants a key's press): a
 * remote's OK is the only way a TV opens one; else chooses the next.
 */
function openChoices(select: HTMLSelectElement): boolean {
  try {
    select.showPicker();
    return true;
  } catch {
    return chooseNext(select);
  }
}

/**
 * Chooses select's next choice, after the last the first, telling the page as a choice made does;
 * whether it could. A controller's OK does this in place of opening the choices: its press is no
 * activation a browser opens them by (the HTML standard's are keys and pointers), and a list a key's
 * recent press let open would stay open, its own popup out of the controller's reach.
 */
function chooseNext(select: HTMLSelectElement): boolean {
  const count = select.options.length;
  if (count < 2) {
    return false;
  }
  // eslint-disable-next-line no-param-reassign -- choosing is what the press asks of the list
  select.selectedIndex = (select.selectedIndex + 1) % count;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
