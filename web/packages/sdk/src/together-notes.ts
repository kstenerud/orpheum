// SPDX-License-Identifier: MPL-2.0

/**
 * What a device says of its player: its state, which the group waits on, and the notes the server
 * logs. Kept apart from the connection that sends them, so the connection fits in one read.
 */

import type { MicrophoneMeasured } from "./together-voice-level.ts";
import type { VoiceCallStats } from "./together-voice-stats.ts";
import type { VoiceCallDiagnosis } from "./together-voice-diagnosis.ts";
import type { VoiceRelayAccount } from "./together-voice-relay.ts";

/** Where this device's player is, as it tells the group. */
export interface PlayerState {
  /**
   * The film its player has loaded, 0 for none: a page whose film plays on a cast's receiver says 0
   * (tellsNoFilmHere). Only a device playing its session's film contends for the lead (D374 §1).
   */
  readonly fileId: number;
  readonly positionMs: number;
  readonly isPlaying: boolean;
  /** Not ready to play along: loading, seeking, or not yet at the group's position. */
  readonly isBuffering: boolean;
  /**
   * How much film loaded ahead it is ready on now, and how many times faster than it plays its last
   * chunk of picture loaded: which ready rule applies (D283 §1).
   */
  readonly readyOnMs?: number;
  readonly loadsFaster?: number;
  /**
   * How far off its group its page leaves its player uncorrected now, by the number its corrections
   * act on (DriftCorrector.leavesDriftUpToMs): the core judges it in step within it (D911 §1).
   */
  readonly leavesDriftUpToMs?: number;
  /**
   * Whether its page is hidden where hiding pauses its film, a handheld's, a locked phone's: such a
   * device cannot lead its session (D372 §5). Absent where hiding pauses nothing.
   */
  readonly isPageHidden?: boolean;
  /**
   * Whether its player has played the film with its session on this page, as a follower in step or
   * as its leader, on this connection or before it: its position is one of its own, which becomes its
   * group's should it be chosen to lead a group no one leads, where a page loaded afresh has only where
   * it loads from (D377 §4), said to the server as remembersPlace. Absent where it does not say.
   */
  readonly isPlaceRemembered?: boolean;
  /**
   * Whether its player played the film to its end: its leader's, of a film nothing plays after in
   * the host's ordering, stops its group, as the host's Stop does, whoever leads (D516). It says no
   * more: what plays next the server finds. Absent where it has not.
   */
  readonly isAtTheEnd?: boolean;
  /**
   * Whether it buffers as it refills after a seek its player made itself to hear another of the
   * film's sounds where it plays (movedItselfByOf, "soundSwitch"): a person's choice of track, not a
   * stall, which the server gives a longer grace before it hands on the lead (D906). Absent otherwise.
   */
  readonly isSwitchingSound?: boolean;
}

/**
 * A state's optional parts as the server reads them, by their names on the wire, each sent only
 * where the page knows it or while it holds: the numbers readyOnMs, loadsFaster and
 * leavesDriftUpToMs, and the flags isPageHidden, remembersPlace, isAtTheEnd and isSwitchingSound.
 */
export function stateExtrasOf(state: PlayerState): Readonly<Record<string, number | true>> {
  return {
    ...(state.readyOnMs === undefined ? {} : { readyOnMs: state.readyOnMs }),
    ...(state.loadsFaster === undefined ? {} : { loadsFaster: state.loadsFaster }),
    ...(state.leavesDriftUpToMs === undefined
      ? {}
      : { leavesDriftUpToMs: state.leavesDriftUpToMs }),
    ...(state.isPageHidden === true ? { isPageHidden: true } : {}),
    ...(state.isPlaceRemembered === true ? { remembersPlace: true } : {}),
    ...(state.isAtTheEnd === true ? { isAtTheEnd: true } : {}),
    ...(state.isSwitchingSound === true ? { isSwitchingSound: true } : {}),
  };
}

