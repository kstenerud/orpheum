// SPDX-License-Identifier: MPL-2.0

import {
  deliveryOf,
  openPlaybackSession,
  type OwnAskCause,
  type PlaybackRules,
  type PlaybackSession,
  type PlaybackState,
  type StartingOptions,
  type playChunked,
} from "@orpheum/player";
import { castPlaysNothing } from "@orpheum/sdk/cast-plays-nothing";
import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { createLiveConnection, type CastToReceive } from "@orpheum/sdk/live-connection";
import type { PlayableFormats } from "@orpheum/sdk/playable-formats";
import { leavePlayback, type LeftFor } from "@orpheum/sdk/playback-request";
import type { PlayerSoundRange } from "@orpheum/sdk/playback-sound";
import { dataOrThrow, reportFailure, failureText } from "@orpheum/sdk/problem";
import { workedByTheRemote } from "@orpheum/sdk/receiver-panels";
import { everyRight, type GroupView } from "@orpheum/sdk/together";
import {
  castReportEveryMs,
  createTogetherConnection,
  type GroupCommand,
  type TogetherConnection,
} from "@orpheum/sdk/together-connection";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
  TellsCastState,
  TellsPlaybackAlone,
} from "@orpheum/sdk/together-connection-abilities";
import { expectedGroupPositionMs } from "@orpheum/sdk/together-connection-snapshot";
import { followGroup, tellsNoFilmHere } from "@orpheum/sdk/together-follow-group";
import { putOnCommands } from "@orpheum/sdk/together-put-on";
import { waitMs } from "@orpheum/sdk/wait-ms";
import { NextWarmUp } from "@orpheum/sdk/warm-up";
import { browserPlayableFormats } from "@orpheum/sdk-web";

import { systemVolumeOf } from "./caf.ts";
import { reportPlayerFailed } from "./failure-reports.ts";
import { ReceiverPicturePanel } from "./picture-panel.ts";
import type { Reached } from "./reach.ts";
import { ReceiverSoundPanel, type SoundAudio } from "./sound-panel.ts";
import { UpNextCard, type NextShown } from "./up-next.ts";
import { receiverClaims } from "./receiver-name.ts";

/** What the core decides for a film the receiver plays. */
type PlaybackDecision = components["schemas"]["StartPlaybackOutputBody"];

/**
 * What a film's player's fatal failure does: it goes to the core's log with its code, what failed
 * and its file (D590 §4), and its playback by the number the core's log lines name it by (the
 * owner, 2026-12-01), and to the screen's note. Its session's reports record no stall after it.
 */
function tellPlayerFailed(
  fileId: number,
  failed: Extract<PlaybackState, { readonly phase: "failed" }>,
  note: (line: string) => void,
): void {
  const { failure, whatFailed, decision } = failed;
  reportPlayerFailed(failure, whatFailed, { fileId, playbackId: decision.playbackId });
  note(`failed: ${failure}${whatFailed === undefined ? "" : ` (${whatFailed})`}`);
}

/**
 * What the receiver's regular cast does with the core's answers and at its film's end
 * (playback-assembled-once.md §4 and §7), as the Play page does: it asks again for a playback the
 * core lost, where it plays (B5), says what it wants of the chunks as
 * it pauses, plays and seeks (B6, D309), and lets go of its playback as it goes (D258 §2, D309 §7).
 */
export const castRules: PlaybackRules = {
  shouldReopenWhenGone: true,
  shouldSendInterest: true,
  shouldLetGoAtEnd: true,
  shouldReopenWhenCopyGivenUp: false,
  shouldReportUntilItsVideoGoes: false,
  shouldSeekToTheStart: false,
};

/** A film's sound and subtitles, as its remote works them. */
interface FilmPanels {
  readonly sound: ReceiverSoundPanel;
  readonly picture: ReceiverPicturePanel;
}

