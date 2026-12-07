// SPDX-License-Identifier: MPL-2.0

import { playerMovedItselfEvent, startGateOf, type components } from "@orpheum/sdk";

import { startStepsOf } from "./diagnosis.ts";
import {
  eventContextOf,
  skippedByOf,
  type MediaSessionAction,
  type SkippedBy,
} from "./event-context.ts";
import { startupDeviceOf } from "./picture-freeze.ts";
import { seekTo, type PlayEventContext, type PlayReporter } from "./report.ts";
import { isStartedByItsPlayback } from "./starts-itself.ts";

/**
 * What a playing video's events tell its reports (play-reports.ts), the framework-free part of what
 * the web's Play page alone did (playback-assembled-once.md phase 2): its starts, pauses, seeks and
 * end, what each came from, and how long its start took. What only a page knows comes in as
 * ReportContexts, each absent where the page has none of it, as the Google Cast receiver has none.
 */

/** The video's position, in milliseconds. */
export function positionMs(video: HTMLVideoElement): number {
  return video.currentTime * 1000;
}

/**
 * Whether the video holds media. A video being torn down is emptied first, and then says it is
 * paused at 0:00, which is nothing the person watched.
 */
export function hasMedia(video: HTMLVideoElement): boolean {
  return video.readyState !== HTMLMediaElement.HAVE_NOTHING;
}

/**
 * Tells the reporter, at the video's first playing, how long the playback mediaToken names took to
 * start: from asking how the file plays to the answer, to the first frame's data, and to playing;
 * and keeps, as it can first play at its start, what the start needed (keepNeeded, D631 §1).
 * Its decision times are forgotten once told, so a player made again for it, as a move to a lower
 * quality makes one, tells nothing more; one whose times are not known tells nothing. It returns the
 * listeners to add to the video.
 */
function startupListeners(
  video: HTMLVideoElement,
  reporter: PlayReporter,
  playback: Pick<VideoEventsOf, "mediaToken" | "page">,
): Record<string, () => void> {
  const { mediaToken } = playback;
  const startup = playback.page?.startup;
  const times = startup?.timesOf(mediaToken);
  if (startup === undefined || times === undefined) {
    return {};
  }
  let firstDataAtMs: number | undefined;
  let metadataAtMs: number | undefined;
  let isTold = false;
  const sinceAsked = (ms: number): number => Math.max(0, Math.round(ms - times.askedMs));
  // The device's measure of its start, as it can play there: a viewer's start ahead of its group
  // waits paused for it after, and a seek to where a start resumes is not yet its start (D631 §1).
  const canPlay = (): void => {
    if (hasMedia(video) && !video.seeking) {
      startup.keepNeeded(mediaToken, sinceAsked(performance.now()));
    }
  };
  return {
    loadedmetadata: () => {
      metadataAtMs ??= performance.now();
    },
    loadeddata: () => {
      firstDataAtMs ??= performance.now();
    },
    canplay: canPlay,
    playing: () => {
      canPlay();
      if (isTold || !hasMedia(video)) {
        return;
      }
      isTold = true;
      startup.forget(mediaToken);
      const playingAtMs = performance.now();
      // Typed, as a spread's fields are not checked against the body they are spread into.
      const preload: Pick<components["schemas"]["StartupBody"], "preloadSteps"> =
        times.preloadSteps === undefined || times.preloadSteps === ""
          ? {}
          : { preloadSteps: times.preloadSteps };
      reporter.recordStartup({
        decidedAfterMs: sinceAsked(times.decidedMs),
        firstDataAfterMs: sinceAsked(firstDataAtMs ?? playingAtMs),
        playingAfterMs: sinceAsked(playingAtMs),
        ...preload,
        ...startStepFields(times, startStepsOf(video), metadataAtMs),
        ...startup.fieldsOf(video),
        ...startupDeviceOf(globalThis.navigator, video),
      });
    },
  };
}

/**
 * Where a start's time went, for its report, each in whole ms: before its ask (StartTimes'
 * beforeAsk), and after it, of a chunked player hls.js's first playlist, first media chunk and its
 * own load, and first append (steps), or of a file played as it is, its metadata (metadataAtMs). A
 * step not reached is absent (the owner, 2026-12-06, "measure where the time goes").
 */
