// SPDX-License-Identifier: MPL-2.0

/**
 * What a screen tells the input layer (input-layer.tsx), and the hooks it tells it by: where Back
 * goes up to, the commands it hears, the browser's media controls it offers as commands, and the
 * list it draws through to the entry focus returns to.
 */

import {
  use,
  useCallback,
  useEffect,
  useRef,
  createContext,
  type Context,
  type RefObject,
} from "react";

import { isFullScreenLeaveAsked } from "./film-fullscreen.ts";
import { asFocusNote } from "./focus-memory.ts";
import type { Command } from "./input-buttons.ts";
import {
  hearMediaSeeks,
  onCommand,
  type CommandDetail,
  type CommandHold,
  type CommandSource,
  type MediaTracks,
} from "./input-commands.ts";
import { useLatest } from "./latest.ts";
import { routeHref, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import type { Pages } from "./use-pages.ts";

/** What a screen tells the input layer. */
export interface InputTold {
  /** Where the page's own Back goes up to where the history has no entry of this app's before. */
  readonly backUpRef: RefObject<Route | undefined>;
  /** Offers a command as though pressed: the Media Session's seeking. */
  readonly dispatch: (command: Command, source: CommandSource, hold?: CommandHold) => boolean;
  /** Where the last command came from, undefined where none has. */
  readonly lastSource: () => CommandSource | undefined;
}

/** The input layer's ways, where one runs; a screen rendered alone in a test has none. */
export const InputContext: Context<InputTold | undefined> = createContext<InputTold | undefined>(
  undefined,
);

/**
 * Tells the input layer where the page's Back goes up to (the page's Up), so a remote's Back
 * goes where the page's own does while the page shows.
 */
export function useBackTarget(up: Route): void {
  const told = use(InputContext);
  const href = routeHref(up);
  const upRef = useLatest(up);
  useEffect(() => {
    if (told === undefined) {
      return undefined;
    }
    const { backUpRef } = told;
    const mine = upRef.current;
    backUpRef.current = mine;
    return () => {
      if (backUpRef.current === mine) {
        backUpRef.current = undefined;
      }
    };
  }, [told, href, upRef]);
}

/**
 * Offers Back where the browser leaves full screen unasked while isOn (isFullScreenLeaveAsked): a
 * Fire TV's Back in full screen, which Silk takes for itself and keeps from the page (D407 §7). The
 * television's film fills the window still (play.tsx's useWholeWindow), so the press does what the
 * page's Back does: it hides the player's controls where they show, else leaves the film
 * (ui-audit-2026-11-04.md §3: "Back hides the controls if they are shown, else leaves; never a
 * third state"). Full screen left because the page took its element away is no one's press.
 */
export function useFullScreenLeftAsBack(isOn: boolean): void {
  const told = use(InputContext);
  useEffect(() => {
    if (!isOn || told === undefined) {
      return undefined;
    }
    let shown = document.fullscreenElement;
    const changed = (): void => {
      const wasShown = shown;
      shown = document.fullscreenElement;
      if (shown instanceof Element || isFullScreenLeaveAsked(document)) {
        return;
      }
      if (wasShown instanceof Element && wasShown.isConnected) {
        told.dispatch("back", "key");
      }
    };
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
    };
  }, [told, isOn]);
}

/**
 * Offers the browser's media controls' seeking as commands while mounted, and their previous and
 * next track while tracks has them (input-commands.ts).
 */
export function useMediaSeeks(tracks: MediaTracks = {}): void {
  const told = use(InputContext);
  const { hasPrevious, hasNext, hasSeeks } = tracks;
  useEffect(
    () =>
      told === undefined
        ? undefined
        : hearMediaSeeks(told.dispatch, {
            hasPrevious: hasPrevious === true,
            hasNext: hasNext === true,
            hasSeeks: hasSeeks !== false,
          }),
    [told, hasPrevious, hasNext, hasSeeks],
  );
}