/** The session a cast is played in, as the receiver works it. */
type CastSession = TogetherConnection &
  TellsCastState &
  TellsPlaybackAlone &
  CarriesSoundChoices &
  CarriesPictureChoices;

/**
 * The receiver as a cast target (inventory B-10; the owner, 2026-11-07: "initial chromecast
 * support"): signed in as a device of its sender's person by the session a cast's grant traded for
 * (guest.ts, D465 §2), it keeps a live connection, so it is listed in the Cast control as any device
 * connected now (D337); a cast handed to it is taken at once, the Chromecast having no remote to say
 * Use with, and played in the cast's session as a browser receiver plays it (D434), so the sender's
 * remote works it: it plays the film each hand of the cast names, putting it on the session it
 * leads, and follows the session's play, pause and position by the SDK's follower, as every player
 * does (followGroup, D555 §3). Its remote works its sound and subtitles too, as a browser
 * receiver's (sound-panel.ts, picture-panel.ts; the owner, 2026-11-26: "Check what the chromecast is
 * actually capable of. Anything it can do, I want."), its volume the Cast device's own, which its
 * remote sets through the cast's session as every other control (D557 §5).
 */

/**
 * What the receiver does to have the session's film on its player: the group's film loaded at where
 * the group stands now, or none stopped. Playing, pausing and seeking along are the SDK's follower's
 * (followGroup), as on the Play page and a browser receiver (D555 §3).
 */
export type FilmStep =
  | {
      readonly step: "load";
      readonly fileId: number;
      /** The title it plays as, the group's (B0 question 20). */
      readonly itemId?: number | undefined;
      readonly positionMs: number;
    }
  | { readonly step: "stop" };

/**
 * The group the receiver follows: none while it is not yet on handedFileId, the film the cast
 * handed, which the receiver itself puts on the session it leads (putOnCommands); until then the
 * group plays nothing, which is no stop.
 */
export function groupToFollow(
  group: GroupView | undefined,
  handedFileId: number,
): GroupView | undefined {
  return handedFileId !== 0 && group?.fileId !== handedFileId ? undefined : group;
}

/**
 * The step that has the receiver's player, playing playingFileId (0 for none), on the group's film,
 * expectedMs being where the group stands now: its film loaded at that position, or none stopped;
 * nothing where it plays the group's film already, or before it is told the group.
 */
export function filmToFollow(
  group: GroupView | undefined,
  expectedMs: number | undefined,
  playingFileId: number,
): FilmStep | undefined {
  if (group === undefined || group.fileId === playingFileId) {
    return undefined;
  }
  if (group.fileId === 0) {
    return { step: "stop" };
  }
  const positionMs = Math.max(0, expectedMs ?? group.positionMs);
  return { step: "load", fileId: group.fileId, itemId: group.itemId, positionMs };
}

/**
 * What a cast handed to the receiver asks of it, taken being the cast it plays in, the session it
 * plays it in, that session's credential, and the film that cast last handed it: a new cast taken;
 * the same cast moved to another session, joined (its person started, joined or left a Watch
 * Together session, and the cast went with them, D555 §7: a receiver staying in the session it left
 * is silent in the new one, and its cast ends as gone); the same cast's film changed, put on (the
 * person played another on the sender, D364 §3, or nothing, ready for the next, §5); or nothing, the
 * same cast, session and film handed again as the connection came back. A move is told by the session
 * the core names; the core keeps the credential while the cast stays in its session, but makes a new
 * one too where it no longer admits the last, so a new one alone is no move (the Chromecast on
 * production, v0.8.26, went black and loaded its film again at every hand). From a core that names no
 * session, by the credential.
 */
