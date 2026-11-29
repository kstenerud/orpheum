// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "./problem.ts";

/** What a page's uncaught failures are heard from: its window. */
export type UncaughtTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/**
 * Reports each failure the page does not catch, an error thrown to the top or a promise's rejection
 * no one handled, as reportFailure does, so it reaches the core's log within the same bounds (500
 * characters, failuresSentMost a page load): nothing the page did not catch reached the server
 * (D590 §2). A failure while reporting one is dropped, never reported, or one failure would report
 * another. Returns the letting go of target.
 */
export function reportUncaught(target: UncaughtTarget): () => void {
  // A target is heard once: the loader hears its window, and the client it then runs in the same page
  // asks for the same, which would report each failure twice.
  const heard = lettingGoOf.get(target);
  if (heard !== undefined) {
    return heard;
  }
  const report = (cause: unknown, consoleLead: string): void => {
    try {
      reportFailure(cause, consoleLead);
    } catch {
      // Dropped: a failure to report is never reported itself.
    }
  };
  const onError = (event: Event): void => {
    const error: unknown = Reflect.get(event, "error");
    const message: unknown = Reflect.get(event, "message");
    // A script of another origin's error carries no error, its message only ("Script error.").
    report(error ?? message, "Orpheum: the page did not catch a failure");
  };
  const onRejection = (event: Event): void => {
    report(Reflect.get(event, "reason"), "Orpheum: a promise's failure was not handled");
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  const letGo = (): void => {
    lettingGoOf.delete(target);
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
  lettingGoOf.set(target, letGo);
  return letGo;
}

/** Each target heard, with its letting go. */
const lettingGoOf = new WeakMap<UncaughtTarget, () => void>();