/**
 * One thing a device's player did, which the server logs to say why a film jumped or froze (the
 * owner's test, 2026-10-06, where nothing said what a viewer's iPhone did between its jumps):
 * - nudged: played at rate for a moment, driftMs behind the group (ahead when negative);
 * - sought: moved itself from positionMs to toMs, why: "catchUp" (jumping ahead of a group it fell
 *   behind), "hold" (to where a stopped group is), "skip" (a small seek of a player that corrects
 *   by seeks alone, D268 §2), or, a leader's
 *   (D371 §1), "join" (to where a group under way is, as it began to lead) or "command" (where another
 *   device's seek asked, carried out as its own press) or "undone" (back to where the group is, its
 *   person's seek one their link withholds, D372 §4);
 * - loadHeld: a ready player held its loading while its group waits ("held"), or went on ("goesOn")
 *   (D283 §2);
 * - correctsBySeeks: its rate's returns to the group's cost it returnCostMs, more than the drift
 *   left alone, so it corrects by seeks alone from now on (D268 §2);
 * - buffering: began holding its playing group up, or holds its waiting group up, why
 *   (BufferingCause), with its readyState, rate, what it has loaded ahead and how long since its
 *   rate changed (HoldingNotes);
 * - chunkLoaded: loaded one chunk of track ("video" or "audio") in loadMs, at loadedKbps, of a quality
 *   of qualityKbps;
 * - qualitySwitched: began playing the quality of qualityKbps, its link estimated at linkEstimateKbps
 *   once chunks measured it, from the quality of fromQualityKbps, absent for the first it plays,
 *   with why its bitrate controller chose it and the link's samples then (QualitySwitched);
 * - soundMoved: moved its sound from earlierFromMs earlier than its picture to earlierMs, why
 *   (SoundMovedBy), with the latency Web Audio measured then, latencyMs, and whether the move threw
 *   the sound loaded away (isFlushed), what moved it to earlierFromMs (fromWhy) and the latency the
 *   device remembered (rememberedMs): a Fire TV's start waited twice as its move threw its sound
 *   away, and nothing said when or by how much the move changed (the owner's cast, staging,
 *   2026-10-28);
 * - reconnected: connected again after offlineMs, why: "closed" (its socket closed), "silent"
 *   (nothing was heard on it), "shown" (nothing was heard within shownAnswerWithinMs of its page
 *   shown again; offlineMs counted from when it was shown) or "back" (the same, after the way to the
 *   core came back: a lost network's return was logged as "shown", 2026-10-29) or "left" (its page
 *   was left, its socket closed at once, and came back from the back/forward cache);
 * - shownAgain: its page was shown again and its socket answered the ping sent then, why "alive",
 *   after roundTripMs: an S23 unlocked sat 20 s on a socket that heard nothing, and nothing said
 *   so (the owner's VQ105, 2026-10-29);
 * - playRefused: a following player's play, as its page was shown again, was refused, why the
 *   browser's error ("NotAllowedError", "AbortError", "NotSupportedError", "other") or
 *   "stayedPaused" (it said it played and stayed paused), at positionMs, page whether the page had
 *   been pressed (pageActivation): it plays muted and its page offers the tap (playedMutedEvent);
 * - voiceStats: a voice call with partnerDeviceId, as its receiver measured it (D262 §1);
 * - voiceCall: a voice call with partnerDeviceId took a step, why: VoiceCallStep, so a call that
 *   never connects says how far it got (a browser tier's run, 2026-10-07, where nothing did); its
 *   "failed" step carries what the call read of itself as it failed (VoiceCallDiagnosis), where it
 *   read it;
 * - voiceRelayed: a voice call with partnerDeviceId asked the relay, and connected or failed through
 *   it: its relayAccount says why, what each attempt read of itself, which pair carried it, and the
 *   browser and network, kinds and counts alone (D727 §5);
 * - voiceOff: voice turned off, why: the person left ("left") or a call could not connect
 *   ("unreachable");
 * - voiceTalk: the person's microphone opened ("talking"), closed ("stopped"), muted or unmuted
 *   (D281 §2, §3);
 * - ponged: a pong of roundTripMs said where the group is, aheadOfExpectedMs ahead of where the device
 *   expected it (behind when negative), and placed the group anew ("placed") or not ("kept"): the
 *   residuals of a placing kept for minutes are the two clocks' skew (D264, D268 §1);
 * - ownMarkExpired: a seek or pause the follower made fired no event within ownMarkLastsMs, and its
 *   mark was given up (D268 §4);
 * - personsMarkExpired: a pause or play a command of the page's made fired no event within
 *   ownMarkLastsMs, and its person's mark was given up (D630 §1);
 * - devicesMove: the player's element fired a pause or play, why, that would have been a command of
 *   the group's but that nothing said its person made, at positionMs: sent to nobody, the player was
 *   put back where its group is; page what was true of the page then (pageAtMove: hidden, focused,
 *   its person active), recentEvents the player's last events (D630 §2);
 * - groupFollowed: the player moved as the group's change seq asks, heldMs after the change reached
 *   it, why what held it that long (GroupHeldBy): a cast's receiver played on seven seconds after
 *   its remote paused it, and nothing said where those seconds went (the owner, 2026-10-28);
 * - playedMuted: the browser would not start the film with sound at positionMs, for want of a recent
 *   tap, and it plays muted (playedMutedEvent), page whether the page had been pressed
 *   (pageActivation);
 * - unmuted: the person's tap turned the sound on at positionMs (soundOnAtTap), by how they pressed,
 *   the sound's state then, and again "after", soundToldAgainAfterMs later;
 * - playedWhileHeld: the player's element began playing at positionMs while its group did not play
 *   and no command came of it, so its follower paused it again; why what began it: "autoplay", the
 *   element's own autoplay as it loaded, or "page", a play on the page, a press or a media key: a
 *   Fire TV's cast started with a play, a pause and a play, and nothing said what played it first
 *   (the owner's film, staging, 2026-10-28);
 * - playedWithSound: a cast's receiver's film started with its sound on at positionMs, page the
 *   page's activation then (D358 §2);
 * - takenBack: a cast's receiver took its control back, by "back", "select" (OK twice), "tap" (twice)
 *   or "historyBack": a held OK on the Fire TV took it, and the log said only that the cast ended
 *   (VQ122, 2026-10-29);
 * - fullScreen: the player's stage was put full screen ("entered") or the browser refused
 *   ("refused"), by the press that asked, absent as the player opened; or the browser left it
 *   unasked ("left"), a Fire TV's Back or Escape, which takes a cast's control back (D338 §6);
 * - diagnosis: what the player holds at positionMs as it moved itself over a gap ("movedItself"),
 *   stalled ("stalled") or buffered a playlist's first chunk ("bufferedFirst"): its readyState, its
 *   picture's and sound's buffered ranges, its last error, how hls.js placed its first chunks and
 *   whether its media source lets it load.
 */