export function handedWhat(
  handed: Pick<CastToReceive, "castId" | "fileId" | "membershipCredential" | "sessionId">,
  taken: {
    readonly castId: number | undefined;
    readonly credential: string;
    readonly sessionId?: number | undefined;
    readonly fileId: number;
  },
): "take" | "join" | "putOn" | "same" {
  if (handed.castId !== taken.castId) {
    return "take";
  }
  const isMoved =
    handed.sessionId === undefined || taken.sessionId === undefined
      ? handed.membershipCredential !== taken.credential
      : handed.sessionId !== taken.sessionId;
  if (isMoved) {
    return "join";
  }
  return handed.fileId === taken.fileId ? "same" : "putOn";
}

/**
 * What the receiver asks to play: the device's own codecs, by no container of a file's own, so the
 * core puts the film on its ladder, which our player plays.
 */
export function receiverFormats(): PlayableFormats {
  return { ...browserPlayableFormats(), containers: [] };
}

/**
 * Why the receiver asks for a film, and where: a cast handed or followed at its sender's place is a
 * place picked, taken over from the sender (castOver), asked at that place; one with no place is a
 * resume where the person left it (playPage). The session asks the start window by the cause, as a
 * person's start does (D633, playback-assembled-once.md B7).
 */
function castStartOf(atMs: number | undefined): {
  readonly cause: OwnAskCause;
  readonly startsAtMs?: number;
} {
  return atMs === undefined ? { cause: "playPage" } : { cause: "castOver", startsAtMs: atMs };
}

/**
 * Why the receiver lets go of the playback its film plays as (D309 §7), nextFileId being the film it
 * goes on to, 0 for none: replaced where it plays another, or the same again as another playback, as
 * the web app's Watching lets go of one, its runs stopped at once; left where it plays nothing, as
 * the Play page lets go of its own as it goes, its runs finishing what it keeps ahead.
 */
export function leftForNext(nextFileId: number): LeftFor {
  return nextFileId === 0 ? "left" : "replaced";
}

/** What a cast target needs: its API, session and path to the core, its video, and its log. */
export interface CastDeviceOptions {
  readonly api: Api;
  readonly token: string;
  readonly reached: Reached;
  readonly video: HTMLVideoElement;
  readonly note: (line: string) => void;
  /**
   * Called when the server refuses the receiver's session (its device was removed, or the sign-in was
   * not one it takes), with the server's words where it said any; and with versionMismatch where it
   * refused the hello of its cast's session for its version, as no cast can go on then (D675 §9).
   */
  readonly onRefused: (reason?: string) => void;
  /**
   * Called once, the first time the core welcomes the live connection: the device is one of its
   * person's connected now, which a cast to it needs (the core refuses one to a device not yet).
   */
  readonly onConnected?: () => void;
  /** Starts a film on the video: our chunked player, a test's stand-in where one is given. */
  readonly startsFilm?: typeof playChunked | undefined;
  /** Web Audio's parts of the sound's panel, a test's stand-ins where given. */
  readonly audio?: SoundAudio | undefined;
  /** The clock a warmed next episode's age is read by: performance.now, a test's where given. */
  readonly nowMs?: (() => number) | undefined;
  /**
   * The waits of a lost playback's asking again and of a last report's answer: the real clock's, a
   * test's where given.
   */
  readonly waitMs?: ((ms: number) => Promise<void>) | undefined;
}

/**
 * How long a receiver refused for its version waits for its last report's answer before it ends its
 * cast all the same: its sender takes the film back within about 2 s of the refusal (VQ483).
 */
const lastReportWithinMs = 1000;

