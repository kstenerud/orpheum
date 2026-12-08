// SPDX-License-Identifier: MPL-2.0

/**
 * The read of a film's scrub-bar pictures (trickplay.md §5, GET /files/{id}/trickplay): as the
 * player opens and, while not every sheet is made, again as the film plays
 * (scrubPicturesReadAgainEveryMs), a read that fails keeping the pictures read before it. What the
 * timeline draws of them, and the loading of their sheets, are scrub-pictures.tsx's.
 */

import { readScrubPictures, reportFailure, type ScrubPictures } from "@orpheum/sdk";
import { useMemo } from "react";

import { pollerUntil, shownAndEveryPoller, type Poller } from "./polling.ts";
import { useServices } from "./services.tsx";
import { useResource } from "./use-resource.ts";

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
export function useScrubPicturesRead(fileId: number | undefined): ScrubPictures | undefined {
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
