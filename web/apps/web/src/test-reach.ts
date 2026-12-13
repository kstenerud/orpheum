// SPDX-License-Identifier: MPL-2.0

/**
 * What a remote's arrows reach from a control, for the walks of test-walk.tsx: each arrow pressed
 * from each control reached in turn, as a person presses them.
 */

import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/** The arrows a walk tries from each control it reaches. */
const arrows = ["{ArrowUp}", "{ArrowDown}", "{ArrowLeft}", "{ArrowRight}"] as const;

/**
 * How many presses of one arrow a walk makes while each only scrolls the page through text, before
 * it takes the arrow to lead nowhere more: three screens' reading.
 */
const readingPresses = 4;

/** Where the caret stands in what has focus, a text field; undefined in anything else. */
function caretNow(): number | undefined {
  const focused = document.activeElement;
  return focused instanceof HTMLInputElement ? (focused.selectionStart ?? undefined) : undefined;
}

/** How many characters what has focus, a text field, holds; 0 for anything else. */
function typedLength(): number {
  const focused = document.activeElement;
  return focused instanceof HTMLInputElement ? focused.value.length : 0;
}

/**
 * Presses arrow until focus moves, or a press neither scrolls the page nor moves a field's caret: at
 * most readingPresses times through text, and once more than a field holds characters, as a person
 * crosses a stepper's number to its + (stepper.tsx; D694).
 */
async function pressThroughText(
  arrow: string,
  press: (keys: string) => Promise<void>,
): Promise<void> {
  const before = document.activeElement;
  const most = Math.max(readingPresses, typedLength() + 1);
  for (let pressed = 0; pressed < most; pressed += 1) {
    const scrolled = window.scrollY;
    const caret = caretNow();
    await press(arrow);
    const isStill = window.scrollY === scrolled && caretNow() === caret;
    if (document.activeElement !== before || isStill) {
      return;
    }
  }
}

/**
 * Every element an arrow reaches from start, following each arrow from each element reached in turn,
 * pressed as a remote's keys are by press, again while a press scrolls through text: what a person
 * can get to on the page.
 */
export async function reachedFrom(
  start: HTMLElement,
  press: (keys: string) => Promise<void>,
): Promise<Set<Element>> {
  const reached = new Set<Element>([start]);
  const waiting: HTMLElement[] = [start];
  // A walk whose page is gone, its test over (timed out), presses nothing more: walking on, it
  // pressed keys into the next test's page, which then saw seeks it never made (2026-10-25).
  const pressOnItsPage = async (keys: string): Promise<void> => {
    if (start.isConnected) {
      await press(keys);
    }
  };
  for (
    let next = waiting.shift();
    next !== undefined && start.isConnected;
    next = waiting.shift()
  ) {
    for (const arrow of arrows) {
      focusWithTheBrowsersRing(next);
      await pressThroughText(arrow, pressOnItsPage);
      const now = document.activeElement;
      if (now instanceof HTMLElement && now !== document.body && !reached.has(now)) {
        reached.add(now);
        waiting.push(now);
      }
    }
  }
  return reached;
}