/** The receiver as a device of its person's: its live connection, and the cast it plays. */
export class CastDevice {
  private castId: number | undefined;
  private together: CastSession | undefined;
  /** The session of the film playing: its ask, player, reports and leave (PlaybackSession). */
  private session: PlaybackSession | undefined;
  /** The film's panels made for the playback about to start, worked once it plays. */
  private startingPanels: FilmPanels | undefined;
  /** The SDK's follower of the session's group for the film playing, or the telling of none. */
  private stopFollowing: (() => void) | undefined;
  /** The film's sound and subtitles as its remote works them, and the stopping of its working. */
  private panels: { readonly picture: ReceiverPicturePanel; readonly stop: () => void } | undefined;
  private playingFileId = 0;
  /** The film the cast last handed, 0 for none: the one the receiver puts on its session. */
  private handedFileId = 0;
  /** The credential of the session the cast is played in, the newest handed; empty for none. */
  private credential = "";
  /** The core's session the cast is played in, undefined for none or a core naming none. */
  private sessionId: number | undefined;
  /** The commands putting the handed film on, until the session is connected to take them. */
  private toPutOn: readonly GroupCommand[] = [];
  /** What plays after the film, shown near its end; chosen on the caster (D471). */
  private readonly upNext: UpNextCard;
  /** The next episode's decision, asked as its Up next shows, until it plays (warmUpNext). */
  private readonly nextWarm: NextWarmUp<PlaybackDecision>;

  constructor(private readonly options: CastDeviceOptions) {
    this.nextWarm = new NextWarmUp({
      leave: (token) => {
        leavePlayback(options.api, token, "replaced");
      },
      nowMs: () => this.nowMs(),
    });
    this.upNext = new UpNextCard(options.video, options.api, options.note);
    this.upNext.tellsShown((next) => {
      this.warmUpNext(next);
    });
    options.video.addEventListener("ended", () => {
      this.waitsReadyAtTheEnd();
    });
  }

  /**
   * At its cast's film's end with nothing after it that can be read now, has the cast play nothing
   * (the SDK's castPlaysNothing), as a browser receiver does (the web app's readyForTheNext, D364 §5):
   * the server hands the cast again so, the film is taken off and the receiver's black screen shows,
   * still connected, for the next video the person casts, until its idle close ends it (idle.ts).
   * Where a next episode is offered, the caster's Up next moves the cast on, or leaves it at its end
   * (D471).
   */
  private waitsReadyAtTheEnd(): void {
    const { castId } = this;
    const { api, note } = this.options;
    if (castId === undefined || this.playingFileId === 0 || this.upNext.hasNext()) {
      return;
    }
    note("the film ended with nothing next: the cast plays nothing, ready for the next");
    void castPlaysNothing(api, castId).catch((cause: unknown) => {
      note(`could not have the cast wait ready: ${failureText(cause)}`);
    });
  }

  /** Connects as a device, listed in the Cast control while connected; returns the stopping. */
  start(): () => void {
    const { token, reached, note } = this.options;
    const live = createLiveConnection({
      sessionToken: token,
      clientScript: "cast-receiver",
      ...receiverClaims(document),
      openSocket: reached.openSocket,
      monotonicMs: () => performance.now(),
    });
    let wasConnected = false;
    let hasConnected = false;
    const heardConnected = (isConnected: boolean): void => {
      if (isConnected === wasConnected) {
        return;
      }
      wasConnected = isConnected;
      note(isConnected ? "connected as a device: ready to be cast to" : "connection lost");
      if (isConnected && !hasConnected) {
        hasConnected = true;
        this.options.onConnected?.();
      }
    };
    const stop = live.subscribe(() => {
      const snapshot = live.snapshot();
      heardConnected(snapshot.isConnected);
      if (snapshot.isRefused) {
        const { refusalReason } = snapshot;
        note(
          refusalReason === undefined
            ? "the server refused this receiver's sign-in"
            : `the server refused this receiver's sign-in: ${refusalReason}`,
        );
        this.options.onRefused(refusalReason);
      }
      const handed = snapshot.receive;
      if (handed !== undefined) {
        live.takeReceive();
        this.actOn(handed);
      }
    });
    live.open();
    return () => {
      stop();
      live.close();
      this.endCast("left");
    };
  }

