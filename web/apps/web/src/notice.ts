// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, useSyncExternalStore } from "react";

import type { Navigation } from "./navigation.ts";
import type { ReportedPlayback } from "./reported-playback.ts";
import type { EndedSession } from "./together-ended-session.ts";
import type { MovedAway } from "./together-storage.ts";

/**
 * A word for the person on the page they are taken to, such as why what they were in ended (the
 * owner, 2026-10-29: a signed-in guest whose Watch Together session ended is taken home, "maybe with
 * a popup telling them that the play together session ended"). One at a time, in this tab: a new one
 * replaces the last. The shell shows it, a pop-up (notice-note.tsx), until it is closed or the screen
 * changes.
 */
export interface Notice {
  /** What it says, in the person's words. */
  readonly text: string;
  /**
   * The Watch Together session its host ended, where that is what it tells, drawn as that session's
   * own pop-up (together-ended.tsx's SessionEndedDialog), which says it by its host's name.
   */
  readonly ended?: EndedSession | undefined;
  /**
   * Reads the player's state as Report a problem is chosen, where the notice offers one beside its OK
   * (D761 §8): undefined where the page holds no film's playback to say.
   */
  readonly report?: (() => ReportedPlayback | undefined) | undefined;
  /**
   * The place in a Watch Together session that moved away from this device, where that is what it
   * tells, which the notice offers to take back beside its OK (D870).
   */
  readonly moved?: MovedAway | undefined;
  /**
   * The film the notice offers to play again, from where it was left, beside its OK: the one a host's
   * Watch Together session played as a restart of the server ended it (D875 §15).
   */
  readonly play?: number | undefined;
}

let shown: Notice | undefined;
const listeners = new Set<() => void>();

function tellChanged(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Shows text as the notice, in place of any before it, of the session ended where it tells one. */
export function showNotice(text: string, ended?: EndedSession): void {
  shown = ended === undefined ? { text } : { text, ended };
  tellChanged();
}

/**
 * Shows text as the notice, in place of any before it, offering Report a problem beside its OK, the
 * report carrying the player's state report reads as it is chosen (D761 §8): what went wrong while
 * the film played, said while the evidence is fresh.
 */
export function showNoticeOfferingReport(
  text: string,
  report: () => ReportedPlayback | undefined,
): void {
  shown = { text, report };
  tellChanged();
}

/**
 * Takes the page home, in its place, and shows text there as the notice: once home, so the notice
 * pops up on the screen it stays on (notice-note.tsx). A page holding entries over itself, as Play
 * does while something is open over it, goes home only once the browser has stepped back off them;
 * a notice shown before then would go as the screen changed. What ended under the page has nowhere
 * better to go: a signed-in guest's Watch Together session, a cast the server no longer knows (D386
 * §2). Of a session, the notice is the one of its end, about.ended, or of the place that moved away
 * from here, about.moved, offering it back (D870); or of a session lost with the film about.play,
 * offering to play it again (D875 §15).
 */
export function homeTold(
  navigation: Pick<Navigation, "replace" | "whenNoneHeld">,
  text: string,
  about: {
    readonly ended?: EndedSession | undefined;
    readonly moved?: MovedAway | undefined;
    readonly play?: number | undefined;
  } = {},
): void {
  navigation.replace({ screen: "home" });
  // After the replace, which waits as this does, in the order asked.
  navigation.whenNoneHeld(() => {
    const { ended, moved, play } = about;
    if (moved === undefined && play === undefined) {
      showNotice(text, ended);
      return;
    }
    shown = { text, moved, play };
    tellChanged();
  });
}

/** Takes notice away, when it is still the one shown. */
export function dismissNotice(notice: Notice): void {
  if (shown !== notice) {
    return;
  }
  shown = undefined;
  tellChanged();
}

/** The notice shown now, if any. */
export function currentNotice(): Notice | undefined {
  return shown;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The notice shown now, re-rendering as one is shown or taken away. */
function useNotice(): Notice | undefined {
  return useSyncExternalStore(subscribe, currentNotice, currentNotice);
}

/**
 * The notice shown now while the screen is still the one it was first shown on, screen naming it;
 * undefined once the screen changes, when the notice is taken away (dismissNotice).
 */
export function useNoticeOnItsScreen(screen: string): Notice | undefined {
  const notice = useNotice();
  const [seen, setSeen] = useState<{ notice: Notice; screen: string } | undefined>(undefined);
  if (notice !== undefined && seen?.notice !== notice) {
    setSeen({ notice, screen });
  }
  const isLeftBehind = notice !== undefined && seen?.notice === notice && seen.screen !== screen;
  useEffect(() => {
    if (isLeftBehind) {
      dismissNotice(notice);
    }
  }, [isLeftBehind, notice]);
  return isLeftBehind ? undefined : notice;
}