/** What a hearing of the browser's media controls' play and pause gives: its last action, and its stopping. */
export interface HeardPlayPause<A> {
  readonly lastAction: () => A | undefined;
  readonly stop: () => void;
}

/**
 * Has hear offer the browser's media controls' play and pause as commands while a film is shown
 * (hearMediaPlayPause, player-commands.ts); undefined while there is none, the browser then keeping
 * its own answer. hear is held as given: a new one hears again. Returns the reading of the last
 * action, for the reports' context: the same function for the whole of the film's life.
 */
export function useMediaPlayPause<A>(
  hear:
    | ((dispatch: (command: Command, source: CommandSource) => boolean) => HeardPlayPause<A>)
    | undefined,
): () => A | undefined {
  const told = use(InputContext);
  const lastActionRef = useRef<(() => A | undefined) | undefined>(undefined);
  useEffect(() => {
    if (told === undefined || hear === undefined) {
      return undefined;
    }
    const heard = hear(told.dispatch);
    lastActionRef.current = heard.lastAction;
    return () => {
      lastActionRef.current = undefined;
      heard.stop();
    };
  }, [told, hear]);
  return useCallback(() => lastActionRef.current?.(), []);
}

/**
 * Hears the commands offered at target (an element's ref, or the document) while mounted, the latest
 * handler each time; capture hears them before what has focus does. The latest is the drawn page's
 * from the moment it is drawn (useLatest): a Fire TV's Back that soon after Up showed the player's
 * controls was answered by the handler of the controls still hidden, leaving the film (the overlay's
 * browser test, 2026-11-05).
 */
export function useCommands(
  target: RefObject<Element | null> | "document",
  handler: (detail: CommandDetail, event: Event) => void,
  options: { readonly isCapture?: boolean } = {},
): void {
  const handlerRef = useLatest(handler);
  const isCapture = options.isCapture === true;
  useEffect(() => {
    const element = target === "document" ? document : target.current;
    if (element === null) {
      return undefined;
    }
    return onCommand(
      element,
      (detail, event) => {
        handlerRef.current(detail, event);
      },
      { isCapture },
    );
  }, [target, isCapture, handlerRef]);
}

/**
 * Answers the commands offered at target that isAnswered says are its own, where nothing nearer
 * what has focus answered them first: the command is taken, so nothing further out answers it too,
 * and answer runs. What a part of the navigation does at a key is said this way and no other
 * (navigation-duplications.test.ts).
 */
export function useCommandAnswered(
  target: RefObject<Element | null> | "document",
  isAnswered: (command: Command, event: Event) => boolean,
  answer: (command: Command) => void,
): void {
  useCommands(target, (detail, event) => {
    if (!event.defaultPrevented && isAnswered(detail.command, event)) {
      event.preventDefault();
      answer(detail.command);
    }
  });
}

/**
 * Draws a list, once it is read, through the entry whose link had focus when its page was left,
 * where Back returns to it, so the input layer's watch for that link (keepFocusOnEntries) finds it
 * and focuses it while the rest is still drawn in pieces: a series on the Series list's second page
 * left Back at the list's top, nothing focused (the owner's Fire TV, 2026-10-29). hrefOf is an
 * entry's link's address.
 */
export function useListDrawsToFocusNoted<T>(pages: Pages<T>, hrefOf: (item: T) => string): void {
  const { navigation } = useServices();
  const { held, drawThrough } = pages;
  const isLookedRef = useRef(false);
  useEffect(() => {
    if (isLookedRef.current || held === undefined) {
      return;
    }
    isLookedRef.current = true;
    const href = asFocusNote(navigation.entryNote())?.href;
    const place = href === undefined ? -1 : held.findIndex((item) => hrefOf(item) === href);
    if (place >= 0) {
      drawThrough(place + 1);
    }
  }, [held, drawThrough, hrefOf, navigation]);
}