export function startStepFields(
  times: StartTimes,
  steps: ReturnType<typeof startStepsOf>,
  metadataAtMs: number | undefined,
): StartStepFields {
  const fields: StartStepFields = { ...times.beforeAsk };
  const keep = (name: AfterAskField, ms: number | undefined, from = times.askedMs): void => {
    if (ms !== undefined) {
      fields[name] = Math.max(0, Math.round(ms - from));
    }
  };
  if (steps === undefined) {
    keep("metadataAfterMs", metadataAtMs);
  } else {
    keep("manifestAfterMs", steps.manifestMs);
    keep("firstFragmentAskedAfterMs", steps.firstFragmentAskedMs);
    keep("firstFragmentAfterMs", steps.firstFragmentMs);
    keep("firstFragmentLoadMs", steps.firstFragmentLoadMs, 0);
    keep("lastFirstFragmentAfterMs", steps.lastFirstFragmentMs);
    keep("firstAppendAfterMs", steps.firstAppendMs);
  }
  return fields;
}

/** The fields of a start's report that say where its time went after it asked. */
type AfterAskField =
  | "manifestAfterMs"
  | "metadataAfterMs"
  | "firstFragmentAskedAfterMs"
  | "firstFragmentAfterMs"
  | "firstFragmentLoadMs"
  | "lastFirstFragmentAfterMs"
  | "firstAppendAfterMs";

/** The fields of a start's report that say where its time went (startStepFields). */
type StartStepFields = Pick<
  components["schemas"]["StartupBody"],
  "pressedBeforeAskMs" | "screenCodeMs" | "mountedBeforeAskMs" | AfterAskField
>;

/** Wraps a video's listener to hear only events from a video that holds media. */
function whileHoldingMedia(video: HTMLVideoElement): (listener: () => void) => () => void {
  return (listener) => (): void => {
    if (hasMedia(video)) {
      listener();
    }
  };
}

/** What a start played on from: the video's play, a wait for data, or a seek. */
type StartedAfter = NonNullable<PlayEventContext["startedAfter"]>;

/** What moved a video, as the seek it starts says (seekMovers). */
interface SeekMovers {
  readonly skippedBy?: SkippedBy | undefined;
  readonly soughtBy?: string | undefined;
}

/**
 * What the next seek of video was moved by, heard before its seeking: what hls.js said it moved the
 * video over, and what on the page asked it (seekAsked, the web's seek-ahead.ts), a step back of a cast's receiver no one
 * meant having said nothing of what asked it (staging, 2026-10-29, file 5680). take() gives them
 * and clears them, for the seek that heard them alone.
 */
function seekMovers(
  video: HTMLVideoElement,
  seekAsked: SeekAsked | undefined,
): {
  readonly take: () => SeekMovers;
  readonly stop: () => void;
} {
  let movers: SeekMovers = {};
  const onMovedItself = (event: Event): void => {
    movers = { ...movers, skippedBy: skippedByOf(event) };
  };
  const onSeekAsked = (event: Event): void => {
    movers = { ...movers, soughtBy: seekAsked?.soughtByOf(event) };
  };
  video.addEventListener(playerMovedItselfEvent, onMovedItself);
  if (seekAsked !== undefined) {
    video.addEventListener(seekAsked.event, onSeekAsked);
  }
  return {
    take: () => {
      const taken = movers;
      movers = {};
      return taken;
    },
    stop: () => {
      video.removeEventListener(playerMovedItselfEvent, onMovedItself);
      if (seekAsked !== undefined) {
        video.removeEventListener(seekAsked.event, onSeekAsked);
      }
    },
  };
}

/**
 * What a pause or a seek of video says of where it came from (event-context.ts): the page, the last
 * media-session action, and what moved it, which the seek it starts takes and clears (seekMovers);
 * and what a start played on from, its play, a wait for data or a seek, and how long before. A Fire
 * TV said it started twice 0.6 s apart with 9 s loaded, and nothing said what came between (staging,
 * 2026-10-28). A wait a seek brings is the seek's.
 */
function eventContexts(
  video: HTMLVideoElement,
  seekAsked: SeekAsked | undefined,
): EventContexts & { readonly stop: () => void } {
  const lastSessionAction = (): MediaSessionAction | undefined => mediaActionsOf.get(video)?.();
  const movers = seekMovers(video, seekAsked);
  let playedOnFrom: { readonly startedAfter: StartedAfter; readonly atMs: number } | undefined;
  const heard = (startedAfter: StartedAfter) => (): void => {
    if (startedAfter !== "waiting" || playedOnFrom?.startedAfter !== "seeking") {
      playedOnFrom = { startedAfter, atMs: performance.now() };
    }
  };
  const before: Record<string, () => void> = {
    play: heard("play"),
    waiting: heard("waiting"),
    seeking: heard("seeking"),
  };
  for (const [event, listener] of Object.entries(before)) {
    video.addEventListener(event, listener);
  }
  const now = (known: SeekMovers): PlayEventContext =>
    eventContextOf(video, document, {
      isUserActive: "userActivation" in navigator ? navigator.userActivation.isActive : undefined,
      mediaSessionAction: lastSessionAction(),
      ...known,
    });
  return {
    paused: () => now({}),
    seeked: () => now(movers.take()),
    started: () => {
      const from = playedOnFrom;
      playedOnFrom = undefined;
      return {
        ...now({}),
        ...(from === undefined
          ? {}
          : {
              startedAfter: from.startedAfter,
              stoodMs: Math.max(0, Math.round(performance.now() - from.atMs)),
            }),
      };
    },
    stop: () => {
      movers.stop();
      for (const [event, listener] of Object.entries(before)) {
        video.removeEventListener(event, listener);
      }
    },
  };
}

