// SPDX-License-Identifier: MPL-2.0

/** A page's leaving or showing: persisted when it goes into, or comes back from, the back/forward cache. */
export interface PageTransition {
  // eslint-disable-next-line @typescript-eslint/naming-convention -- PageTransitionEvent's own name, which this stands in for
  readonly persisted: boolean;
}

/** A page that tells when it is hidden or shown again: a browser's document. */
export interface ShownPage {
  readonly visibilityState: "hidden" | "visible";
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/** Calls changed each time page is hidden or shown, if there is a page; returns the stopping. */
export function whenVisibilityChanges(
  page: ShownPage | undefined,
  changed: (isHidden: boolean) => void,
): () => void {
  const onVisibility = (): void => {
    if (page !== undefined) {
      changed(page.visibilityState === "hidden");
    }
  };
  page?.addEventListener("visibilitychange", onVisibility);
  return () => {
    page?.removeEventListener("visibilitychange", onVisibility);
  };
}

/** Whether a page was shown within a grace, kept for a hook to read and be told of as it changes. */
export interface ShownWithin {
  /** Whether the page shows, or was hidden less than the grace ago. */
  readonly isShown: () => boolean;
  /** Hears each change of isShown until the returned stopping; read afresh as it starts. */
  readonly subscribe: (changed: () => void) => () => void;
}

/**
 * Whether page is shown, or was hidden less than graceMs ago: true as it shows, false once it has
 * stayed hidden graceMs (at once where graceMs is 0), timed by setTimeout; with no page, shown. A page hidden as it is
 * first heard is not shown, for how long it has been is not known. The one reader of a page's
 * shown-ness that its interest and its countdowns keep to (D341 §1, §3).
 */
export function shownWithin(page: ShownPage | undefined, graceMs: number): ShownWithin {
  // With no page (drawn on the server), shown: nothing there says or counts.
  let isShown = page === undefined || page.visibilityState === "visible";
  return {
    isShown: () => isShown,
    subscribe: (changed) => {
      isShown = page === undefined || page.visibilityState === "visible";
      let lapse: ReturnType<typeof setTimeout> | undefined;
      const become = (isNowShown: boolean): void => {
        lapse = undefined;
        if (isShown !== isNowShown) {
          isShown = isNowShown;
          changed();
        }
      };
      const stopHearing = whenVisibilityChanges(page, (isHidden) => {
        clearTimeout(lapse);
        if (!isHidden) {
          become(true);
        } else if (graceMs <= 0) {
          become(false);
        } else {
          lapse = setTimeout(() => {
            become(false);
          }, graceMs);
        }
      });
      return () => {
        clearTimeout(lapse);
        stopHearing();
      };
    },
  };
}

/**
 * Calls shown each time page is shown again ("shown"), if there is a page, and each time pathBack tells
 * that the way to the core may work again ("back"), if there is one: either may find a socket dead that died
 * unseen. Returns the stopping.
 */
export function whenShownOrBack(
  page: ShownPage | undefined,
  pathBack: ((listener: () => void) => () => void) | undefined,
  shown: (why: "shown" | "back") => void,
): () => void {
  const stopHearingPage = whenVisibilityChanges(page, (isHidden) => {
    if (!isHidden) {
      shown("shown");
    }
  });
  const stopHearingPath = pathBack?.(() => {
    shown("back");
  });
  return () => {
    stopHearingPage();
    stopHearingPath?.();
  };
}

/**
 * A page's window, which tells when its page is left (pagehide: closed, reloaded, or navigated away,
 * perhaps into the back/forward cache) and when it is shown (pageshow, persisted when it comes back
 * from that cache).
 */
export interface LeftPage {
  addEventListener(type: "pagehide" | "pageshow", listener: (event: PageTransition) => void): void;
  removeEventListener(
    type: "pagehide" | "pageshow",
    listener: (event: PageTransition) => void,
  ): void;
}

/** The page and its window, as a connection is given them: what tells it is left and shown again. */
type PagesOfLeaving = Pick<PageOfConnection, "page" | "leftPage">;

/**
 * Calls left each time the page is left (pagehide), if there is a window, and returned once each time it is
 * shown again after: a page navigated away may sit in the back/forward cache with its sockets open, which
 * the core counts present until their silence limit (the owner, 2026-10-29). Shown again is any word of
 * it: a pageshow, persisted (back from that cache) or not, or the page turned visible; a phone's browser
 * can put a page away with a pagehide and hand it back with no persisted pageshow (idiosyncrasies.md, "A
 * phone's browser can hand back a page it said was left"), where waiting for one left it unconnected for
 * good. A page unloaded for real, or kept in the cache, runs nothing more, so nothing connects. Returns
 * the stopping.
 */
function whenLeftOrReturned(
  pages: PagesOfLeaving,
  left: () => void,
  returned: () => void,
): () => void {
  let isLeft = false;
  const onHide = (): void => {
    isLeft = true;
    left();
  };
  const onShown = (): void => {
    if (isLeft) {
      isLeft = false;
      returned();
    }
  };
  pages.leftPage?.addEventListener("pagehide", onHide);
  pages.leftPage?.addEventListener("pageshow", onShown);
  const stopHearingPage = whenVisibilityChanges(pages.page, (isHidden) => {
    if (!isHidden) {
      onShown();
    }
  });
  return () => {
    pages.leftPage?.removeEventListener("pagehide", onHide);
    pages.leftPage?.removeEventListener("pageshow", onShown);
    stopHearingPage();
  };
}

/** What a connection's page tells it of: shown again, the way to the core back, left and returned. */
export interface PageOfConnection {
  readonly page?: ShownPage | undefined;
  readonly pathBack?: ((listener: () => void) => () => void) | undefined;
  readonly leftPage?: LeftPage | undefined;
}

/** What a connection does as its page tells it so. */
export interface DoesAsPageChanges {
  /** The page is shown again, or the way to the core may work again: check the socket. */
  readonly shownAgain: (why: "shown" | "back") => void;
  /** The page is left: give the socket up at once, so the core counts the device gone. */
  readonly left: () => void;
  /** The page is shown again after it was left, by any word of it: connect again at once. */
  readonly returned: () => void;
}

/**
 * Has does hear its page shown again, the way to the core back, and the page left and returned: the
 * one way a page's sockets hear of their page, the session's and the live connection's alike (the
 * owner, 2026-10-29: one kind of decision, one path). Returns the stopping.
 */
export function whenPageChanges(of: PageOfConnection, does: DoesAsPageChanges): () => void {
  const stopShown = whenShownOrBack(of.page, of.pathBack, does.shownAgain);
  const stopLeft = whenLeftOrReturned(of, does.left, does.returned);
  return () => {
    stopShown();
    stopLeft();
  };
}
