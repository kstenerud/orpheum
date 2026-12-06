// SPDX-License-Identifier: MPL-2.0

import { playChunked, type ChunkedPlayback } from "@orpheum/player";
import {
  castReportEveryMs,
  createTogetherConnection,
  expectedGroupPositionMs,
  failureText,
  followGroup,
  reportFailure,
  requestTogetherPlayback,
  tellsNoFilmHere,
  type Api,
  type PlaybackDecision,
  type PlaybackSound,
  type PlayerSoundRange,
  type SoundChoice,
  type TellsCastState,
  type TogetherConnection,
  type TogetherEndReason,
} from "@orpheum/sdk";

import { receiverFormats } from "./device.ts";
import { reportPlayerFailed } from "./failure-reports.ts";
import type { Reached } from "./reach.ts";

/**
 * A Chromecast taking the part of a Watch Together guest who joined by their link, signed in to
 * nothing (D518 §1): by a credential of the guest's own membership, which the trade of their grant
 * gave it, it is another device of theirs in the session, a follower of the group (D371 §4) with
 * their rights alone. It plays the group's film as the guest's own player does (D246 §3): asked for
 * at POST /together/playback and its chunks read by that credential, followed by the SDK's follower,
 * which leads nothing. It has no person's session, so it takes no cast, shows no up next and has no
 * Stop of its own; told the guest was removed or the session ended (D518 §2), it lets go of the
 * session and its owner sends it home, as at D389's end.
 *
 * Its dynamic range is the guest's choice for it (D598 §3): the range their browser keeps for a
 * Chromecast of its name, handed with the grant, is asked for with each film; a range chosen on
 * their remote, which the session relays from their page, asks for the group's film again at it,
 * from where the group is, as a guest's own page does (D598 §4), changing nothing for the group. It
 * says the range its film was made at, so the remote shows it, and keeps nothing itself.
 */

/** What a Chromecast taking a guest's part needs. */
export interface GuestPartOptions {
  readonly api: Api;
  /** The credential of the guest's membership the trade answered. */
  readonly credential: string;
  readonly reached: Reached;
  readonly video: HTMLVideoElement;
  readonly note: (line: string) => void;
  /** The range the guest keeps for this Chromecast, handed with the grant; the film's own where none. */
  readonly soundRange?: PlayerSoundRange | undefined;
  /** Starts a film on the video: the player's, a test's stand-in where given. */
  readonly startsFilm?: typeof playChunked | undefined;
  /** Called once, as the session first welcomes it: the device it is there. */
  readonly onWelcomed: (deviceId: number) => void;
  /** Called once, as its part ends: the guest removed, the session over, or the credential refused. */
  readonly onEnded: (reason: TogetherEndReason) => void;
}

/** None of a person's own presses: the Chromecast has none, and only follows the group. */
const leadsNothing = { canPlayPause: false, canSeek: false, canNext: false } as const;

/**
 * What the core decided the group's film plays as, for this device: its address on the ladder or
 * not, how it is delivered, and the range its sound was made at.
 */
type Decision = Pick<
  PlaybackDecision,
  "url" | "onLadder" | "delivery" | "preferences" | "playbackId"
>;

/**
 * The sound a guest's Chromecast says (D598 §3): the range its film was made at, alone, where the
 * core said one; no track, no levelling, nothing else its remote could choose.
 */
function rangeAlone(soundRange: PlayerSoundRange | undefined): PlaybackSound | undefined {
  return soundRange === undefined
    ? undefined
    : { isLevellingOn: false, audioTracks: [], soundRange };
}

/** Where the group is in its film now, as its session last told it, in milliseconds. */
function groupPositionMs(together: TogetherConnection): number {
  const snapshot = together.snapshot();
  const expected = expectedGroupPositionMs(snapshot, performance.now());
  return Math.max(0, expected ?? snapshot.group?.positionMs ?? 0);
}

/** The receiver as a device of a Watch Together guest's membership. */
export class GuestPart {
  private together: (TogetherConnection & TellsCastState) | undefined;
  private playback: ChunkedPlayback | undefined;
  private stopFollowing: (() => void) | undefined;
  private stopHearingSound: (() => void) | undefined;
  /** The group's film it plays, 0 for none. */
  private playingFileId = 0;
  /** The range the film playing was made at, as the core said it. */
  private playingRange: PlayerSoundRange | undefined;
  /** The range it asks for, the guest's for it; the film's own where none was chosen. */
  private soundRange: PlayerSoundRange | undefined;
  private isWelcomed = false;

  constructor(private readonly options: GuestPartOptions) {
    this.soundRange = options.soundRange;
  }

  /** Takes the guest's part in their session; returns the letting go of it. */
  start(): () => void {
    const { credential, reached } = this.options;
    const together = createTogetherConnection({
      credential,
      client: "cast-receiver",
      openSocket: reached.openSocket,
      monotonicMs: () => performance.now(),
      stateEveryMs: castReportEveryMs, // its silence ends the cast (D555 §3)
    });
    this.together = together;
    this.stopHearingSound = together.subscribeToSoundChoices((choice) => {
      this.chosen(together, choice);
    });
    const unsubscribe = together.subscribe(() => {
      this.heard(together);
    });
    together.open();
    return () => {
      unsubscribe();
      this.leave();
    };
  }