/** Each shown video's reading of the media session's last action, as its player's commands keep it. */
const mediaActionsOf = new WeakMap<HTMLVideoElement, () => MediaSessionAction | undefined>();

/**
 * Has the reports of video read the media session's last action by lastAction, until the returned
 * stopping: the page's commands hear the actions (the web's hearMediaPlayPause in
 * input-commands.ts), so nothing here registers them again.
 */
export function keepMediaActionsOf(
  video: HTMLVideoElement,
  lastAction: () => MediaSessionAction | undefined,
): () => void {
  mediaActionsOf.set(video, lastAction);
  return () => {
    if (mediaActionsOf.get(video) === lastAction) {
      mediaActionsOf.delete(video);
    }
  };
}

/**
 * Watches the page for what the reports carry beside the video's events: the media session's last
 * action, which a pause it made says (keepMediaActionsOf), what on the page asked a seek, and each
 * path the page moves to (the owner, 2026-10-17), of what the page hands in (ReportContexts).
 */
export function watchPage(
  video: HTMLVideoElement,
  reporter: PlayReporter,
  page: ReportContexts | undefined,
): { readonly contexts: EventContexts; readonly stop: () => void } {
  const contexts = eventContexts(video, page?.seekAsked);
  const pathMoves = page?.pathMoves;
  const stopHearingMoves = pathMoves?.subscribe(() => {
    reporter.recordPathMove(pathMoves.to() ?? "another path");
  });
  return {
    contexts,
    stop: () => {
      stopHearingMoves?.();
      contexts.stop();
    },
  };
}

/**
 * The playback whose video's events are told: its token, where it starts, its pauses' and seeks'
 * contexts, and what only its page knows (page).
 */
export interface VideoEventsOf {
  readonly mediaToken: string;
  /**
   * Where the video resumes, 0 for none: the seek there is not the person's and is not reported, and
   * is made as its metadata loads where its playback does not start it there itself (seekWhereItResumes).
   */
  readonly resumePositionMs: number;
  /** Where the video stands until it holds media, resumePositionMs where undefined. */
  readonly startPositionMs?: number | undefined;
  readonly contexts: EventContexts;
  readonly page?: ReportContexts | undefined;
}

/** What a pause and a seek say of where they came from, and a start of what it played on from (eventContexts). */
export interface EventContexts {
  readonly paused: () => PlayEventContext;
  readonly seeked: () => PlayEventContext;
  readonly started: () => PlayEventContext;
}

/** What reportVideoEvents hands back: where the video last was while it held media, and how to stop. */
export interface VideoEventReporting {
  readonly lastPositionMs: () => number;
  readonly stop: () => void;
}

/**
 * Tells the reporter what the video does, how long it took to start (startupListeners) and each
 * seek took to be ready (the page's timeSeeks), and starts it at the playback's resumePositionMs
 * (seekWhereItResumes). Events from a video with no media are ignored, and where it was when it last
 * held some is kept: an emptied video is at 0:00, which the person did not watch. A position told while seeking is not kept: Firefox tells of a seek's new position before
 * its seeking event, and every seek was logged as from where it went.
 */
