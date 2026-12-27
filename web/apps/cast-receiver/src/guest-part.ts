// SPDX-License-Identifier: MPL-2.0

import {
  deliveryOf,
  openPlaybackSession,
  type PlaybackRules,
  type PlaybackSession,
  type PlaybackState,
  type playChunked,
} from "@orpheum/player";
import type { Api } from "@orpheum/sdk/client";
import type { PlaybackDecision } from "@orpheum/sdk/playback-request";
import type { PlaybackSound, PlayerSoundRangeMode, SoundChoice } from "@orpheum/sdk/playback-sound";
import { failureText, reportFailure } from "@orpheum/sdk/problem";
import { workedByTheRemote } from "@orpheum/sdk/receiver-panels";
import type { TogetherEndReason } from "@orpheum/sdk/together";
import {
  castReceiverPingEveryMs,
  castReportEveryMs,
  createTogetherConnection,
  type TogetherConnection,
} from "@orpheum/sdk/together-connection";
import type {
  CarriesPictureChoices,
  TellsCastState,
  TellsPlaybackAlone,
} from "@orpheum/sdk/together-connection-abilities";
import { expectedGroupPositionMs } from "@orpheum/sdk/together-connection-snapshot";
import { followGroup, tellsNoFilmHere } from "@orpheum/sdk/together-follow-group";

import { receiverFormats } from "./device.ts";
import { reportPlayerFailed } from "./failure-reports.ts";
import { LostCastWatch, hearingEachMessage } from "./lost-cast.ts";
import { ReceiverPicturePanel, type PictureDecision } from "./picture-panel.ts";
import type { Reached } from "./reach.ts";
import { receiverClaims } from "./receiver-name.ts";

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
 *
 * Its subtitles are worked from the guest's remote as a person's cast's are (§4 B4): the tracks the
 * core offers with the group's film, each choice relayed from the guest's page carried out by the
 * picture panel a person's cast has (ReceiverPicturePanel), its text read by the membership, and
 * said back for the remote to show. A guest keeps no choice (D469 §4), so each film starts with
 * none shown, unless the core says one.
 *
 * Its film plays in a playback session (PlaybackSession, playback-assembled-once.md §2) asked by
 * the membership, which reports its play and stalls by it, as the web guest's page does (§4 B3), and
 * says what it wants of the chunks (§4 B6).
 */

/** The guest's session as the Chromecast works it: following, saying its cast's state, and its remote's picture. */
type GuestsSession = TogetherConnection &
  TellsCastState &
  TellsPlaybackAlone &
  CarriesPictureChoices;

/** What a Chromecast taking a guest's part needs. */
export interface GuestPartOptions {
  readonly api: Api;
  /** The credential of the guest's membership the trade answered. */
  readonly credential: string;
  readonly reached: Reached;
  readonly video: HTMLVideoElement;
  readonly note: (line: string) => void;
  /** The range the guest keeps for this Chromecast, handed with the grant; the film's own where none. */
  readonly soundRangeMode?: PlayerSoundRangeMode | undefined;
  /** Starts a film on the video: the player's, a test's stand-in where given. */
  readonly startsFilm?: typeof playChunked | undefined;
  /** Called once, as the session first welcomes it: the device it is there. */
  readonly onWelcomed: (deviceId: number) => void;
  /** Called once, as its part ends: the guest removed, the session over, or the credential refused. */
  readonly onEnded: (reason: TogetherEndReason) => void;
  /** Told each film's decision as it starts, for CAF's media session to name it (D851 §3). */
  readonly onFilm?: ((decision: PlaybackDecision) => void) | undefined;
}

/**
 * What a guest's Chromecast does with the core's answers and at its film's end
 * (playback-assembled-once.md §4, §7): it says its interest (B6); a lost playback is asked for
 * again where the group is (B5, phase 3b), and it lets go of nothing, as before, the group's film the guest's.
 */