  /** Follows what the session says: its film put on or taken off, or its part's end. */
  private heard(together: TogetherConnection & TellsCastState): void {
    if (together !== this.together) {
      return;
    }
    const { note } = this.options;
    const snapshot = together.snapshot();
    if (snapshot.endReason !== undefined) {
      note(`the guest's part ended: ${snapshot.endReason}`);
      this.leave();
      this.options.onEnded(snapshot.endReason);
      return;
    }
    if (snapshot.status !== "connected") {
      return;
    }
    if (!this.isWelcomed) {
      this.isWelcomed = true;
      note("welcomed in the guest's session: following the group");
      this.options.onWelcomed(snapshot.deviceId ?? 0);
      together.setCastState("running"); // taken at once, asking nothing: its remote shows it (D555 §4)
      // Nothing on yet, it still says where it is: a castee silent for 20 s ends its cast (D555 §3).
      this.stopFollowing = tellsNoFilmHere(together);
    }
    const fileId = snapshot.group?.fileId ?? 0;
    if (fileId !== this.playingFileId) {
      void this.play(together, fileId);
    }
  }

  /**
   * Carries out a sound choice the guest's remote made (D598 §3): a range other than the film's asks
   * for the group's film again at it; it says nothing else, so no remote sends anything else.
   */
  private chosen(together: TogetherConnection, choice: SoundChoice): void {
    if (choice.kind !== "soundRange" || together !== this.together) {
      return;
    }
    this.soundRange = choice.range;
    const fileId = this.playingFileId;
    if (fileId === 0 || choice.range === this.playingRange) {
      return;
    }
    this.options.note(`asking for the group's film again at the range ${choice.range}`);
    void this.play(together, fileId);
  }

  /** Plays the group's film fileId, or nothing for 0, followed from where the group is. */
  private async play(together: TogetherConnection, fileId: number): Promise<void> {
    const { api, credential, note } = this.options;
    this.stopFilm();
    this.playingFileId = fileId;
    if (fileId === 0) {
      this.stopFollowing = tellsNoFilmHere(together);
      return;
    }
    try {
      const { soundRange } = this;
      const decision = await requestTogetherPlayback(
        api,
        credential,
        soundRange === undefined
          ? receiverFormats()
          : { playableFormats: receiverFormats(), soundRange },
      );
      if (this.playingFileId === fileId && this.together === together) {
        this.startFilm(together, fileId, decision);
      }
    } catch (cause) {
      // Sent to the core's log by the guest's membership, as a person's cast's is (D590 §3, §4).
      reportFailure(cause, `Orpheum: could not start the group's file ${String(fileId)}`);
      note(`could not start the group's file ${String(fileId)}: ${failureText(cause)}`);
    }
  }

  /** Starts the film the core decided on, from where the group is now, and follows the group. */
  private startFilm(together: TogetherConnection, fileId: number, decision: Decision): void {
    const { credential, reached, video, note } = this.options;
    const positionMs = groupPositionMs(together);
    const played = decision.onLadder?.url ?? decision.url;
    const startsFilm = this.options.startsFilm ?? playChunked;
    const soundRange = decision.preferences.soundRange;
    this.playingRange = soundRange;
    note(`playing the group's file ${String(fileId)} from ${(positionMs / 1000).toFixed(1)} s`);
    this.playback = startsFilm(video, new URL(played, globalThis.location.origin).href, {
      onFailed: (failure, whatFailed) => {
        reportPlayerFailed(failure, whatFailed, { fileId, playbackId: decision.playbackId });
        note(`failed: ${failure}`);
      },
      startAtBps: decision.onLadder?.startAtBps ?? 0,
      startPositionS: positionMs / 1000,
      monotonicMs: () => performance.now(),
      authorization: `Bearer ${credential}`,
      fetch: reached.fetch,
    });
    this.stopFollowing = followGroup(video, together, {
      fileId,
      leads: leadsNothing,
      // A receiver's page has no controls of its own: a pause or play its device's remote makes
      // cannot be marked, so stays its person's, as on any wireless receiver (D630 §1).
      hasControlsBeyondThePage: () => true,
      monotonicMs: () => performance.now(),
      // Said for its remote's Dynamic range (D598 §3): the roster carries a report with a delivery.
      delivery:
        decision.onLadder === undefined && decision.delivery === "direct" ? "direct" : "converted",
      readSound: () => rangeAlone(soundRange),
    });
  }

  private stopFilm(): void {
    this.stopFollowing?.();
    this.stopFollowing = undefined;
    this.playback?.destroy();
    this.playback = undefined;
    this.playingFileId = 0;
    this.playingRange = undefined;
  }

  /** Lets go of the session, then closes it: its close tells heard nothing once let go. */
  private leave(): void {
    const together = this.together;
    this.together = undefined;
    this.stopHearingSound?.();
    this.stopHearingSound = undefined;
    together?.close();
    this.stopFilm();
  }
}