/** What a catch-up seek's aim ahead of its group rests on (together-load-speed.ts), for its note. */
export type CatchUpAimedBy =
  /** The film held there already: a moment ahead (loadedCatchUpLeadMs). */
  | "loaded"
  /** How long its last seek took to load, with no measure of its link yet. */
  | "lastLoad"
  /** Its last seek's load and the time its link, as measured, takes to fill its buffer (D250 §4). */
  | "fill"
  /** As far as a person waits for their group, its link slower than that (waitAheadAtMostMs). */
  | "mostAhead";

/**
 * A catch-up seek's aim, as its sought note tells it, every part absent for every other seek: where
 * it expected the group then, groupPositionMs; how far ahead of the group it aimed, for its load, aheadForLoadMs,
 * by aimedBy (CatchUpAimedBy); and what that rested on, how long its last seek took to load,
 * lastLoadMs, and the film loaded per second of its link, to a tenth, loadsFaster, absent with no
 * measure. A catch-up a minute ahead of its group said nothing of why (the owner's Chrome, staging,
 * 2026-10-29).
 */
export interface CatchUpAimNote {
  readonly groupPositionMs?: number;
  readonly aheadForLoadMs?: number;
  readonly aimedBy?: CatchUpAimedBy;
  readonly lastLoadMs?: number;
  readonly loadsFaster?: number;
}