const guestRules: PlaybackRules = {
  shouldReopenWhenGone: true,
  shouldSendInterest: true,
  shouldLetGoAtEnd: false,
  shouldReopenWhenCopyGivenUp: false,
  shouldReportUntilItsVideoGoes: false,
  shouldSeekToTheStart: false,
};

/** None of a person's own presses: the Chromecast has none, and only follows the group. */
const leadsNothing = { canPlayPause: false, canSeek: false, canNext: false } as const;

/**
 * The sound a guest's Chromecast says (D598 §3): the range its film was made at, alone, where the
 * core said one; no track, nothing else its remote could choose.
 */
function rangeAlone(soundRangeMode: PlayerSoundRangeMode | undefined): PlaybackSound | undefined {
  return soundRangeMode === undefined ? undefined : { audioTracks: [], soundRangeMode };
}

/** Where the group is in its film now, as its session last told it, in milliseconds. */
function groupPositionMs(together: TogetherConnection): number {
  const snapshot = together.snapshot();
  const expected = expectedGroupPositionMs(snapshot, performance.now());
  return Math.max(0, expected ?? snapshot.group?.positionMs ?? 0);
}

/** The receiver as a device of a Watch Together guest's membership. */
export class GuestPart {
  private together: GuestsSession | undefined;
  /** The session of the group's film it plays (PlaybackSession). */
  private session: PlaybackSession | undefined;
  private stopFollowing: (() => void) | undefined;
  private stopHearingSound: (() => void) | undefined;
  /** The film's subtitles, as its remote works them, and the stopping of that. */
  private picture: { readonly panel: ReceiverPicturePanel; readonly stop: () => void } | undefined;
  /** The group's film it plays, 0 for none. */
  private playingFileId = 0;
  /** The range the film playing was made at, as the core said it. */
  private playingRange: PlayerSoundRangeMode | undefined;
  /** The range it asks for, the guest's for it; the film's own where none was chosen. */
  private soundRangeMode: PlayerSoundRangeMode | undefined;
  private isWelcomed = false;
  /**
   * The wait after which a part whose session's connection has brought nothing for as long as the
   * core ends a cast after is taken as ended (D823 §1), as a person's cast's is: the core ends a
   * guest's cast so too, and a TV that never heard it kept its film on the screen.
   */
  private readonly lostCast = new LostCastWatch(() => {
    this.options.note(
      "nothing heard on the guest's session for as long as the core ends a cast: taking it off",
    );
    this.leave();
    this.options.onEnded("receiverGone");
  });

  constructor(private readonly options: GuestPartOptions) {
    this.soundRangeMode = options.soundRangeMode;
  }

