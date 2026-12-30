// SPDX-License-Identifier: MPL-2.0

import { artUrl, type ArtSize } from "@orpheum/sdk/client";
import { useEffect, useState } from "react";

import { askedAgainQuery } from "./kept-images.ts";
import { useBackgroundChangesPoller, type AskOutcome, type Poller } from "./polling.ts";
import { useIsSignedInOrMember } from "./who-is-here.ts";
import { suspectWorker } from "./worker-bypassed-note.ts";

// A poster's or a still's image (poster.tsx), asked for again while it does not load, and a
// tile's art fetched ahead of its tile.

/**
 * The address an image is shown by, undefined for its blank, what its img does when it fails, and
 * whether it has loaded.
 */
export interface ArtShown {
  readonly url: string | undefined;
  /**
   * An img's srcSet of the image in each of sizes, by its width, asked for again as url is. The
   * server answers a size not yet made with the nearest one it holds, and no size while it holds
   * none (D212 §3), so each loads or fails as url does, and the same ask brings them back.
   */
  readonly srcSetOf: (sizes: readonly (readonly [ArtSize, number])[]) => string;
  readonly onError: () => void;
  /** Whether the image at url has loaded, so it is drawn; what its img does when it loads. */
  readonly isDrawn: boolean;
  readonly onDrawn: () => void;
}

/**
 * The address of sourceSha256's image in size, undefined while it is blank. An image that does not
 * load is asked for again by the page's one loop for art not loaded (ArtLoop, D891 §3), on the
 * background changes' schedule (D237), backing off while none is made, each ask by a new address so that no answer the browser kept is shown again: the server
 * makes an image's sizes in their turn, and its asking for one with none made queues them (D212 §3),
 * so a poster once blank shows its art soon after it is made, with no reload. It stops asking once
 * the image loads, the poster leaves the page, or the page holds neither a sign-in nor a membership
 * (useIsSignedInOrMember): the server shows the image to no one else, so each ask would be refused,
 * which an img cannot tell from an image not yet made and need not (D818 §2, §3).
 */
export function useArtShown(sourceSha256: string | undefined, size: ArtSize): ArtShown {
  const poller = useBackgroundChangesPoller();
  const isSignedInOrMember = useIsSignedInOrMember();
  const [state, setState] = useState<{
    readonly sha256?: string;
    readonly isFailed: boolean;
    readonly isDrawn: boolean;
    readonly again: number;
  }>({ isFailed: false, isDrawn: false, again: 0 });
  const current =
    state.sha256 === sourceSha256
      ? state
      : { sha256: sourceSha256, isFailed: false, isDrawn: false, again: 0 };
  const isFailed = sourceSha256 !== undefined && current.isFailed;
  const isAskedAgain = isFailed && isSignedInOrMember;
  useEffect(() => {
    if (!isAskedAgain) {
      return undefined;
    }
    return artLoopOf(poller).wait(artUrl(sourceSha256, size), (again) => {
      setState({ sha256: sourceSha256, isFailed: false, isDrawn: false, again });
    });
  }, [isAskedAgain, poller, sourceSha256, size]);
  if (sourceSha256 === undefined || isFailed) {
    return {
      url: undefined,
      srcSetOf: () => "",
      onError: () => undefined,
      isDrawn: false,
      onDrawn: () => undefined,
    };
  }
  return {
    url: againUrl(sourceSha256, size, current.again),
    srcSetOf: (sizes) => sourceSetOf(sourceSha256, sizes, current.again),
    onError: () => {
      setState({ sha256: sourceSha256, isFailed: true, isDrawn: false, again: current.again });
      suspectWorker(); // a bypassed worker 404s every image, and the page says so (A51)
    },
    isDrawn: current.isDrawn,
    onDrawn: () => {
      setState({ sha256: sourceSha256, isFailed: false, isDrawn: true, again: current.again });
    },
  };
}

/**
 * The address of an image's size, asked for again the again-th time: a new address each time. The
 * service worker takes an image asked for again as one its kept copy failed to show, and fetches it
 * afresh (D494 §2, kept-images.ts).
 */
function againUrl(sourceSha256: string, size: ArtSize, again: number): string {
  const url = artUrl(sourceSha256, size);
  return again === 0 ? url : `${url}?${askedAgainQuery}=${String(again)}`;
}

/** An img's srcset of an image in each of sizes, by its width, asked for the again-th time. */
function sourceSetOf(
  sourceSha256: string,
  sizes: readonly (readonly [ArtSize, number])[],
  again: number,
): string {
  return sizes
    .map(([each, width]) => `${againUrl(sourceSha256, each, again)} ${String(width)}w`)
    .join(", ");
}

/**
 * How many images one ask of a page's loop for art asks for, those asked longest ago first: a
 * library page of 100 posters blank while its node was down ran a loop of its own for each, so 100
 * asks at each wait (D891 §3). An ask where one loads is a change, so the next comes at the first
 * wait, and a page whose art is being made still fills quickly.
 */
