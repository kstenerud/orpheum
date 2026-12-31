// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { LadderOffer } from "@orpheum/sdk/moving-down";
import type { PlayableFormats } from "@orpheum/sdk/playable-formats";
import type { AskedAgain, PlaybackDecision } from "@orpheum/sdk/playback-request";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import type { NextWarmUp } from "@orpheum/sdk/warm-up";

import type { ChunkedPlayback, playChunked } from "./chunked.ts";
import type { PlaybackFailure } from "./failure.ts";
import type { ReportContexts } from "./play-video-events.ts";
import type { PlaybackAsk } from "./playback-ask.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * What a playback session (playback-session.ts) is given and tells: its rules, its options, the
 * parts a view attaches by, and its states.
 */

/** What the session does with the core's answers and at its end; §4 of the plan settles each. */
export interface PlaybackRules {
  /** Whether a playback the core lost is asked for again where it was (§4 B5). */
  readonly shouldReopenWhenGone: boolean;
  /** Whether what its player wants of the chunks is said (D309; §4 B6). */
  readonly shouldSendInterest: boolean;
  /** Whether its playback is let go of at its end (D258 §2, D309 §7). */
  readonly shouldLetGoAtEnd: boolean;
  /**
   * Whether a playback whose player gave the film's own picture or sound, copied, up is asked for
   * again where it stood, at what the core makes in its place (D323 §2, D533 §2; whenCopyGivenUp).
   */
  readonly shouldReopenWhenCopyGivenUp: boolean;
  /**
   * Whether a playback's reports, interest and watches run on its view's video until the view lets
   * it go (its Attachment's release, which lets go of it for "left" where shouldLetGoAtEnd), the
   * playback asked for in its place meanwhile; and a lost one is asked for again from where that
   * video has got to as the core answers. Else they are taken off it as it is replaced, and a lost one
   * is asked for again from where its video was as the core refused it (playback-assembled-once.md
   * phase 3c: the Play page's video stays on screen until its next plays).
   */
  readonly shouldReportUntilItsVideoGoes: boolean;
  /**
   * Whether its reports seek its video to where the playback starts as the video's media loads, that
   * seek not reported (reportVideoEvents' resume): how the Play page's own file reaches its start
   * (phase 3c). Else they report from where the video starts, its player having put it there.
   */
  readonly shouldSeekToTheStart: boolean;
}

/**
 * An ask asked again (AskedAgain), and whether the video was paused there, a pause the playback
 * asked for starts with.
 */
export type AskedFrom = AskedAgain & { readonly isPaused?: boolean | undefined };

/**
 * Why and from where a session asks for its playback: its first ask (again undefined, the ask's own
 * cause and place), asked again (a sound chosen, a view's re-ask), or opened again where a playback
 * stood (isReopen: lost, its copy given up, or its film readable again).
 */
export interface SessionAsk {
  readonly again?: AskedFrom | undefined;
  readonly isReopen: boolean;
}

