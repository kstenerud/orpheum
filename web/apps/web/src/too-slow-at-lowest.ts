// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { LinkWaitWatch } from "@orpheum/player";
import { reportFailure } from "@orpheum/sdk/problem";
import { useEffect, useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useLatest } from "./latest.ts";
import { showNoticeOfferingReport } from "./notice.ts";
import { usePlaybackHere } from "./playback-here.ts";
import type { FailedPlayback } from "./playback-failure.ts";
import { playbackAsReportOpens, type ReportedPlayback } from "./reported-playback.ts";
import { useIsWaitingShown } from "./film-waiting.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * How long a film on its ladder waits for data at its lowest quality, in ms, before its person is
 * told it probably will not play on this link (D506 §3).
 */
export const tooSlowAtLowestAfterMs = 10_000;

/** How often, in ms, a film waiting reads whether it loads its lowest quality. */
const lookEveryMs = 500;

/** What the dialog reads of a film's playback on its ladder: its offer, and its waits as they come. */
export interface TooSlowLadder {
  /** The offer of its ladder; a playback is told once, by its URL. */
  readonly offer: { readonly url: string };
  /** Whether it loads its lowest quality (isAtLowestRung, @orpheum/player). */
  readonly isAtLowestRung: () => boolean;
  /** The peak rate, kbit/s, of the quality it loads; undefined while it cannot say. */
  readonly loadingKbps: () => number | undefined;
  /** Watches a wait for data over its chunks (watchLinkWait, @orpheum/player); none before its player. */
  readonly watchLinkWait: () => LinkWaitWatch | undefined;
}

/**
 * Tells the person, once in a playback (ladder.offer.url), that its film probably will not play on
 * this link, the tab's notice with its OK (notice.ts), once the film has waited for data with its
 * spinner shown (useIsWaitingShown) for tooSlowAtLowestAfterMs while it loaded its lowest quality
 * (isAtLowestRung, @orpheum/player; D506 §3) and its wait was the link's (watchLinkWait): a wait the
 * server holds, a chunk of it answered 425 while its node makes it, is not the link's to blame (a file of one quality, always at its lowest, waited 11 s on 425s after a seek
 * and told the owner, whose link was fine; the owner, 2026-11-17). Nothing stops: the player goes on
 * trying until its person leaves. While the server makes a chunk of it the count
 * pauses, and goes on from where it was once the wait is the link's again (the owner, 2026-11-17). A
 * wait that ends, or a quality above the lowest loading, counts again from nothing. A playback with no ladder (a film playing its
 * own file), or whose browser chooses its qualities itself, never at its lowest, tells none. What
 * it told is kept among the page's recent problems and sent to the core's log (toldTooSlow, D761 §1),
 * and the notice offers Report a problem, the report carrying the player's state as it is chosen
 * (D761 §8).
 */
export function useTellsTooSlowAtLowest(
  videoRef: RefObject<VideoElement | null>,
  ladder: TooSlowLadder | undefined,
  reads: TooSlowReads,
): void {
  const { t } = useTranslation();
  const isWaiting = useIsWaitingShown(videoRef);
  const ladderRef = useLatest(ladder);
  const readLinkKbpsRef = useLatest(reads.readLinkKbps);
  const reportedRef = useLatest(useReportedOf(videoRef, ladder !== undefined, reads.asked));
  const hasRungs = ladder !== undefined;
  const playbackUrl = ladder?.offer.url;
  const toldForRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!isWaiting || !hasRungs || toldForRef.current === playbackUrl) {
      return undefined;
    }
    let watch = ladderRef.current?.watchLinkWait();
    let waitedMs = 0;
    let lookedMs = 0;
    const look = setInterval(() => {
      lookedMs += lookEveryMs;
      watch ??= ladderRef.current?.watchLinkWait();
      const isLinks = watch?.read() !== undefined;
      const isAtLowest = ladderRef.current?.isAtLowestRung() === true;
      if (!isAtLowest) {
        waitedMs = 0;
      } else if (isLinks) {
        waitedMs += lookEveryMs;
      }
      if (waitedMs >= tooSlowAtLowestAfterMs) {
        clearInterval(look);
        toldForRef.current = playbackUrl;
        showNoticeOfferingReport(t("play.tooSlowAtLowest"), () => reportedRef.current());
        toldTooSlow({
          waitedMs,
          lookedMs,
          loadingKbps: ladderRef.current?.loadingKbps(),
          linkKbps: readLinkKbpsRef.current(),
        });
      }
    }, lookEveryMs);
    return () => {
      clearInterval(look);
      watch?.stop();
    };
  }, [isWaiting, hasRungs, playbackUrl, ladderRef, readLinkKbpsRef, reportedRef, t]);
}

/** What the notice reads of the film besides its ladder: the link's speed, and what it plays. */
export interface TooSlowReads {
  /** The link's speed as the playback measures it, undefined until it can say (D247 §1). */
  readonly readLinkKbps: () => number | undefined;
  /** The file and the playback a report of it is about; the file undefined where none is known. */
  readonly asked: Partial<FailedPlayback>;
}

/**
 * Reads the player's state for a report of the film in videoRef (playbackAsReportOpens), converted
 * where it plays on its ladder, as ⚙'s Report a problem reads it; undefined where its file is not
 * known.
 */
function useReportedOf(
  videoRef: RefObject<VideoElement | null>,
  isOnLadder: boolean,
  asked: Partial<FailedPlayback>,
): () => ReportedPlayback | undefined {
  const playing = usePlaybackHere(videoRef, isOnLadder ? "converted" : "direct");
  const { askAbout, playbackId } = asked;
  return () =>
    askAbout === undefined
      ? undefined
      : playbackAsReportOpens({ fileId: askAbout, playbackId }, videoRef.current, playing);
}

/** What a film's wait was as its person was told the link is too slow (useTellsTooSlowAtLowest). */
interface TooSlowWait {
  /** How long it waited on the link at its lowest quality, in ms, the server's waits not counted. */
  readonly waitedMs: number;
  /** How long its spinner had shown, in ms, the server's waits counted. */
  readonly lookedMs: number;
  /** The peak rate, kbit/s, of the quality it loaded: its lowest. */
  readonly loadingKbps: number | undefined;
  /** The link's speed as the playback measured it, kbit/s. */
  readonly linkKbps: number | undefined;
}

/** The code the slow-link notice is kept by among the page's recent problems (D761 §1). */
export const tooSlowAtLowestCode = "tooSlowAtLowest";

/**
 * Keeps the slow-link notice among the page's recent problems, which a problem report carries, and
 * sends it to the core's log (reportFailure): how long the film waited, at which quality and over
 * what link as the player measured it (D761 §1), so a report says what the person was told and why.
 */
function toldTooSlow(wait: TooSlowWait): void {
  const kbps = (value: number | undefined): string =>
    value === undefined ? "not measured" : `${String(value)} kb/s`;
  reportFailure(
    new Error("told the person the link is too slow for even the lowest quality"),
    "Orpheum: told the person the link is too slow",
    {
      code: tooSlowAtLowestCode,
      whatFailed:
        `waited ${String(wait.waitedMs)} ms on the link (${String(wait.lookedMs)} ms in all) ` +
        `at the lowest rung, ${kbps(wait.loadingKbps)}; the link ${kbps(wait.linkKbps)}`,
    },
  );
}