  /**
   * Ends the cast taken at the core, as the core refused this receiver for its version and it cannot
   * go on (D675 §9; the owner, 2026-12-11): first a report of where its film stood, answered or
   * given up after lastReportWithinMs, then the end, receiverRefusedForVersion, with where its film
   * stood, so its sender is told at once by the core, why and where, and takes the film back from
   * there, not after the castee's silence ends it (D555 §3). Neither is version-checked: a single request of the API is not (D675 §4). Answers
   * once both are answered, failed or not; at once where no cast is taken.
   */
  async endRefusedForVersion(): Promise<void> {
    const { castId, session } = this;
    if (castId === undefined) {
      return;
    }
    const { api, note } = this.options;
    const wait = this.options.waitMs ?? waitMs;
    if (session !== undefined) {
      await Promise.race([session.reportedNow(), wait(lastReportWithinMs)]);
    }
    // Where its film stood goes with the end, so the sender takes it back from the TV's own place
    // (the device walk of 2026-12-11), not from the core's resume rule.
    const positionMs = session?.lastPositionMs();
    const place =
      positionMs === undefined
        ? {}
        : { positionMs: Math.round(positionMs), isPaused: this.options.video.paused };
    try {
      dataOrThrow(
        await api.POST("/me/casts/{id}/end", {
          params: { path: { id: castId } },
          body: { reason: "receiverRefusedForVersion", ...place },
          headers: { "Idempotency-Key": crypto.getRandomValues(new Uint32Array(4)).join("-") },
        }),
      );
      note(`ended cast ${String(castId)} at the core: refused for its version`);
    } catch (cause) {
      note(`could not end the cast at the core: ${failureText(cause)}`);
    }
  }

  /** Does what a cast handed on the live connection asks of the receiver (handedWhat). */
  private actOn(handed: CastToReceive): void {
    const what = handedWhat(handed, {
      castId: this.castId,
      credential: this.credential,
      sessionId: this.sessionId,
      fileId: this.handedFileId,
    });
    if (what === "same" || what === "putOn") {
      this.heldBy(handed.membershipCredential);
    }
    if (what === "take") {
      this.receive(handed);
    } else if (what === "join") {
      this.options.note(`cast ${String(handed.castId)} moved to another session`);
      // Played again there, its film is another playback; the one here is let go of.
      this.leaveSession(leftForNext(handed.fileId));
      this.join(handed);
    } else if (what === "putOn") {
      this.options.note(`the cast plays ${handed.fileId === 0 ? "nothing" : handed.itemName}`);
      this.hand(handed);
    }
  }

  /** Takes the cast handed, and plays its film, leading its session. */
  private receive(handed: CastToReceive): void {
    const { api, note } = this.options;
    this.endCast(leftForNext(handed.fileId));
    this.castId = handed.castId;
    note(`cast ${String(handed.castId)} from ${handed.fromDeviceName}: ${handed.itemName}`);
    void api
      .POST("/me/casts/{id}/accept", {
        params: { path: { id: handed.castId } },
        headers: { "Idempotency-Key": crypto.getRandomValues(new Uint32Array(4)).join("-") },
      })
      .then(dataOrThrow)
      .catch((cause: unknown) => {
        note(`could not take the cast: ${failureText(cause)}`);
      });
    this.join(handed);
  }

  /**
   * Keeps credential, the one the cast was handed again by in the same session, for the session's next
   * hello: the hub keeps only a cast's newest few, and a long cast is handed many times.
   */
  private heldBy(credential: string): void {
    this.credential = credential;
    this.together?.sayHelloBy(credential);
  }

  /** Joins the session the cast is handed in, and plays its film there. */
  private join(handed: CastToReceive): void {
    const { token, reached } = this.options;
    this.credential = handed.membershipCredential;
    this.sessionId = handed.sessionId;
    const together = createTogetherConnection({
      credential: handed.membershipCredential,
      sessionToken: token,
      clientScript: "cast-receiver",
      ...receiverClaims(document),
      openSocket: reached.openSocket,
      monotonicMs: () => performance.now(),
      stateEveryMs: castReportEveryMs, // its silence ends the cast (D555 §3)
    });
    together.subscribe(() => {
      this.follow(together);
    });
    this.together = together;
    // Nothing on yet, it still says where it is: a castee silent for 20 s ends its cast (D555 §3).
    this.stopFollowing = tellsNoFilmHere(together);
    together.setCastState("starting"); // running once its film plays, or at once for none (D555 §4)
    together.open();
    this.hand(handed);
  }