  /** Takes the guest's part in their session; returns the letting go of it. */
  start(): () => void {
    const { credential, reached } = this.options;
    const together = createTogetherConnection({
      credential,
      clientScript: "cast-receiver",
      ...receiverClaims(document),
      // Each message heard on the session's connection times the lost part's span again (D823 §1).
      openSocket: hearingEachMessage(reached.openSocket, () => {
        if (this.together === together) {
          this.lostCast.heard();
        }
      }),
      monotonicMs: () => performance.now(),
      stateEveryMs: castReportEveryMs, // its silence ends the cast (D555 §3)
      pingEveryMs: castReceiverPingEveryMs, // a drop noticed within that silence (D826 §2)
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
  private heard(together: GuestsSession): void {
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
      this.play(together, fileId);
    }
  }

  /**
   * Carries out a sound choice the guest's remote made (D598 §3): a range other than the film's asks
   * for the group's film again at it; it says nothing else, so no remote sends anything else.
   */
  private chosen(together: TogetherConnection, choice: SoundChoice): void {
    if (choice.kind !== "soundRangeMode" || together !== this.together) {
      return;
    }
    this.soundRangeMode = choice.mode;
    if (this.playingFileId === 0 || choice.mode === this.playingRange) {
      return;
    }
    this.options.note(`asking for the group's film again at the range ${choice.mode}`);
    this.session?.chooseSound(choice);
  }

  /** Plays the group's film fileId, or nothing for 0, followed from where the group is. */
  private play(together: GuestsSession, fileId: number): void {
    const { api, credential, reached, video, note } = this.options;
    this.stopFilm();
    this.playingFileId = fileId;
    if (fileId === 0) {
      this.stopFollowing = tellsNoFilmHere(together);
      return;
    }
    const session = openPlaybackSession({
      api,
      ask: { kind: "group", credential, soundRangeMode: this.soundRangeMode },
      formats: receiverFormats(),
      media: { authorization: `Bearer ${credential}`, fetch: reached.fetch },
      rules: guestRules,
      nowMs: () => performance.now(),
      startPositionMs: () => groupPositionMs(together),
      starting: (decision, positionMs) => {
        note(`playing the group's file ${String(fileId)} from ${(positionMs / 1000).toFixed(1)} s`);
        this.options.onFilm?.(decision);
        return {};
      },
      startsFilm: this.options.startsFilm,
    });
    session.attach(video); // played in the session's own player
    this.session = session;
    session.subscribe((state) => {
      if (session === this.session && this.together === together) {
        this.sessionIs(together, fileId, state);
      }
    });
  }

  /** Does what the film's session's state asks: follows the group once it plays. */
  private sessionIs(together: GuestsSession, fileId: number, state: PlaybackState): void {
    const { video, note } = this.options;
    if (state.phase === "playing") {
      const soundRangeMode = state.decision.preferences.soundRangeMode;
      this.playingRange = soundRangeMode;
      const picture = this.showPicture(together, state.decision);
      this.stopFollowing?.();
      this.stopFollowing = followGroup(video, together, {
        fileId,
        leads: leadsNothing,
        monotonicMs: () => performance.now(),
        // Said for its remote's Dynamic range (D598 §3): the roster carries a report with a delivery.
        delivery: deliveryOf(state.decision),
        readSound: () => rangeAlone(soundRangeMode),
        readPicture: picture.read,
      });
    } else if (state.phase === "failed") {
      const { failure, whatFailed, decision } = state;
      reportPlayerFailed(failure, whatFailed, { fileId, playbackId: decision.playbackId });
      note(`failed: ${failure}`);
    } else if (state.phase === "notStarted") {
      // Sent to the core's log by the guest's membership, as a person's cast's is (D590 §3, §4).
      reportFailure(state.cause, `Orpheum: could not start the group's file ${String(fileId)}`);
      note(`could not start the group's file ${String(fileId)}: ${failureText(state.cause)}`);
    }
  }

  /**
   * Shows the subtitles of the film decided, worked from the guest's remote as a person's cast's are
   * (§4 B4), those of the film it replaces taken off; returns the panel.
   */
  private showPicture(together: GuestsSession, decision: PictureDecision): ReceiverPicturePanel {
    const { credential, reached, video, note } = this.options;
    this.stopPicture();
    const panel = new ReceiverPicturePanel(
      decision,
      { video, note },
      {
        fetch: reached.fetch,
        authorization: `Bearer ${credential}`,
        language: navigator.language,
      },
    );
    const stop = workedByTheRemote(together.subscribeToPictureChoices, panel, {
      cast: together,
      led: together,
    });
    this.picture = { panel, stop };
    return panel;
  }

  /** Stops the remote's working of the film's subtitles, and takes them off. */
  private stopPicture(): void {
    this.picture?.stop();
    this.picture?.panel.destroy();
    this.picture = undefined;
  }

  private stopFilm(): void {
    this.stopFollowing?.();
    this.stopFollowing = undefined;
    this.stopPicture();
    this.session?.end("left");
    this.session = undefined;
    this.playingFileId = 0;
    this.playingRange = undefined;
  }

  /** Lets go of the session, then closes it: its close tells heard nothing once let go. */
  private leave(): void {
    const together = this.together;
    this.together = undefined;
    this.lostCast.stop();
    this.stopHearingSound?.();
    this.stopHearingSound = undefined;
    together?.close();
    this.stopFilm();
  }
}
