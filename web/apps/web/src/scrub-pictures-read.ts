// SPDX-License-Identifier: MPL-2.0

/**
 * The read of a film's scrub-bar pictures (trickplay.md §5, GET /files/{id}/trickplay): as the
 * player opens and, while not every sheet is made, again as the film plays
 * (scrubPicturesReadAgainEveryMs), a read that fails keeping the pictures read before it. What the
 * timeline draws of them, and the loading of their sheets once the film plays is useScrubPictures's, here.
 */

import { reportFailure } from "@orpheum/sdk/problem";
import { readScrubPictures, type ScrubPictures } from "@orpheum/sdk/trickplay";
import { useEffect, useMemo } from "react";

import { pollerUntil, shownAndEveryPoller, type Poller } from "./polling.ts";
import { useServices } from "./services.ts";
import { useResource } from "./use-resource.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** No pictures: none made, a film not read yet, or a cast's receiver. */
const noPictures = null;

/**
 * How often an open player asks again for its film's pictures while not every sheet is made: the
 * node makes them in the background, a sheet at a time, so a film opened before they are gains them
 * as it plays (the owner, 2026-11-27).
 */
export const scrubPicturesReadAgainEveryMs = 30_000;

/**
 * The poller of a film's pictures: every scrubPicturesReadAgainEveryMs while the page shows and as
 * it is shown again, one ask at a time, none while it is hidden; a read that failed is asked again
 * at the next time due, not at once.
 */
const scrubPicturesPoller = shownAndEveryPoller(scrubPicturesReadAgainEveryMs);

/**
 * Whether every sheet pictures' count, columns and rows call for is made, so asking again would find
 * nothing more. A list that calls for none is whole.
 */
export function isEverySheetMade(pictures: ScrubPictures): boolean {
  const perSheet = pictures.columns * pictures.rows;
  if (perSheet <= 0 || pictures.pictureCount <= 0) {
    return true;
  }
  const calledFor = Math.ceil(pictures.pictureCount / perSheet);
  const made = new Set(
    pictures.sheets.map((sheet) => sheet.index).filter((index) => index >= 0 && index < calledFor),
  );
  return made.size >= calledFor;
}

/** One film's reads of its pictures: the last it read, and the poller asking until it is whole. */
interface PicturesReading {
  readonly keep: (pictures: ScrubPictures) => void;
  readonly kept: () => ScrubPictures | undefined;
  readonly poller: Poller | undefined;
}

/** The reads of fileId's pictures; none asked again where there is no film (a cast's receiver). */
function picturesReading(fileId: number | undefined): PicturesReading {
  let last: ScrubPictures | undefined;
  const poller =
    fileId === undefined
      ? undefined
      : pollerUntil(scrubPicturesPoller, () => last !== undefined && isEverySheetMade(last));
  return {
    keep: (pictures) => {
      last = pictures;
    },
    kept: () => last,
    poller,
  };
}

/**
 * The scrub-bar pictures of fileId, read as the player opens and again every
 * scrubPicturesReadAgainEveryMs until every sheet is made (isEverySheetMade) or the player closes;
 * undefined while they are read, where none is made, and where fileId is undefined (a cast's
 * receiver), which asks nothing. A read that fails keeps the pictures read before it.
 */
function useScrubPicturesRead(fileId: number | undefined): ScrubPictures | undefined {
  const { api } = useServices();
  const reading = useMemo(() => picturesReading(fileId), [fileId]);
  const [read] = useResource(
    `trickplay/${String(fileId ?? 0)}`,
    async () => {
      if (fileId === undefined) {
        return noPictures;
      }
      try {
        const pictures = (await readScrubPictures(api, fileId)) ?? noPictures;
        if (pictures !== noPictures) {
          reading.keep(pictures);
        }
        return pictures;
      } catch (cause) {
        const last = reading.kept();
        if (last === undefined) {
          throw cause;
        }
        reportFailure(cause);
        return last;
      }
    },
    { poller: reading.poller },
  );
  return read.state === "loaded" && read.value !== null ? read.value : undefined;
}

/**
 * The scrub-bar pictures of fileId, read as the player opens and again every
 * scrubPicturesReadAgainEveryMs until every sheet is made (isEverySheetMade) or the player closes;
 * undefined while they are read, where none is made, and where fileId is undefined (a cast's
 * receiver), which asks nothing. A read that fails keeps the pictures read before it. Their sheets
 * are loaded once video first plays, or at once where there is no video here (the cast remote: the
 * film plays on the television), so a sheet never holds back the film's first seconds.
 */
export function useScrubPictures(
  fileId: number | undefined,
  video: VideoElement | null | "elsewhere",
): ScrubPictures | undefined {
  const pictures = useScrubPicturesRead(fileId);
  useSheetsLoadedOncePlaying(pictures, video);
  return pictures;
}

/**
 * Loads pictures' sheets into the browser's cache, low in its order, once video plays: at once
 * where it plays already or elsewhere, else at its first "playing".
 */
function useSheetsLoadedOncePlaying(
  pictures: ScrubPictures | undefined,
  video: VideoElement | null | "elsewhere",
): void {
  useEffect(() => {
    if (pictures === undefined || video === null) {
      return undefined;
    }
    const held: HTMLImageElement[] = [];
    const load = (): void => {
      for (const sheet of pictures.sheets) {
        const image = new Image();
        image.fetchPriority = "low";
        image.src = sheet.url;
        held.push(image); // kept until the player closes, so its load is not dropped
      }
    };
    if (
      video === "elsewhere" ||
      (!video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA)
    ) {
      load();
      return () => {
        held.length = 0;
      };
    }
    video.addEventListener("playing", load, { once: true });
    return () => {
      video.removeEventListener("playing", load);
      held.length = 0;
    };
  }, [pictures, video]);
}
