// SPDX-License-Identifier: MPL-2.0

import { artUrl, type ArtSize } from "@orpheum/sdk";
import { useEffect, useRef, useState } from "react";

import { askedAgainQuery } from "./kept-images.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { suspectWorker } from "./worker-bypassed-note.ts";

// A poster's or a still's image (poster.tsx), asked for again while it does not load.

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
 * load is asked for again on the background changes' schedule (D237), backing off while it is still
 * not made, each ask by a new address so that no answer the browser kept is shown again: the server
 * makes an image's sizes in their turn, and its asking for one with none made queues them (D212 §3),
 * so a poster once blank shows its art soon after it is made, with no reload. It stops asking once
 * the image loads or the poster leaves the page.
 */
export function useArtShown(sourceSha256: string | undefined, size: ArtSize): ArtShown {
  const poller = useBackgroundChangesPoller();
  const [state, setState] = useState<{
    readonly sha256?: string;
    readonly isFailed: boolean;
    readonly isDrawn: boolean;
    readonly again: number;
  }>({ isFailed: false, isDrawn: false, again: 0 });
  const askedRef = useRef(0);
  const current =
    state.sha256 === sourceSha256
      ? state
      : { sha256: sourceSha256, isFailed: false, isDrawn: false, again: 0 };
  const isFailed = sourceSha256 !== undefined && current.isFailed;
  useEffect(() => {
    if (!isFailed) {
      return undefined;
    }
    let isCurrent = true;
    const stop = poller.start((answered, signal) => {
      askedRef.current += 1;
      const again = askedRef.current;
      void imageLoads(againUrl(sourceSha256, size, again), signal).then((isLoaded) => {
        if (isLoaded && isCurrent) {
          setState({ sha256: sourceSha256, isFailed: false, isDrawn: false, again });
        }
        answered(isLoaded ? "changed" : "unchanged");
      });
    });
    return () => {
      isCurrent = false;
      stop();
    };
  }, [isFailed, poller, sourceSha256, size]);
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
export function againUrl(sourceSha256: string, size: ArtSize, again: number): string {
  const url = artUrl(sourceSha256, size);
  return again === 0 ? url : `${url}?${askedAgainQuery}=${String(again)}`;
}

/** An img's srcset of an image in each of sizes, by its width, asked for the again-th time. */
export function sourceSetOf(
  sourceSha256: string,
  sizes: readonly (readonly [ArtSize, number])[],
  again: number,
): string {
  return sizes
    .map(([each, width]) => `${againUrl(sourceSha256, each, again)} ${String(width)}w`)
    .join(", ");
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