  /**
   * Plays the film the cast handed, or nothing for none, and puts it on the session the receiver
   * leads once the film is started: the group has no film until the receiver plays one.
   */
  private hand(handed: CastToReceive): void {
    this.handedFileId = handed.fileId;
    this.toPutOn = [];
    if (handed.fileId === 0) {
      this.stopFilm("left");
      this.together?.setCastState("running");
      return;
    }
    const { fileId, isPaused, itemId } = handed;
    void this.load(fileId, handed.positionMs, itemId).then((startedAtMs) => {
      if (startedAtMs !== undefined && this.handedFileId === fileId) {
        this.toPutOn = putOnCommands({ fileId, itemId }, startedAtMs, isPaused === true);
        this.putOn();
        this.together?.setCastState("running");
      }
    });
  }

  /** Sends the commands putting the handed film on, once the session is connected to take them. */
  private putOn(): void {
    const together = this.together;
    if (together === undefined || this.toPutOn.length === 0) {
      return;
    }
    const [first, ...rest] = this.toPutOn;
    if (first !== undefined && together.command(first)) {
      for (const each of rest) {
        together.command(each);
      }
      this.toPutOn = [];
    }
  }

  /** Does what following the session asks, or ends the cast where the session ended. */
  private follow(together: TogetherConnection): void {
    if (together !== this.together) {
      return;
    }
    const snapshot = together.snapshot();
    if (snapshot.endReason === "castMoved") {
      // No end: the cast moved into its person's part elsewhere, and is handed again there (join).
      this.options.note("the cast's own session was let go as it moved");
      return;
    }
    if (snapshot.endReason === "versionMismatch") {
      // Not the cast's end but its session's refusal: the cast is ended at the core by onRefused's
      // endRefusedForVersion, its film still on to report where it stood.
      this.options.note("the server refused the cast's session for its version");
      this.options.onRefused(snapshot.endReason);
      return;
    }
    if (snapshot.endReason !== undefined) {
      this.options.note(`the cast ended: ${snapshot.endReason}`);
      this.endCast("left");
      return;
    }
    this.putOn();
    const expectedMs = expectedGroupPositionMs(snapshot, performance.now());
    const group = groupToFollow(snapshot.group, this.handedFileId);
    const step = filmToFollow(group, expectedMs, this.playingFileId);
    if (step?.step === "load") {
      void this.load(step.fileId, step.positionMs, step.itemId);
    } else if (step?.step === "stop") {
      this.stopFilm("left");
    }
  }

  /**
   * Starts a film on the core's ladder, at positionMs, or where the person left it for undefined, as
   * the title itemId (B0 question 20), in a playback session of its own (PlaybackSession); gives
   * where it started, or undefined where it did not. A film put on while it is asked for ends the
   * session, its playback let go of once decided.
   */
  private async load(
    fileId: number,
    atMs: number | undefined,
    itemId: number | undefined,
  ): Promise<number | undefined> {
    const { api, token, reached, video } = this.options;
    this.stopFilm("replaced");
    this.playingFileId = fileId;
    const session = openPlaybackSession({
      api,
      ask: { kind: "own", fileId, itemId, ...castStartOf(atMs) },
      formats: receiverFormats(),
      media: { authorization: `Bearer ${token}`, fetch: reached.fetch },
      rules: castRules,
      nowMs: () => this.nowMs(),
      startAtMs: (decision, asked) => asked.again?.atMs ?? atMs ?? decision.resumePositionMs,
      starting: (decision, startPositionMs) => this.starting(fileId, decision, startPositionMs),
      warmUps: this.nextWarm,
      startsFilm: this.options.startsFilm,
      waitMs: this.options.waitMs,
    });
    session.attach(video); // played in the session's own player
    this.session = session;
    session.subscribe((state) => {
      if (session === this.session) {
        this.sessionIs(fileId, state);
      }
    });
    return await session.started;
  }

