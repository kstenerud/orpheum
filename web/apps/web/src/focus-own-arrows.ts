// SPDX-License-Identifier: MPL-2.0

/**
 * Which arrows an element keeps for itself rather than the focus engine (focus-engine.ts): a text
 * field's by its caret, a range's Left and Right, and what an element's own marks say.
 */

import type { Direction } from "./input-buttons.ts";

/** Where a text field's caret stands, as an arrow reads it. */
export interface Caret {
  /** Whether the field is one line (an input) rather than several (a textarea). */
  readonly isSingleLine: boolean;
  /** The selection's start and end, or undefined where the field has none (a number input). */
  readonly selectionStart: number | undefined;
  readonly selectionEnd: number | undefined;
  readonly valueLength: number;
}

/**
 * Whether an arrow in direction is the text field's own, to move its caret, rather than ours, to
 * move focus out (the usual TV practice, the owner, 2026-10-25): Left and Up are ours at the value's
 * start, Right and Down at its end, with nothing selected; Up and Down always leave a one-line field.
 */
export function isArrowTheFields(direction: Direction, caret: Caret): boolean {
  if (caret.isSingleLine && (direction === "up" || direction === "down")) {
    return false;
  }
  const { selectionStart, selectionEnd } = caret;
  if (selectionStart === undefined || selectionEnd === undefined) {
    return true;
  }
  if (selectionStart !== selectionEnd) {
    return true;
  }
  const isBackward = direction === "left" || direction === "up";
  return isBackward ? selectionStart > 0 : selectionEnd < caret.valueLength;
}

/** The input types whose value is text with a caret. */
const textInputTypes: readonly string[] = ["text", "search", "url", "tel", "email", "password"];

/** The caret of element, where it is a text field; undefined for anything else. */
export function caretOf(element: Element): Caret | undefined {
  if (element instanceof HTMLTextAreaElement) {
    return {
      isSingleLine: false,
      selectionStart: element.selectionStart,
      selectionEnd: element.selectionEnd,
      valueLength: element.value.length,
    };
  }
  if (element instanceof HTMLInputElement && textInputTypes.includes(element.type)) {
    return {
      isSingleLine: true,
      selectionStart: element.selectionStart ?? undefined,
      selectionEnd: element.selectionEnd ?? undefined,
      valueLength: element.value.length,
    };
  }
  return undefined;
}

/**
 * The attribute that marks what keeps every arrow pressed in it, one that finds nothing its way too:
 * the player's overlay over a film, which fills the window with nothing to scroll. An arrow left to
 * the browser there was moved by a Fire TV's Silk itself, by its own spatial navigation, to whatever
 * it found: Right from the way back, alone in its row, went down to "Forward 10 s" (the owner,
 * 2026-11-28; idiosyncrasies.md, Silk's spatial navigation mode).
 */
export const holdsArrowsAttribute = "data-focus-holds-arrows";

/**
 * The attribute that marks a range whose Left and Right are commands, not its own steps: a player's
 * scrub bar, whose arrows the player answers by seeking (player-overlay.tsx), as a TV's player does.
 */
export const arrowsAreCommandsAttribute = "data-focus-arrows-are-commands";

/**
 * Whether an arrow in direction is element's own rather than ours: a text field's, by its caret
 * (isArrowTheFields), and every arrow while it composes; a range's Left and Right, which move its
 * value, Up and Down leaving it, but a range marked arrowsAreCommandsAttribute.
 */
export function isArrowTheElements(
  element: Element,
  direction: Direction,
  isComposing: boolean,
): boolean {
  const caret = caretOf(element);
  if (caret !== undefined) {
    return isComposing || isArrowTheFields(direction, caret);
  }
  const isAcross = direction === "left" || direction === "right";
  return (
    element instanceof HTMLInputElement &&
    element.type === "range" &&
    isAcross &&
    !element.hasAttribute(arrowsAreCommandsAttribute)
  );
}
