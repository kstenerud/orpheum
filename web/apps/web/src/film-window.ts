// SPDX-License-Identifier: MPL-2.0

/*
 * The film's own window (D764): where the browser has Document picture-in-picture (Chrome and Edge on
 * a desktop), the player's ← puts the film in a window of the page's own, the video and the page's
 * caption over it, as the page draws them, rather than in the browser's picture-in-picture of the
 * video alone, which draws the caption its own way. The window is bare: the film and its caption,
 * the window's own back-to-tab and close its only controls.
 *
 * Only the nodes the page placed itself move: the kept video (film-stage-video.ts) and what its
 * caption put beside it, never a node React owns. They go back to their slot before the window
 * goes, in the same task, so the Play page never shows or unmounts without them.
 */

/** The slot each kept video was last placed in (film-stage-video.ts's placeVideo). */
const slotOfVideo = new WeakMap<HTMLVideoElement, HTMLElement>();

/** Notes that video, a page's kept video, now stands in slot, the page having placed it there. */
export function placedInItsSlot(video: HTMLVideoElement, slot: HTMLElement): void {
  slotOfVideo.set(video, slot);
}

/** Notes that video, a page's kept video, has been taken from its slot. */
export function takenFromItsSlot(video: HTMLVideoElement): void {
  slotOfVideo.delete(video);
}

/**
 * The slot video stands in as a page's kept video, whose every node the page placed itself, the
 * video and its caption's, so may move; none for a video React draws, or one let go.
 */
export function keptSlotOf(video: HTMLVideoElement): HTMLElement | undefined {
  return slotOfVideo.get(video);
}

/** The slice of the browser's Document picture-in-picture used here (Chrome 116; no DOM type yet). */
export interface DocumentPictureInPicture {
  readonly requestWindow: (options?: {
    readonly width?: number;
    readonly height?: number;
  }) => Promise<Window>;
}

/** The browser's Document picture-in-picture in page, where it has one. */
export function documentPictureInPictureOf(page: Window): DocumentPictureInPicture | undefined {
  const api: unknown = Reflect.get(page, "documentPictureInPicture");
  return isDocumentPictureInPicture(api) ? api : undefined;
}

function isDocumentPictureInPicture(api: unknown): api is DocumentPictureInPicture {
  return (
    typeof api === "object" &&
    api !== null &&
    typeof Reflect.get(api, "requestWindow") === "function"
  );
}

/** How the film's window went: its way back to the tab taken, or closed. */
export type FilmWindowGone = "toTheTab" | "closed";

/** A film's window, open. */
export interface FilmWindow {
  /** Closes it, its film back in its slot first; nothing once it has gone. */
  readonly close: () => void;
  /** Answered once it has gone, its film back in its slot: how. Closed by close, "closed". */
  readonly gone: Promise<FilmWindowGone>;
}

/**
 * How long before the window goes the opener coming forward reads as the window's way back to the
 * tab: Chrome brings the opener's tab forward first, 2 to 7 ms before, and its close brings nothing
 * forward before it goes (idiosyncrasies.md, "Chrome tells a page no reason a Document
 * picture-in-picture window went").
 */
export const BACK_TO_TAB_WITHIN_MS = 250;

/** The window's width, its height the film's shape's; the browser bounds both. */
const WINDOW_WIDTH = 480;

/**
 * Opens a film's window from opener, asked in the press, as the browser wants, and moves into it
 * what slot holds, the kept video and the caption beside it, dressed in the opener's styles.
 */
export async function openFilmWindow(
  api: DocumentPictureInPicture,
  opener: Window,
  { video, slot }: { readonly video: HTMLVideoElement; readonly slot: HTMLElement },
): Promise<FilmWindow> {
  const height =
    video.videoWidth > 0 && video.videoHeight > 0
      ? Math.round((WINDOW_WIDTH * video.videoHeight) / video.videoWidth)
      : Math.round((WINDOW_WIDTH * 9) / 16);
  const shown = await api.requestWindow({ width: WINDOW_WIDTH, height });
  return filmIn(shown, opener, slot);
}

/** Dresses shown as opener and moves slot's nodes into it; answers its going. */
function filmIn(shown: Window, opener: Window, slot: HTMLElement): FilmWindow {
  const page = shown.document;
  dressAs(page, opener.document);
  const stage = page.createElement("div");
  stage.className = "film-player__stage film-player__stage--window";
  stage.append(...slot.childNodes);
  page.body.append(stage);

  // The last time the opener came forward, shown again or focused, on the opener's clock.
  let cameForwardAt = Number.NEGATIVE_INFINITY;
  const cameForward = (): void => {
    if (opener.document.visibilityState === "visible") {
      cameForwardAt = opener.performance.now();
    }
  };
  let answer: (gone: FilmWindowGone) => void = () => undefined;
  const gone = new Promise<FilmWindowGone>((resolve) => {
    answer = resolve;
  });
  let isGone = false;
  const goHome = (how: FilmWindowGone): void => {
    if (isGone) {
      return;
    }
    isGone = true;
    opener.document.removeEventListener("visibilitychange", cameForward);
    opener.removeEventListener("focus", cameForward);
    shown.removeEventListener("pagehide", went);
    // What is still in the window, the caption's lines drawn there too; the video, if the page has
    // not placed it elsewhere since. A slot gone with its page takes nothing back.
    if (slot.isConnected) {
      slot.append(...stage.childNodes);
    } else {
      stage.replaceChildren();
    }
    answer(how);
  };
  const went = (): void => {
    const isToTheTab = opener.performance.now() - cameForwardAt <= BACK_TO_TAB_WITHIN_MS;
    goHome(isToTheTab ? "toTheTab" : "closed");
  };
  opener.document.addEventListener("visibilitychange", cameForward);
  opener.addEventListener("focus", cameForward);
  shown.addEventListener("pagehide", went);
  return {
    close: () => {
      if (isGone) {
        return;
      }
      goHome("closed");
      shown.close();
    },
    gone,
  };
}

/** Gives page opener's stylesheets and its root's attributes (its theme), so the film is drawn alike. */
function dressAs(page: Document, opener: Document): void {
  for (const attribute of opener.documentElement.attributes) {
    page.documentElement.setAttribute(attribute.name, attribute.value);
  }
  for (const sheet of opener.head.querySelectorAll('link[rel="stylesheet"], style')) {
    page.head.append(page.importNode(sheet, true));
  }
  page.body.classList.add("film-window");
}