export type PlayerNote =
  | {
      readonly kind: "nudged";
      readonly positionMs: number;
      readonly driftMs: number;
      readonly rate: number;
      /** What the player learned its rate going back to the group's costs it (driftCorrection). */
      readonly returnCostMs: number;
    }
  | ({
      readonly kind: "sought";
      readonly positionMs: number;
      readonly toMs: number;
      readonly why: "catchUp" | "hold" | "skip" | "join" | "command" | "undone";
    } & CatchUpAimNote)
  | {
      readonly kind: "chunkLoaded";
      readonly track: "video" | "audio";
      readonly loadMs: number;
      readonly loadedKbps: number;
      readonly qualityKbps: number;
    }
  | {
      readonly kind: "qualitySwitched";
      readonly qualityKbps: number;
      readonly linkEstimateKbps: number | undefined;
      readonly fromQualityKbps?: number;
      /** Why its bitrate controller chose the quality, free text, at most qualitySwitchedTextMost. */
      readonly why?: string;
      /** The link's samples when it chose it (the player's samplesText). */
      readonly linkSamples?: string;
    }
  | {
      readonly kind: "soundMoved";
      readonly earlierFromMs: number;
      readonly earlierMs: number;
      readonly why: SoundMovedBy;
      /** Web Audio's latency, measured, in ms; absent where the sound is not through it. */
      readonly latencyMs?: number;
      readonly isFlushed: boolean;
      /** What moved the sound to earlierFromMs; absent where nothing had. */
      readonly fromWhy?: SoundMovedBy;
      /** The latency the device remembered as its levelling began; absent where it had none. */
      readonly rememberedMs?: number;
    }
  | {
      readonly kind: "reconnected";
      readonly offlineMs: number;
      readonly why: "closed" | "silent" | "shown" | "back" | "left";
    }
  | { readonly kind: "shownAgain"; readonly why: "alive"; readonly roundTripMs: number }
  | {
      readonly kind: "playRefused";
      readonly why: PlayRefusal;
      readonly positionMs: number;
      /** The page's activation then (pageActivation), where the browser says it. */
      readonly page?: string;
    }
  | {
      readonly kind: "voiceStats";
      readonly voice: VoiceCallStats &
        MicrophoneMeasured & {
          readonly partnerDeviceId: number;
          /** What the Talk button's ring reads of the voice going out now, from 0 to 1. */
          readonly ringLevel?: number;
          /** The volume this person set for the partner's voice, 0 to partnerGainMost (2026-10-12). */
          readonly partnerGain?: number;
        };
    }
  | ({
      readonly kind: "voiceCall";
      readonly partnerDeviceId: number;
      readonly why: VoiceCallStep;
    } & Partial<VoiceCallDiagnosis>)
  | {
      readonly kind: "voiceRelayed";
      readonly partnerDeviceId: number;
      readonly relayAccount: VoiceRelayAccount;
    }
  | { readonly kind: "voiceOff"; readonly why: "left" | "unreachable" }
  | { readonly kind: "voiceTalk"; readonly why: "talking" | "stopped" | "muted" | "unmuted" }
  | {
      readonly kind: "ponged";
      readonly roundTripMs: number;
      readonly aheadOfExpectedMs: number;
      readonly why: "placed" | "kept";
    }
  | {
      readonly kind: "playedMuted";
      readonly positionMs: number;
      /** The page's activation then (pageActivation), where the browser says it. */
      readonly page?: string;
    }
  | {
      readonly kind: "playedWhileHeld";
      readonly positionMs: number;
      readonly why: "autoplay" | "page";
    }
  | {
      readonly kind: "playedWithSound";
      readonly positionMs: number;
      /** The page's activation then (pageActivation), where the browser says it. */
      readonly page?: string;
    }
  | {
      readonly kind: "takenBack";
      /** The press that took a cast's control back on its receiver (D338 §6). */
      readonly by: "back" | "select" | "tap" | "historyBack";
      /** For "select": the gap between the two presses and how many keys went up between them. */
      readonly how?: string;
    }
  | {
      readonly kind: "fullScreen";
      readonly why: "entered" | "refused" | "left";
      /** The press that asked; absent as the player opened, and for "left". */
      readonly by?: Press;
    }
  | { readonly kind: "ownMarkExpired"; readonly why: "seek" | "pause" }
  | { readonly kind: "personsMarkExpired"; readonly why: "pause" | "play" }
  | {
      readonly kind: "devicesMove";
      readonly why: "pause" | "play";
      readonly positionMs: number;
      /** What was true of the page (pageAtMove); absent where nothing says. */
      readonly page?: string;
      /** The player's last events, as "<event>[(own)]@<monotonic ms>", oldest first. */
      readonly recentEvents: string;
    }
  | {
      readonly kind: "groupFollowed";
      /** The change of the group the player moved for, by its number (TogetherSnapshot's groupSeq). */
      readonly seq: number;
      /** How long after the change reached it the player moved, in ms. */
      readonly heldMs: number;
      readonly why: GroupHeldBy;
    }
  | {
      /**
       * A following player beginning to hold its group up while the group plays, or holding up its
       * group's wait: a Fire TV reported buffering some 350 ms after each nudge of its rate, and a
       * Firefox held its group's wait for good, and nothing said why (the owner's casts, staging,
       * 2026-10-28).
       */
      readonly kind: "buffering";
      readonly why: BufferingCause;
      readonly positionMs: number;
      readonly readyState: number;
      /** The rate it plays at now. */
      readonly rate: number;
      /** How much film it has loaded ahead of where it is, in ms. */
      readonly loadedAheadMs: number;
      /** How long since its follower last changed its rate, in ms; absent when it never has. */
      readonly sinceRateChangeMs?: number;
    }
  | { readonly kind: "correctsBySeeks"; readonly returnCostMs: number }
  | { readonly kind: "loadHeld"; readonly why: "held" | "goesOn" }
  | {
      readonly kind: "leaderCommand";
      readonly why: "pause" | "seek" | "play";
      /** The player's last events, as "<event>[(own)]@<monotonic ms>", oldest first. */
      readonly recentEvents: string;
    }
  | {
      readonly kind: "diagnosis";
      readonly why: "movedItself" | "stalled" | "bufferedFirst";
      readonly positionMs: number;
      readonly readyState: number;
      readonly videoBuffered: string;
      readonly audioBuffered: string;
      readonly lastError: string;
      /** How hls.js placed its first chunks (diagnosisOf). */
      readonly mapping: string;
      /** Whether an iPhone's media source lets it load: "streaming", "stopped" or "". */
      readonly mediaSourceState: string;
    }
  | {
      readonly kind: "unmuted";
      readonly positionMs: number;
      /** At the tap, absent; "after", soundToldAgainAfterMs later. */
      readonly why?: "after";
      /** How the person pressed, where the page says. */
      readonly by?: Press;
      /** The sound then (soundStateOf). */
      readonly soundState?: string;
    }
  | {
      /** A guest's page asking for a tap to continue, and how the browser came to show it. */
      readonly kind: "continueAsked";
      readonly why: "navigate" | "reload" | "back_forward" | "prerender";
      /** How long since the page loaded, and whether it joined itself. */
      readonly page: string;
    };

