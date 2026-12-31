// SPDX-License-Identifier: MPL-2.0

import type { MovingDown } from "@orpheum/sdk/moving-down";
import { reportSeqCounter } from "@orpheum/sdk/playback-report";

import { playerFoundUnplayableEvent, unplayableOf } from "./unplayable.ts";
import { framesShownOf } from "./frames.ts";
import { linkSpreadOf, takeLinkNotes } from "./link-estimate.ts";
import { watchPictureFreezes } from "./picture-freeze.ts";
import {
  hasMedia,
  positionMs,
  reportVideoEvents,
  watchPage,
  type ReportContexts,
  type VideoEventsOf,
} from "./play-video-events.ts";
import { PlayReporter, reportEveryMs } from "./report.ts";
import { reportSound } from "./sound-report.ts";
import { watchStalls } from "./stalls.ts";
import { watchStandingStill } from "./standstill.ts";
import { steadinessOf } from "./steadiness.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * One played file's play reports, assembled once for every player that reports (D191, D243 §2,
 * D555 §3; playback-assembled-once.md phase 2): the web's Play page, its guest's page and the Google
 * Cast receiver's regular cast. What each does with the core's answers is its own: send sends each
 * report and acts on its answer.
 */

/**
 * Reports each quality the video's player gives up as one its device cannot play, at once (D266).
 * Returns the stopping.
 */
export function tellUnplayable(
  video: EventTarget,
  reporter: Pick<PlayReporter, "recordUnplayable">,
): () => void {
  const listener = (event: Event): void => {
    const unplayable = unplayableOf(event);
    if (unplayable !== undefined) {
      reporter.recordUnplayable(unplayable, unplayable.positionMs);
    }
  };
  video.addEventListener(playerFoundUnplayableEvent, listener);
  return () => {
    video.removeEventListener(playerFoundUnplayableEvent, listener);
  };
}

/**
 * Sends where video is every reportEveryMs while it plays, and at once when the page is hidden, from
 * where it last held media; returns the stopping.
 */
function reportWhilePlaying(
  video: VideoElement,
  reporter: PlayReporter,
  lastPositionMs: () => number,
): () => void {
  const ticker = setInterval(() => {
    if (!video.paused && hasMedia(video)) {
      reporter.flush(positionMs(video));
    }
  }, reportEveryMs);
  const flushWhenHidden = (): void => {
    if (document.visibilityState === "hidden") {
      reporter.flush(lastPositionMs(), true);
    }
  };
  const flushOnPageHide = (): void => {
    reporter.flush(lastPositionMs(), true);
  };
  document.addEventListener("visibilitychange", flushWhenHidden);
  window.addEventListener("pagehide", flushOnPageHide);
  return () => {
    clearInterval(ticker);
    document.removeEventListener("visibilitychange", flushWhenHidden);
    window.removeEventListener("pagehide", flushOnPageHide);
  };
}

/**
 * Reports what the video tells about its playing, at once: each stall, which may move it to a lower
 * quality (D247 §2), each quality its player gives up as unplayable here (D266), and each place it
 * keeps its position while asked to play, with what its video shows there, and its sound gone quiet
 * or holed, its volume changed and its viewer's marks (D898). Returns the stopping.
 *
 * A page that has failed (hasFailed) records no stall: its player's standing still, once the page
 * shows the film could not play, is no stall of the link, yet each one reported was counted as a
 * drop of it (a film that could not be fetched reported 22 in 3 minutes, staging 2026-11-22, D533 §3).
 */