export const artAskedAtOnce = 6;

/**
 * A page's one loop for the art it waits for, on its poller's schedule (D891 §3): what it waits for,
 * by the image's address, in the order to ask it, each with what every poster showing it does once
 * it loads. It runs while it waits for any image, and asks for an image once however many posters
 * show it.
 */
class ArtLoop {
  readonly #waited = new Map<string, Set<(again: number) => void>>();
  #asked = 0;
  #stop: (() => void) | undefined;

  constructor(readonly poller: Poller) {}

  /** Waits for the image at url, calling loaded with the ask's number once it loads, until the returned function. */
  wait(url: string, loaded: (again: number) => void): () => void {
    const waiting = this.#waited.get(url) ?? new Set();
    this.#waited.set(url, waiting.add(loaded));
    this.#stop ??= this.poller.start((answered, signal) => {
      this.#ask(answered, signal);
    });
    return () => {
      waiting.delete(loaded);
      if (waiting.size === 0 && this.#waited.get(url) === waiting) {
        this.#waited.delete(url);
      }
      this.#stopIfNoneWaited();
    };
  }

  #stopIfNoneWaited(): void {
    if (this.#waited.size === 0) {
      this.#stop?.();
      this.#stop = undefined;
    }
  }

  /** One ask: the artAskedAtOnce images asked longest ago, each by a new address, then put last. */
  #ask(answered: (outcome: AskOutcome) => void, signal: AbortSignal | undefined): void {
    this.#asked += 1;
    const again = this.#asked;
    const asked = [...this.#waited].slice(0, artAskedAtOnce);
    for (const [url, waiting] of asked) {
      this.#waited.delete(url);
      this.#waited.set(url, waiting);
    }
    void Promise.all(
      asked.map(([url, waiting]) =>
        imageLoads(`${url}?${askedAgainQuery}=${String(again)}`, signal).then((isLoaded) => {
          if (isLoaded && this.#waited.get(url) === waiting) {
            this.#waited.delete(url);
            waiting.forEach((loaded) => {
              loaded(again);
            });
          }
          return isLoaded;
        }),
      ),
    ).then((loads) => {
      this.#stopIfNoneWaited();
      answered(loads.includes(true) ? "changed" : "unchanged");
    });
  }
}

/** The loop for art of each poller: one a page, the background changes' (D237). */
const artLoops = new WeakMap<Poller, ArtLoop>();

/** The page's one loop for art on poller's schedule. */
function artLoopOf(poller: Poller): ArtLoop {
  const loop = artLoops.get(poller) ?? new ArtLoop(poller);
  artLoops.set(poller, loop);
  return loop;
}

/** Whether the image at url loads, false if signal aborts first. */
function imageLoads(url: string, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      resolve(true);
    };
    image.onerror = () => {
      resolve(false);
    };
    signal?.addEventListener(
      "abort",
      () => {
        image.src = "";
        resolve(false);
      },
      { once: true },
    );
    image.src = url;
  });
}

/** A poster tile's widths before the device's own is known: --size-poster-min at each breakpoint. */
const posterTileSizesUnset = "(min-width: 1200px) 10.5rem, (min-width: 600px) 8.5rem, 6.75rem";

/**
 * The width a poster tile is drawn at, for an img's sizes: the device's poster width
 * (`--poster-width` on the root, magnification.ts), so a device showing few posters a row asks for
 * the larger picture and none is drawn stretched. Read from the root's own style, a stylesheet's
 * lengths being what an img's sizes cannot read.
 */
export function posterTileSizes(): string {
  // A page drawn to text, with no document, has no device to ask.
  const width =
    typeof document === "undefined"
      ? ""
      : document.documentElement.style.getPropertyValue("--poster-width");
  return width === "" ? posterTileSizesUnset : width;
}

/**
 * Asks for a tile's art before its card is drawn, at a low priority, as the card will ask for it: a
 * poster by the same srcset and sizes, so the browser picks the very size the card's img will and
 * finds it kept; a still at landscape-s. The image is never put on the page. Dropping it (src "")
 * stops a load still under way.
 */
export function tileArtAhead(
  sourceSha256: string,
  kind: "poster" | "still",
  done: () => void,
): HTMLImageElement {
  const image = new Image();
  image.fetchPriority = "low";
  image.decoding = "async";
  image.onload = done;
  image.onerror = done;
  if (kind === "poster") {
    image.sizes = posterTileSizes();
    image.srcset = sourceSetOf(sourceSha256, tileSizes, 0);
    image.src = againUrl(sourceSha256, "portrait-m", 0);
  } else {
    image.src = againUrl(sourceSha256, "landscape-s", 0);
  }
  return image;
}

/** A poster tile's sizes to choose from, by their widths in pixels (D212; nodeproto/artwork.go). */
export const tileSizes: readonly (readonly [ArtSize, number])[] = [
  ["portrait-s", 240],
  ["portrait-m", 480],
];