/**
 * What moved a player's sound: the latency its device remembered, before it is measured
 * ("remembered"); Web Audio's latency, measured ("measured"); the person's offset ("offset"); or
 * the sound found playing straight from the element after all, with no latency to make up
 * ("direct").
 */
export type SoundMovedBy = "remembered" | "measured" | "offset" | "direct";

/**
 * How a browser refused a following player's play: the error its play() was rejected with, by the
 * names a browser gives (any other is "other"), or "stayedPaused", resolved with the video still
 * paused.
 */
export type PlayRefusal =
  "NotAllowedError" | "AbortError" | "NotSupportedError" | "other" | "stayedPaused";

/**
 * What held a player from following its group's change as it arrived: nothing ("atOnce"), its page
 * hidden on a handheld, whose film waits there ("hidden"), its own command awaiting the group's
 * answer ("awaitingAnswer"), or its film not yet loaded far enough to be moved ("loading").
 */
export type GroupHeldBy = "atOnce" | "hidden" | "awaitingAnswer" | "loading";

/**
 * What makes a following player hold its group up: it has not yet once been where the group is
 * ("notCaughtUp"), or, seeking now or since, refilling after a seek ("seeking"), its video saying it
 * has too little to play on ("notReady"), or refilling after its video waited for data ("waiting").
 */
export type BufferingCause = "notCaughtUp" | "seeking" | "notReady" | "waiting";

/**
 * A step a voice call takes: it sent its offer, sent its answer to one, took the answer to its
 * own, connected or failed; or a signal came from a device it has no call with, and was dropped.
 */
export type VoiceCallStep =
  "offered" | "answered" | "accepted" | "connected" | "failed" | "signalDropped";

/** How a person pressed: a touch's tap, a mouse's click, or a key (a remote's OK among them). */
export type Press = "tap" | "click" | "key";