function watchForReport(
  video: VideoElement,
  reporter: PlayReporter,
  stalls: Pick<ReportedPlayback, "movingDown" | "hasFailed">,
): () => void {
  const { movingDown, hasFailed } = stalls;
  const stopWatchingStalls = watchStalls(video, (stall) => {
    if (hasFailed()) {
      return;
    }
    movingDown?.stalled();
    reporter.recordStall(stall.positionMs, video);
  });
  const stopTellingUnplayable = tellUnplayable(video, reporter);
  const stopWatchingStill = watchStandingStill(video, (still) => {
    reporter.recordStandstill(still);
  });
  const stopWatchingPicture = watchPictureFreezes(video, {
    onFreeze: (freeze) => {
      reporter.recordPictureFreeze(freeze);
    },
  });
  const stopReportingSound = reportSound(video, reporter);
  return () => {
    stopReportingSound();
    stopWatchingPicture();
    stopWatchingStill();
    stopWatchingStalls();
    stopTellingUnplayable();
  };
}

/**
 * Has reporter send, with every report, what video's player says of itself: its steadiness level
 * (D352 Q2), its link's spread and its notes on its link (bandwidth-sampling-2026-10-29.md P2, P6)
 * and the frames it showed.
 */
function reportPlayerOf(video: VideoElement, reporter: PlayReporter): void {
  reporter.reportSteadinessWith(() => steadinessOf(video));
  reporter.reportLinkSpreadWith(() => linkSpreadOf(video));
  reporter.reportLinkNotesWith(() => takeLinkNotes(video));
  reporter.reportFramesWith(() => framesShownOf(video));
}

/** The playback whose play is reported, and what its reports read and are told. */
export interface ReportedPlayback extends Pick<
  VideoEventsOf,
  "mediaToken" | "resumePositionMs" | "startPositionMs"
> {
  /** The link's speed as the playback measures it, undefined until it can say (D247 §1). */
  readonly readLinkKbps: () => number | undefined;
  /** Told of each stall, where the page moves to a lower quality (D253). */
  readonly movingDown?: Pick<MovingDown, "stalled"> | undefined;
  /** Whether the page shows that the film could not play, when a stall is recorded none (D533 §3). */
  readonly hasFailed: () => boolean;
  /** What only the page knows, where it has any. */
  readonly contexts?: ReportContexts | undefined;
  /** Numbers each report; the playback's own count across remounts (reportSeqCounter) where undefined. */
  readonly numbering?: (() => number) | undefined;
}

/** What startPlayReports hands back: its reporter, where the video last held media, and the stopping. */
export interface PlayReports {
  readonly reporter: PlayReporter;
  readonly lastPositionMs: () => number;
  /** Ends the reports with the last, where the video was left (recordAbandoned). */
  readonly stop: () => void;
}

/**
 * The one way a playing video's play state is reported, a person's own play's, a Watch Together
 * viewer's and a Google Cast receiver's alike (D191, D243 §2; the owner, 2026-12-04;
 * playback-assembled-once.md phase 2): each change of state with the spans it closed, its stalls,
 * standstills, picture freezes and unplayable qualities, the link's speed and what its player says
 * of itself, where it is every reportEveryMs while playing and when the page is hidden, and, at the
 * stop, where it was left. send sends each report.
 */
export function startPlayReports(
  video: VideoElement,
  playback: ReportedPlayback,
  send: ConstructorParameters<typeof PlayReporter>[0],
): PlayReports {
  const reporter = new PlayReporter(
    send,
    playback.numbering ?? reportSeqCounter(playback.mediaToken),
  );
  reporter.measureLinkWith(playback.readLinkKbps);
  reportPlayerOf(video, reporter);
  const page = watchPage(video, reporter, playback.contexts);
  const videoEvents = reportVideoEvents(video, reporter, {
    ...playback,
    contexts: page.contexts,
    page: playback.contexts,
  });
  const stopWatching = watchForReport(video, reporter, playback);
  const stopTelling = reportWhilePlaying(video, reporter, videoEvents.lastPositionMs);
  return {
    reporter,
    lastPositionMs: videoEvents.lastPositionMs,
    stop: () => {
      stopTelling();
      stopWatching();
      page.stop();
      videoEvents.stop();
      // The video may be emptied already: where it last was is where the person left it.
      reporter.recordAbandoned(videoEvents.lastPositionMs());
    },
  };
}
