// SPDX-License-Identifier: MPL-2.0

/**
 * Where a start's time went before its player asked the server how its film plays: a start's wait
 * was told as one number from the ask to the picture, and the time before the ask, the route's
 * change, the Play screen's code and its page's drawing, was told by nothing (the owner, 2026-12-06,
 * "measure where the time goes"). Noted here as each happens, on the page's clock, and taken once,
 * by the decision of the start they lead to (decision-times.ts).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useState } from "react";

/** The start's fields these marks give its report. */
export type BeforeAsk = Pick<
  components["schemas"]["StartupBody"],
  "pressedBeforeAskMs" | "screenCodeMs" | "mountedBeforeAskMs"
>;

/** A screen's code's last load: when it began and ended, from performance.now(). */
interface CodeLoad {
  readonly startedMs: number;
  readonly endedMs: number;
}

/**
 * The marks of the start under way: when the way to its Play page began, and when that page
 * mounted, from performance.now(); undefined once a decision took them.
 */
let entered: { readonly enteredMs: number; mountedMs: number | undefined } | undefined;
/** The Play screen's code's last load, whenever it was. */
let playCodeLoad: CodeLoad | undefined;

/**
 * Notes that the way to a Play page began at enteredMs: the route's change to it, in the task of the
 * press that changed it, or 0 for a page loaded at it, its navigation's start.
 */
export function noteStartEntered(enteredMs: number): void {
  entered = { enteredMs, mountedMs: undefined };
}

/** Notes that the Play page mounted at mountedMs; a page mounted before its way began, kept for another film, is not its. */
export function noteStartMounted(mountedMs: number): void {
  if (entered !== undefined && mountedMs >= entered.enteredMs) {
    entered.mountedMs = mountedMs;
  }
}

/** Notes when the player's page mounted, its first render's time (noteStartMounted). */
export function useStartMounted(): void {
  const [mountedMs] = useState(() => performance.now());
  noteStartMounted(mountedMs);
}

/** Notes a screen's code's load, of which only the Play screen's is kept. */
export function noteScreenCodeLoaded(screen: string, startedMs: number, endedMs: number): void {
  if (screen === "play") {
    playCodeLoad = { startedMs, endedMs };
  }
}

/**
 * The marks of the start whose player asked at askedMs, each in whole ms: from the way's beginning
 * to the ask (pressedBeforeAskMs), the Play screen's code's load after that beginning, 0 where it
 * was loaded before (screenCodeMs), and from the page's mounting to the ask (mountedBeforeAskMs).
 * Taken once: undefined when no way began before askedMs, as for a warm-up asked before its press,
 * which leaves them for the start the press makes.
 */
export function takeStartMarks(askedMs: number): BeforeAsk | undefined {
  if (entered === undefined || entered.enteredMs > askedMs) {
    return undefined;
  }
  const { enteredMs, mountedMs } = entered;
  entered = undefined;
  const code = playCodeLoad;
  const codeMs =
    code === undefined || code.endedMs < enteredMs
      ? 0
      : code.endedMs - Math.max(code.startedMs, enteredMs);
  return {
    pressedBeforeAskMs: Math.round(askedMs - enteredMs),
    screenCodeMs: Math.max(0, Math.round(codeMs)),
    ...(mountedMs === undefined
      ? {}
      : { mountedBeforeAskMs: Math.max(0, Math.round(askedMs - mountedMs)) }),
  };
}