  /**
   * Readies the film's panels for decision's playback, about to start at positionMs: the sound it
   * starts with is theirs. A playback asked for again (a range chosen, a playback lost) gets its own.
   */
  private starting(
    fileId: number,
    decision: PlaybackDecision,
    positionMs: number,
  ): StartingOptions {
    const played = decision.onLadder?.url ?? decision.url;
    this.options.note(
      `playing file ${String(fileId)} from ${(positionMs / 1000).toFixed(1)} s: ${played}`,
    );
    this.stopPanels();
    const panels = this.panelsFor(decision, (range) => {
      // Asked again where it plays, at the range the sender kept for this device (D598 §3).
      this.session?.chooseSound({ kind: "soundRange", range });
    });
    this.startingPanels = panels;
    return panels.sound.startingSound();
  }

  /** Does what the film's session's state asks of the receiver. */
  private sessionIs(fileId: number, state: PlaybackState): void {
    const { note } = this.options;
    if (state.phase === "playing") {
      const panels = this.startingPanels;
      this.startingPanels = undefined;
      if (panels !== undefined) {
        // The receiver's session plays in its own player: never one a view plays itself.
        if (state.playback !== undefined) {
          panels.sound.plays(state.playback);
        }
        this.followTheGroup(fileId, state.decision, panels);
      }
      this.upNext.plays(fileId, state.decision.segments ?? []);
    } else if (state.phase === "failed") {
      tellPlayerFailed(fileId, state, note);
    } else if (state.phase === "notStarted") {
      reportFailure(state.cause, `Orpheum: could not start file ${String(fileId)}`);
      note(`could not start file ${String(fileId)}: ${failureText(state.cause)}`);
    } else {
      this.sessionAnswered(fileId, state);
    }
  }

  /**
   * Notes what the core's answers to the film's reports did: a playback lost is asked for again, and
   * one the core refused has its reports ended.
   */
  private sessionAnswered(fileId: number, state: PlaybackState): void {
    const { note } = this.options;
    if (state.phase === "reopening") {
      note(
        `file ${String(fileId)}'s playback was lost: asking again at ${(state.positionMs / 1000).toFixed(1)} s`,
      );
    } else if (state.phase === "refused") {
      note(`file ${String(fileId)}'s reports refused: ${failureText(state.cause)}`);
    }
  }

  /** The film's sound and subtitles as its remote works them, from the core's decision. */
  private panelsFor(
    decision: PlaybackDecision,
    askAgainAtRange: (range: PlayerSoundRange) => void,
  ): FilmPanels {
    const { token, reached, video, note } = this.options;
    // An older core's decision may lack the parts the panels read: they then offer nothing.
    const told: Partial<PlaybackDecision> = decision;
    const ways = { video, note };
    return {
      sound: new ReceiverSoundPanel(
        told,
        { ...ways, volume: systemVolumeOf(), askAgainAtRange },
        this.options.audio,
      ),
      picture: new ReceiverPicturePanel(told, ways, {
        fetch: reached.fetch,
        authorization: `Bearer ${token}`,
        language: navigator.language,
      }),
    };
  }

  /**
   * Up next shows next, the episode that plays after the film: its decision is asked now, so the
   * server starts making its chunks, and the receiver plays on it once the cast moves on to it, as a
   * browser's Up next warms its own (the web app's Watching.warmUpNext; the owner, 2026-11-27: a
   * Chromecast's next episode started cold, 10 to 20 s). The film playing keeps its playbacks; nothing
   * is preloaded beside it; a different next replaces it, and at most one is kept (NextWarmUp), which
   * the film's session takes as it starts (PlaybackSession.warmNext).
   */
  private warmUpNext(next: NextShown): void {
    if (next.fileId === this.playingFileId) {
      return;
    }
    this.session?.warmNext(next);
  }