export function reportVideoEvents(
  video: HTMLVideoElement,
  reporter: PlayReporter,
  playback: VideoEventsOf,
): VideoEventReporting {
  const { resumePositionMs, contexts } = playback;
  let isResuming = resumePositionMs > 0;
  let lastHeldPositionMs = playback.startPositionMs ?? resumePositionMs;
  const seekTimer = playback.page?.timeSeeks?.(video, reporter) ?? untimedSeeks;
  const whileItHoldsMedia = whileHoldingMedia(video);
  const listeners: Record<string, () => void> = {
    loadedmetadata: () => {
      if (isResuming) {
        seekWhereItResumes(video, resumePositionMs);
      }
    },
    pause: whileItHoldsMedia(() => {
      // The start gate's own pause, holding a seek until enough is loaded, is no one's pause.
      if (!video.ended && !startGateOf(video).isOwnPause()) {
        reporter.recordPaused(positionMs(video), contexts.paused());
      }
    }),
    seeking: whileItHoldsMedia(() => {
      const context = contexts.seeked();
      // The seek that puts the player where the person left it is not theirs to log.
      if (isResuming) {
        isResuming = false;
      } else {
        reporter.recordSeeked(lastHeldPositionMs, positionMs(video), context);
        seekTimer.seeking(lastHeldPositionMs);
      }
    }),
    playing: whileItHoldsMedia(() => {
      reporter.recordStarted(positionMs(video), contexts.started());
    }),
    timeupdate: whileItHoldsMedia(() => {
      lastHeldPositionMs = video.seeking ? lastHeldPositionMs : positionMs(video);
    }),
    ended: whileItHoldsMedia(() => {
      reporter.recordCompleted(positionMs(video));
    }),
  };
  // Start-up and seek times are recorded first, for the report the started event sends.
  const added = [
    ...Object.entries(startupListeners(video, reporter, playback)),
    ...Object.entries(seekTimer.listeners),
    ...Object.entries(listeners),
  ];
  for (const [event, listener] of added) {
    video.addEventListener(event, listener);
  }
  if (isResuming && video.readyState >= HTMLMediaElement.HAVE_METADATA) {
    seekWhereItResumes(video, resumePositionMs);
  }
  return {
    lastPositionMs: () => lastHeldPositionMs,
    stop: () => {
      for (const [event, listener] of added) {
        video.removeEventListener(event, listener);
      }
    },
  };
}

/**
 * Seeks video to where its playback resumes, unless its playback starts it there itself
 * (isStartedByItsPlayback): a chunked playback's hls.js seeks its own, to its chunk's first frame,
 * and a seek of the page's before it left the video waiting before that frame (D626). A file played
 * as it is, and a playlist its browser plays by itself, are sought there by this.
 */
function seekWhereItResumes(video: HTMLVideoElement, resumePositionMs: number): void {
  if (!isStartedByItsPlayback(video)) {
    seekTo(video, resumePositionMs);
  }
}

/** A page's timing of each seek until it is ready (the web's seek-timing.ts timeSeeks). */
export interface SeekTimer {
  /** A seek began, from fromMs. */
  readonly seeking: (fromMs: number) => void;
  /** The video's events it hears, added before those reportVideoEvents tells. */
  readonly listeners: Record<string, (event: Event) => void>;
}

/** No seek timed, for a page that times none. */
const untimedSeeks: SeekTimer = { seeking: () => undefined, listeners: {} };

/** The event a page sends a video before it seeks it, saying what asked the seek, and its reading. */
export interface SeekAsked {
  readonly event: string;
  readonly soughtByOf: (event: Event) => string | undefined;
}

/**
 * When the page that asked for a playback asked and was answered, and what it measured before its
 * ask, for the start's report (the web's decision-times.ts DecisionTimes).
 */
export interface StartTimes {
  readonly askedMs: number;
  readonly decidedMs: number;
  readonly preloadSteps?: string | undefined;
  readonly beforeAsk?:
    | Pick<
        components["schemas"]["StartupBody"],
        "pressedBeforeAskMs" | "screenCodeMs" | "mountedBeforeAskMs"
      >
    | undefined;
}

/**
 * What the page that asked for a playback knows of its start: its times (timesOf, forgotten once
 * told), where it keeps what a start needed (keepNeeded, D631 §1), and the start's sound and start
 * gate's fields (fieldsOf).
 */
export interface StartupContexts {
  readonly timesOf: (mediaToken: string) => StartTimes | undefined;
  readonly forget: (mediaToken: string) => void;
  readonly keepNeeded: (mediaToken: string, neededMs: number) => void;
  readonly fieldsOf: (
    video: HTMLVideoElement,
  ) => Pick<
    components["schemas"]["StartupBody"],
    "sound" | "loadedAheadMs" | "waitedForAheadMs" | "nextChunkLoadMs" | "nextChunkLoadFrom"
  >;
}

/** A page's moves from one path to the core to another, as its reports say them. */
export interface PathMovesHeard {
  /** The name of the path the last move went to; undefined before any. */
  readonly to: () => string | undefined;
  readonly subscribe: (listener: () => void) => () => void;
}

/**
 * What only the page a video plays on knows, handed to its reports (playback-assembled-once.md
 * phase 2): the web's Play page and guest's page hand each, the Google Cast receiver none.
 */
export interface ReportContexts {
  readonly pathMoves?: PathMovesHeard | undefined;
  readonly seekAsked?: SeekAsked | undefined;
  readonly timeSeeks?: ((video: HTMLVideoElement, reporter: PlayReporter) => SeekTimer) | undefined;
  readonly startup?: StartupContexts | undefined;
}