/** What a session needs: the connection given, what it asks, and its view's parts. */
export interface PlaybackSessionOptions {
  readonly api: Api; // the connection is given, never opened (D636 §2's seam)
  readonly ask: PlaybackAsk;
  readonly formats: PlayableFormats;
  /** How the player reads the chunks: the path to the core, and the authorization of an own ask. */
  readonly media: { readonly authorization?: string; readonly fetch?: FetchRequest | undefined };
  /** Extra report fields only the view has. */
  readonly reportContexts?: ReportContexts | undefined;
  /**
   * Whether a pause of the video is the view's own, said of nobody in its interest (sayInterestOf's
   * isNoPersonsPause): the web's press kept for the start. None is where undefined.
   */
  readonly isNoPersonsPause?: ((video: VideoElement) => boolean) | undefined;
  readonly rules: PlaybackRules;
  readonly nowMs: () => number;
  /** Where in the film the decided playback starts, in milliseconds, by why it was asked: the view's. */
  readonly startPositionMs: (decision: PlaybackDecision, asked: SessionAsk) => number;
  /**
   * How the view asks for its playback where it asks itself, each ask and its waits: the web's page,
   * through its Watching, whose warm-ups and preload outlive a session (risk 2 of phase 3c) and which
   * keeps what it asked for, a decision overtaken too. Where none, the session asks by askOnce, its
   * first by firstDecision, waits a reopen out itself (askUntilAnswered), and lets go of a decision
   * overtaken.
   */
  readonly asks?: ((asked: SessionAsk) => Promise<PlaybackDecision>) | undefined;
  /**
   * Called as each decided playback is about to start in the session's own player: what the player
   * starts with that only the view knows (its sound's rendition), where it has any.
   */
  readonly starting?:
    ((decision: PlaybackDecision, startPositionMs: number) => StartingOptions) | undefined;
  /** The view's next-episode warm-ups, outliving each session (warmNext, firstDecision). */
  readonly warmUps?: NextWarmUp<PlaybackDecision> | undefined;
  /** Starts a film on the video: the player's playChunked, a test's stand-in where given. */
  readonly startsFilm?: typeof playChunked | undefined;
  /** The waits of a lost playback's asking again (askUntilAnswered): the real clock's where absent. */
  readonly waitMs?: ((ms: number) => Promise<void>) | undefined;
  /** Told each decision as it comes, with when it was asked and answered (D631 §1). */
  readonly decided?: ((decision: PlaybackDecision, times: DecisionTimes) => void) | undefined;
}

/** A player a view plays its playback in itself, which a session reads (ViewsPlayback). */
export interface ViewsPlayer {
  /** The link's speed as the player measures it, undefined until it can say (D247 §1). */
  readonly readLinkKbps: () => number | undefined;
  /** Whether the player failed: a failed player reports no stall (D533 §3). */
  readonly hasFailed: () => boolean;
}

/**
 * The playback a view plays in a player of its own, on the video it attaches (the web's pages): the
 * session starts no player for it, reads this one's link and failure for its reports, and says where
 * a stall's lower quality is ready (movedDown, D253).
 */
export interface ViewsPlayback {
  /** The playback the view plays: attached only while it is the session's. */
  readonly mediaToken: string;
  /** Where the view's video starts, in milliseconds: where the session started it where undefined. */
  readonly startPositionMs?: number | undefined;
  readonly player: ViewsPlayer;
}

/** A video attached to its session's playbacks, as its view holds it (PlaybackSession.attach). */
export interface Attachment {
  /**
   * Takes the playbacks off the video, letting go of them for "left" where the rules say; answers
   * once their last reports are answered, taken or not, where the video was left being at the core
   * then.
   */
  readonly release: () => Promise<void>;
  /** Sends a report now, of where the video last held media. */
  readonly reportNow: () => void;
}

/** When a decision was asked for and answered, on the page's monotonic clock, in ms. */
export interface DecisionTimes {
  readonly askedMs: number;
  readonly decidedMs: number;
}

/** What a view adds to the player's start. */
export interface StartingOptions {
  readonly startAudioRenditionIndex?: number;
}

/** Where a session is: what the view shows and acts on. */
export type PlaybackState =
  | { readonly phase: "asking" }
  | {
      readonly phase: "playing";
      readonly decision: PlaybackDecision;
      readonly delivery: "direct" | "converted";
      /** Its player: the session's own, none where the view plays it in its own (ViewsPlayback). */
      readonly playback: ChunkedPlayback | undefined;
      /** Where it started, in milliseconds. */
      readonly startPositionMs: number;
      /**
       * The lower quality the view's player of a film off its ladder moves to, a stall having started
       * it and it being ready while the player still cannot keep up (D253); once, per playback.
       */
      readonly movedDown?: LadderOffer | undefined;
    }
  | { readonly phase: "reopening"; readonly positionMs: number }
  /** The core refused its reports for good, a lost playback not asked for again among them. */
  | { readonly phase: "refused"; readonly cause: unknown }
  /** The core could not be asked, or refused the ask. */
  | { readonly phase: "notStarted"; readonly cause: unknown }
  | {
      readonly phase: "failed";
      readonly decision: PlaybackDecision;
      readonly failure: PlaybackFailure;
      readonly whatFailed?: string | undefined;
    }
  | { readonly phase: "ended" };