  private nowMs(): number {
    return this.options.nowMs?.() ?? performance.now();
  }

  /**
   * Has the SDK's follower play the film fileId along with the session, as the Play page and a
   * browser receiver do (D555 §3): leading, as in a cast of its own, it carries out each move its
   * remote has the group make and holds the group while it loads; following, in its person's Watch
   * Together session, it keeps to the group. It tells the session its buffering, its loaded chunks,
   * its quality and how it is given the film.
   */
  private followTheGroup(
    fileId: number,
    decision: PlaybackDecision,
    { sound, picture }: FilmPanels,
  ): void {
    const { together } = this;
    if (together === undefined) {
      picture.destroy();
      return;
    }
    this.stopFollowing?.();
    const stopSound = workedByTheRemote(together.subscribeToSoundChoices, sound, {
      cast: together,
      led: together,
    });
    const stopPicture = workedByTheRemote(together.subscribeToPictureChoices, picture, {
      cast: together,
      led: together,
    });
    this.panels = {
      picture,
      stop: () => {
        stopSound();
        stopPicture();
      },
    };
    this.stopFollowing = followGroup(this.options.video, together, {
      fileId,
      leads: everyRight, // the person's own playing device, its remote's every move theirs
      // A receiver's page has no controls of its own: a pause or play its device's remote makes
      // cannot be marked, so stays its person's, as on any wireless receiver (D630 §1).
      hasControlsBeyondThePage: () => true,
      monotonicMs: () => performance.now(),
      // Its file as it is only where the core gave it so, as the Play page says it (playsOwnFile).
      delivery: deliveryOf(decision),
      readSound: sound.read,
      readPicture: picture.read,
      // Its playback, for its remote's problem report to name (proposals-2026-12-02 E6).
      playbackId: decision.playbackId,
    });
  }

  /**
   * Takes the film off, letting go of its playback for leftFor (D258 §2, D309 §7), as the Play page
   * lets go of its own as it goes, so the core ends its work now and not at its idle drop.
   */
  private stopFilm(leftFor: LeftFor): void {
    // First, while the video still holds the film: where it was is where it was left.
    this.session?.end(leftFor);
    this.session = undefined;
    this.stopFollowing?.();
    this.stopFollowing = undefined;
    this.stopPanels();
    if (this.together !== undefined) {
      this.stopFollowing = tellsNoFilmHere(this.together);
    }
    this.playingFileId = 0;
    this.upNext.plays(0);
  }

  /** Stops the remote's working of the film's panels, and takes its subtitles off. */
  private stopPanels(): void {
    this.panels?.stop();
    this.panels?.picture.destroy();
    this.panels = undefined;
    this.startingPanels?.picture.destroy();
    this.startingPanels = undefined;
  }

  /** Ends the cast, its film's playback let go of for leftFor. */
  private endCast(leftFor: LeftFor): void {
    this.leaveSession(leftFor);
    this.castId = undefined;
  }

  /** Leaves the session the cast played in, its film off for leftFor, the cast still taken. */
  private leaveSession(leftFor: LeftFor): void {
    // Let go of the session before closing it: its close tells its listener, follow, which ended the
    // cast again while it was still this cast's, over and over until the stack ran out, and the
    // receiver took no cast after (the owner's Chromecast, 2026-11-12).
    const together = this.together;
    this.together = undefined;
    together?.close();
    this.credential = "";
    this.sessionId = undefined;
    this.handedFileId = 0;
    this.toPutOn = [];
    this.nextWarm.letGo();
    this.stopFilm(leftFor);
  }
}
