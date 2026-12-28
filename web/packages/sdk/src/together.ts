// SPDX-License-Identifier: MPL-2.0

import {
  array,
  boolean,
  check,
  literal,
  number,
  object,
  optional,
  picklist,
  pipe,
  string,
  transform,
  type GenericSchema,
} from "valibot";

import { castStates, type CastState } from "./cast-state.ts";
import { apiPrefix } from "./client.ts";
import {
  pictureChoiceSchema,
  playbackPictureSchema,
  type PictureChoice,
  type PlaybackPicture,
} from "./playback-picture.ts";
import {
  playbackSoundSchema,
  soundChoiceSchema,
  type PlaybackSound,
  type SoundChoice,
} from "./playback-sound.ts";
import {
  readSocketMessage,
  refusalReporter,
  type MessageSchemas,
  type SocketRead,
} from "./socket-message.ts";

/**
 * The one version of everything the client speaks to the core: the API, Watch Together and the live
 * connection (D675 §1), said as v in each socket's hello and in no later message (§4). The core
 * ends a hello of a version it does not speak, versionMismatchCode.
 */
export const coreProtocolVersion = 14;

/**
 * The code the core rejects a message of another version than its own with: this page is older or
 * newer than the core, whose client a reload fetches. The connection ends on it ("versionMismatch").
 */
export const versionMismatchCode = "versionMismatch";

/**
 * The code the core rejects a message with whose key no message of its version has, naming the key
 * (D670): nothing in it is acted on. Before the welcome, its hello refused, the page cannot join, and
 * the connection ends for the key ("unknownKey", D672 §1), which the page asks about before it
 * reloads; after, the connection goes on, and the page answers the key (together-unknown-key.ts).
 */
export const unknownKeyCode = "unknownKey";

/**
 * The group's play state (watch-together.md, Sync): Waiting is to play, standing where its leader is
 * until the leader plays (D371 §1).
 */
export type GroupState = "idle" | "waiting" | "paused" | "playing";

/** What changed the group: the server's codes for its events (internal/core/together, EventKind). */
export type GroupEvent =
  | "played"
  | "paused"
  | "seeked"
  | "changedRate"
  | "changedItem"
  | "stopped"
  | "leaderPlays"
  | "waitingFor"
  | "everyoneLeft"
  | "resumedOnReturn";

const groupEvents: readonly GroupEvent[] = [
  "played",
  "paused",
  "seeked",
  "changedRate",
  "changedItem",
  "stopped",
  "leaderPlays",
  "waitingFor",
  "everyoneLeft",
  "resumedOnReturn",
];

/** The group as the server tells it: what plays, where, how fast, and the named event that made it so. */
export interface GroupView {
  readonly state: GroupState;
  readonly positionMs: number;
  readonly rate: number;
  /** What plays; 0 while nothing does, every screen black (D246 §5). */
  readonly fileId: number;
  /**
   * The title fileId plays as, the one the host opened it from: one file filed both as a film and as
   * an episode plays as the episode put on from its series (B0 question 20). Undefined for the title
   * it is filed as first.
   */
  readonly itemId?: number | undefined;
  /** What changed, as a code the client words (D188); undefined for none, or one it does not know. */
  readonly event?: GroupEvent | undefined;
  /** Where a seek jumped from; positionMs is where it jumped to. 0 for any other event. */
  readonly seekedFromMs: number;
  /** The member whose command or state caused the event; undefined when no one did. */
  readonly byMemberId?: number | undefined;
  /**
   * Whether a Paused group is held for want of a player, everyone's screen gone while it played, to
   * play on from where it stands as one comes back (D375); false for a person's pause. A held group
   * is paused: nothing plays and its clock stands still.
   */
  readonly isHeldPlaying: boolean;
  /**
   * What fileId is called in the host's libraries, for a member who reads no title of them, a guest
   * by link alone (D762); undefined where nothing plays or it is unknown.
   */
  readonly filmName?: string | undefined;
  /** The poster of what plays, the one image of the host's a viewer may fetch (D762); undefined for none. */
  readonly posterSha256?: string | undefined;
  /** The 16:9 picture shown in the poster's place, for a film with no poster; a viewer may fetch it too. */
  readonly stillSha256?: string | undefined;
  /** How long what plays runs; undefined where unknown. */
  readonly durationMs?: number | undefined;
  /** An episode's show; undefined for a film or where unknown (D787 §9). */
  readonly showName?: string | undefined;
  /** An episode's aired season number; undefined for a film or where unknown. */
  readonly seasonNumber?: number | undefined;
  /** An episode's number in its aired season; undefined for a film or where unknown. */
  readonly episodeNumber?: number | undefined;
  /** A film's year; undefined for an episode or where unknown. */
  readonly year?: number | undefined;
  /** A film's first two genres, by name; undefined for an episode or where unknown. */
  readonly genres?: readonly string[] | undefined;
}

/**
 * A device whose link carries less than its lowest quality needs, as it said with both numbers
 * (D247 §8); linkKbps is undefined when it was not measured.
 */
export interface CannotKeepUp {
  readonly linkKbps?: number | undefined;
  readonly lowestKbps: number;
}

/**
 * What a device does for its member (D120): plays the film, carries their voice, or both. A
 * voice device takes no part in the group's sync.
 */
export type DeviceRole = "video" | "panel" | "both";

/** What a page waits on before its film can play, as it tells the session; "" for nothing. */
export type Standing = "" | "needsTap";

/**
 * Where a playing device stands with its group, as the server reads it: what its page waits on,
 * loading its first buffer, catching up, buffering, suspended, or watching; undefined for a voice
 * device, or one waiting on nothing while the session plays nothing.
 */
type DeviceStatus = "needsTap" | "loading" | "catchingUp" | "buffering" | "suspended" | "watching";

const deviceStatuses: readonly DeviceStatus[] = [
  "needsTap",
  "loading",
  "catchingUp",
  "buffering",
  "suspended",
  "watching",
];

/**
 * How a player plays the film, as it tells its session (D371 §4): delivered as it is ("direct") or
 * from its ladder ("converted"), the quality it plays and the link it estimated as it chose it, in
 * kb/s, each undefined while unknown. A cast's remote shows the receiver's: the owner, "The controller
 * side should get information about playback, such as the transcoding and bandwidth choices".
 */
export interface PlaybackReport {
  /**
   * The playback it plays by, which a cast's remote puts in its problem report for the core's lines
   * of it to be found (proposals-2026-12-02 E6); undefined where it does not say.
   */
  readonly playbackId?: number | undefined;
  readonly delivery: "direct" | "converted";
  readonly qualityKbps?: number | undefined;
  readonly linkKbps?: number | undefined;
  /** How its film sounds and what of it may be chosen; undefined where it does not say. */
  readonly sound?: PlaybackSound | undefined;
  /** What its film shows that may be chosen, subtitles and the original; undefined where unsaid. */
  readonly picture?: PlaybackPicture | undefined;
}

/** One device of a member in the roster, and its health. */
export interface RosterDevice {
  readonly id: number;
  readonly role: string;
  readonly isBuffering: boolean;
  /** Its word that even its lowest quality is beyond its link; undefined while it keeps up. */
  readonly cannotKeepUp?: CannotKeepUp | undefined;
  /** Where it stands with its group (DeviceStatus). */
  readonly status?: DeviceStatus | undefined;
  /**
   * Whether it leads the session: the screen that is the film, whose position is the group's, which
   * nothing steers (D371 §1); absent from a roster that does not say.
   */
  readonly isLeader?: boolean;
  /**
   * Why it leads, as the server's leaderChanged line says it ("putOn", "leaderGone:hidden"), for a
   * debug view; absent from every other device.
   */
  readonly leadsBecause?: string | undefined;
  /** How it plays the film, as it said (D371 §4); undefined until it says. */
  readonly playback?: PlaybackReport | undefined;
  /** For a cast's castee, what state its cast is in (D555 §4); absent for every other device. */
  readonly castState?: CastState | undefined;
  /** Its own word that its link is poor (together-link.ts, D740 §10); false until it says. */
  readonly isLinkPoor?: boolean;
  /**
   * Whether it is a cast's in its person's place, a TV they cast to, which never counts as their
   * presence: their status follows a device of their own (D867 §12); false for every other.
   */
  readonly isCastee?: boolean;
  /** Its own word that its voice sends (together-voice-hearing.ts, D867 §12); false until it says. */
  readonly isSendingVoice?: boolean;
}

/** One member in the roster: the name they chose, whether they host, and their devices. */
export interface RosterMember {
  readonly id: number;
  readonly name: string;
  /**
   * Their place in the order the session's people joined it, from 0, the host's: the server's, kept
   * while they are in, whoever leaves, so every device colours them alike (D740 §2).
   */
  readonly joinOrder: number;
  readonly isHost: boolean;
  /**
   * The name of the device they joined on, as it named itself, "Chrome on Android", by which two
   * people of one name are told apart (D742 §3); absent until such a device of theirs attaches.
   */
  readonly device?: string | undefined;
  readonly devices: readonly RosterDevice[];
  /**
   * What a guest may do to playback, as the host gives it once they are in, none at every join (R24,
   * D752 §7); absent for the host, who has every right.
   */
  readonly rights?: PlaybackRights | undefined;
  /**
   * When their connection was lost, in milliseconds of the Unix epoch: the last device of their own
   * went without their leaving; kept until one is back or the session ends (D867 §1, §12). Absent
   * while one is attached.
   */
  readonly lostAtMs?: number | undefined;
}

/**
 * Why a session ended for this device: the host ended it, the host removed this member, the
 * member left, the server ended it after a long time with nothing playing and no one doing
 * anything in it ("idle", D346), or the server no longer knows the membership at all ("gone").
 */
export type TogetherEndReason =
  | "hostEnded"
  | "idle"
  | "ejected"
  | "movedAway"
  | "left"
  | "gone"
  | "uploadFull"
  /**
   * A cast's ends (D337): its receiver took control back, its remote stopped it, or its receiver
   * was gone for two minutes (D364 §6); or, asked whether to play it, the receiver said Not now or
   * nothing for a minute (D358 §3, §4). No cast replaces another (D386 §1). Or the Watch Together
   * session its receiver took its person's part in ended, and the cast with it (D389 §1).
   */
  | "takenBack"
  | "stopped"
  | "receiverGone"
  | "declined"
  | "unanswered"
  | "sessionEnded"
  /**
   * A cast's end by its receiver as the core refused its hello for its version: it could not go on
   * (D675 §9; the owner, 2026-12-11).
   */
  | "receiverRefusedForVersion"
  /**
   * A cast's end by its receiver as it took another sender's cast in its place: another device took
   * the receiver over (D804).
   */
  | "receiverTakenByAnother"
  /**
   * A cast's end by its receiver as it cast the film onward to another device: the film comes back
   * to its sender paused, and the sender has no part in the onward cast (D809).
   */
  | "receiverCastOnward"
  /** A cast's end as its receiver, a device of the person's, took another film over (D875 §7). */
  | "receiverPlaysOther"
  /** No end: a cast's own session let go as it moved into a Watch Together part (D555 §2). */
  | "castMoved"
  /**
   * Said by no server: the core refused this page's messages for their version (versionMismatchCode),
   * so the page is older or newer than the core, and a reload fetches the client it speaks with.
   */
  | "versionMismatch"
  /**
   * Said by no server: the core refused this page's hello for a key it does not know (unknownKeyCode,
   * D672 §1). The page may be older than the core, which a reload mends, or the client the core
   * serves, whose hello has a bug no reload mends: only the page can ask which (D672 §2).
   */
  | "unknownKey"
  /**
   * Said by no server: the connection ended with an error of a code this page does not know (D675
   * §8). Said to the person as "gone" is (overReason).
   */
  | "refused";

/**
 * The end reason whose sentence says reason to a person: "refused", an end no sentence of its own
 * says, is said as "gone"; every other as itself.
 */
export function overReason(reason: TogetherEndReason): Exclude<TogetherEndReason, "refused"> {
  return reason === "refused" ? "gone" : reason;
}

/** An error message's error, in the API's one shape (D675 §8): its code, and a message for the log. */
export interface SocketError {
  readonly code: string;
  readonly message: string;
}

/** The schema of a socket's error (together.SocketError, live's alike). */
export const socketErrorSchema: GenericSchema<unknown, SocketError> = object({
  code: string(),
  message: optional(string(), ""),
});

/**
 * Where a castee said its film stood as it ended its cast itself (together.CastPlace): its position,
 * and whether paused there (D675 §9; the device walk of 2026-12-11).
 */
export interface CastEndPlace {
  readonly positionMs: number;
  readonly isPaused: boolean;
}

const endReasons: readonly TogetherEndReason[] = [
  "hostEnded",
  "idle",
  "ejected",
  "movedAway",
  "left",
  "uploadFull",
  "takenBack",
  "stopped",
  "receiverGone",
  "declined",
  "unanswered",
  "sessionEnded",
  "receiverRefusedForVersion",
  "receiverTakenByAnother",
  "receiverCastOnward",
  "receiverPlaysOther",
  "castMoved",
];

/** How a device follows its group, as the server's settings said when it was welcomed (D250 §1). */
export interface SyncTuning {
  /** How far off the group's position a player is left alone. */
  readonly leaveDriftUpToMs: number;
  /** The most a nudge plays faster or slower, as a percent of the group's rate. */
  readonly nudgeMostPercent: number;
  /** How far off a player seeks rather than nudges. */
  readonly seekDriftBeyondMs: number;
  /**
   * How far off the group's position a player that corrects by seeks alone is left alone: one
   * whose rate's changes cost it more than leaveDriftUpToMs (D268 §2).
   */
  readonly seekOnlyLeaveDriftUpToMs: number;
  /** How full a player catching up aims to have its buffer when the group reaches it, in percent. */
  readonly catchUpBufferPercent: number;
  /**
   * How long after it starts playing, finishes a seek or changes its rate a player's position is
   * not read for drift: Safari's stands still for up to 250 ms then (D250 §7).
   */
  readonly settleAfterChangeMs: number;
  /** Whether a nudged player's sound keeps its pitch (D250 §7). */
  readonly shouldNudgeKeepPitch: boolean;
  /**
   * Whether the browser cancels echo on the microphone for voice: headphones need none (D63), and
   * on Android it makes a call of it.
   */
  readonly shouldCancelMicrophoneEcho: boolean;
  /** Whether the browser's gain control and noise suppression work on the microphone for voice. */
  readonly shouldBrowserLevelMicrophone: boolean;
}

/** The tuning a device follows by before its welcome says, or where it says none: the settings' starting values. */
export const startingTuning: SyncTuning = {
  leaveDriftUpToMs: 150,
  nudgeMostPercent: 10,
  seekDriftBeyondMs: 3000,
  seekOnlyLeaveDriftUpToMs: 400,
  catchUpBufferPercent: 80,
  settleAfterChangeMs: 300,
  shouldNudgeKeepPitch: true,
  shouldCancelMicrophoneEcho: false,
  shouldBrowserLevelMicrophone: true,
};

/**
 * What a member may do to playback (D271 §4, D471 §2): the host everything, a guest what their link
 * gives, play and pause, changing the position, and the episode after or before, each its own.
 */
export interface PlaybackRights {
  readonly canPlayPause: boolean;
  readonly canSeek: boolean;
  /** Whether they may put on the next or previous episode, and so are shown Up next (D471 §2). */
  readonly canNext: boolean;
}

/** The host's rights: every one. */
export const everyRight: PlaybackRights = { canPlayPause: true, canSeek: true, canNext: true };

/** No right: what a device has before its welcome says. */
export const noRight: PlaybackRights = { canPlayPause: false, canSeek: false, canNext: false };

/** A message the server sends, as read (cut-a §5.1). */
export type TogetherServerMessage =
  | {
      readonly type: "welcome";
      readonly seq: number;
      readonly memberId: number;
      /** This device's own id, as the roster lists it. */
      readonly deviceId: number;
      readonly isHost: boolean;
      /** What this device's member may do to playback (D271 §4). */
      readonly rights: PlaybackRights;
      readonly group: GroupView;
      readonly roster: readonly RosterMember[];
      /** Whether the session is open to others, Watch Together's (D841 §3). */
      readonly isOpen: boolean;
      readonly tuning: SyncTuning;
    }
  | { readonly type: "group"; readonly seq: number; readonly group: GroupView }
  | {
      readonly type: "roster";
      readonly roster: readonly RosterMember[];
      /** Whether the session is open to others, Watch Together's (D841 §3). */
      readonly isOpen: boolean;
    }
  /**
   * An error in the API's one shape (D675 §8): a command refused, the connection going on, or, ends,
   * the connection ended, its close next, whose reason is the code.
   */
  | {
      readonly type: "error";
      readonly error: SocketError;
      /** The wire's endsConnection: whether the connection ends, its close next. */
      readonly isEnding: boolean;
      readonly basedOnSeq: number;
      /** The key the core did not know, for unknownKeyCode (D670); "" for any other code. */
      readonly key: string;
    }
  | {
      readonly type: "pong";
      readonly tMono: number;
      /** Where the group is as the server answers (D264); undefined from a server that says not. */
      readonly group?: GroupView | undefined;
    }
  | {
      readonly type: "ended";
      readonly reason: TogetherEndReason;
      /** Where a castee that ended its cast itself said its film stood; undefined where it said not. */
      readonly place?: CastEndPlace | undefined;
      /**
       * For movedAway, the name of the device the part moved to, by its sign-in; undefined where it
       * is not known (D740 §4).
       */
      readonly device?: string | undefined;
    }
  /**
   * The host, memberId, moved the session to another device of theirs, named device ("" where it is
   * not known): told to the guests, who stay (D740 §4).
   */
  | { readonly type: "hostMoved"; readonly memberId: number; readonly device: string }
  | { readonly type: "rtc"; readonly fromDeviceId: number; readonly signal: VoiceSignal }
  | { readonly type: "sound"; readonly fromDeviceId: number; readonly choice: SoundChoice }
  | { readonly type: "picture"; readonly fromDeviceId: number; readonly choice: PictureChoice };

/**
 * One piece of voice signalling between two devices, which the server relays without reading
 * (D193 §4): a session description, or one ICE candidate as its JSON text. An offer made with the
 * relay's servers says the rung it asks (relay, the ladder's need, 1 or 2), so its answer is made
 * with them too (D727 §2); absent for one made without.
 */
export type VoiceSignal =
  { readonly sdp: string; readonly relay?: number } | { readonly candidate: string };

/** A rights object, as the server's Rights sends every field of it. */
const rightsSchema: GenericSchema<unknown, PlaybackRights> = object({
  canPlayPause: boolean(),
  canSeek: boolean(),
  canNext: boolean(),
});

/** A welcome's tuning, as the server's Tuning sends every field of it. */
const tuningSchema: GenericSchema<unknown, SyncTuning> = object({
  leaveDriftUpToMs: number(),
  nudgeMostPercent: number(),
  seekDriftBeyondMs: number(),
  seekOnlyLeaveDriftUpToMs: number(),
  catchUpBufferPercent: number(),
  settleAfterChangeMs: number(),
  shouldNudgeKeepPitch: boolean(),
  shouldCancelMicrophoneEcho: boolean(),
  shouldBrowserLevelMicrophone: boolean(),
});

/**
 * A value one of known names, read as undefined where it is a string this client does not know: what
 * a newer server may add to the group's events, a device's statuses and a cast's states, each of which
 * this client shows nothing for.
 */
function knownOrNone<T extends string>(known: readonly T[]): GenericSchema<unknown, T | undefined> {
  return pipe(
    string(),
    transform((value) => known.find((each) => each === value)),
  );
}

const groupStates: readonly GroupState[] = ["idle", "waiting", "paused", "playing"];

/**
 * The group, as the server's GroupView sends it: state, positionMs, rate and fileId always; itemId,
 * event, byMemberId, seekedFromMs, isHeldPlaying, filmName, posterSha256, stillSha256, durationMs, showName, seasonNumber, episodeNumber, year and genres omitted where
 * zero, empty or false (omitempty).
 */
const groupSchema: GenericSchema<unknown, GroupView> = object({
  state: picklist(groupStates),
  positionMs: number(),
  rate: number(),
  fileId: number(),
  itemId: optional(number()),
  event: optional(knownOrNone(groupEvents)),
  seekedFromMs: optional(number(), 0),
  byMemberId: optional(number()),
  isHeldPlaying: optional(boolean(), false),
  filmName: optional(string()),
  posterSha256: optional(string()),
  stillSha256: optional(string()),
  durationMs: optional(number()),
  showName: optional(string()),
  seasonNumber: optional(number()),
  episodeNumber: optional(number()),
  year: optional(number()),
  genres: optional(array(string())),
});

/**
 * A roster device's playback, as the server's Playback sends it: delivery always, one the server
 * takes (direct or converted); the rest omitted where zero or none (omitempty).
 */
const playbackSchema: GenericSchema<unknown, PlaybackReport> = object({
  playbackId: optional(number()),
  delivery: picklist(["direct", "converted"]),
  qualityKbps: optional(number()),
  linkKbps: optional(number()),
  sound: optional(playbackSoundSchema),
  picture: optional(playbackPictureSchema),
});

/**
 * A roster device, as the server's DeviceView sends it: id and role always; isBuffering, isLeader and
 * isLinkPoor, isCastee and isSendingVoice omitted where false, cannotKeepUp, status, leadsBecause, playback and castState where none
 * (omitempty).
 */
const rosterDeviceSchema: GenericSchema<unknown, RosterDevice> = object({
  id: number(),
  role: string(),
  isBuffering: optional(boolean(), false),
  cannotKeepUp: optional(object({ linkKbps: optional(number()), lowestKbps: number() })),
  status: optional(knownOrNone(deviceStatuses)),
  isLeader: optional(boolean(), false),
  leadsBecause: optional(string()),
  playback: optional(playbackSchema),
  castState: optional(knownOrNone(castStates)),
  isLinkPoor: optional(boolean(), false),
  isCastee: optional(boolean(), false),
  isSendingVoice: optional(boolean(), false),
});

/**
 * A roster, as the server's MemberView sends each member: joinOrder omitted where 0, isHost where
 * false, rights for the host and lostAtMs while they are not lost (omitempty).
 */
const rosterSchema: GenericSchema<unknown, readonly RosterMember[]> = array(
  object({
    id: number(),
    name: string(),
    joinOrder: optional(number(), 0),
    isHost: optional(boolean(), false),
    device: optional(string()),
    devices: array(rosterDeviceSchema),
    rights: optional(rightsSchema),
    lostAtMs: optional(number()),
  }),
);

/**
 * An rtc message's signalling, as the server's Outbound relays it: sdp or candidate, the other
 * omitted (omitempty), an offer's relay with its sdp; one carrying neither is refused.
 */
const rtcSchema: GenericSchema<unknown, TogetherServerMessage> = pipe(
  object({
    type: literal("rtc"),
    fromDeviceId: number(),
    sdp: optional(string(), ""),
    candidate: optional(string(), ""),
    relay: optional(number(), 0),
  }),
  check((rtc) => rtc.sdp !== "" || rtc.candidate !== "", "an sdp or a candidate"),
  transform(({ fromDeviceId, sdp, candidate, relay }): TogetherServerMessage => ({
    type: "rtc",
    fromDeviceId,
    signal: sdp === "" ? { candidate } : { sdp, ...(relay > 0 && { relay }) },
  })),
);

/**
 * Each message the session socket reads, as the server's Outbound sends it: seq, memberId, isHost,
 * roster, tMono, basedOnSeq, code and reason omitted where zero, false or empty (omitempty), read as
 * those; a welcome always says its rights, group, roster and tuning. An ended message's reason this
 * client does not know is "gone", as a membership the server no longer knows.
 */
const togetherSchemas: MessageSchemas<TogetherServerMessage> = new Map<
  string,
  GenericSchema<unknown, TogetherServerMessage>
>([
  [
    "welcome",
    object({
      type: literal("welcome"),
      seq: optional(number(), 0),
      memberId: number(),
      deviceId: number(),
      isHost: optional(boolean(), false),
      rights: rightsSchema,
      group: groupSchema,
      roster: optional(rosterSchema, () => []),
      isOpen: optional(boolean(), false),
      tuning: tuningSchema,
    }),
  ],
  ["group", object({ type: literal("group"), seq: optional(number(), 0), group: groupSchema })],
  [
    "roster",
    object({
      type: literal("roster"),
      roster: optional(rosterSchema, () => []),
      isOpen: optional(boolean(), false),
    }),
  ],
  [
    "error",
    pipe(
      object({
        type: literal("error"),
        error: socketErrorSchema,
        endsConnection: boolean(),
        // together.Outbound omits a zero basedOnSeq and an empty key (omitempty).
        basedOnSeq: optional(number(), 0),
        key: optional(string(), ""),
      }),
      transform(({ endsConnection: isEnding, ...rest }): TogetherServerMessage => ({
        ...rest,
        isEnding,
      })),
    ),
  ],
  [
    "pong",
    object({ type: literal("pong"), tMono: optional(number(), 0), group: optional(groupSchema) }),
  ],
  [
    "ended",
    object({
      type: literal("ended"),
      reason: pipe(
        optional(string(), ""),
        transform((reason) => endReasons.find((each) => each === reason) ?? "gone"),
      ),
      place: optional(object({ positionMs: number(), isPaused: optional(boolean(), false) })),
      device: optional(string()),
    }),
  ],
  [
    "hostMoved",
    object({ type: literal("hostMoved"), memberId: number(), device: optional(string(), "") }),
  ],
  ["rtc", rtcSchema],
  [
    "sound",
    pipe(
      object({ type: literal("sound"), fromDeviceId: number(), sound: soundChoiceSchema }),
      transform(({ fromDeviceId, sound }): TogetherServerMessage => ({
        type: "sound",
        fromDeviceId,
        choice: sound,
      })),
    ),
  ],
  [
    "picture",
    pipe(
      object({ type: literal("picture"), fromDeviceId: number(), picture: pictureChoiceSchema }),
      transform(({ fromDeviceId, picture }): TogetherServerMessage => ({
        type: "picture",
        fromDeviceId,
        choice: picture,
      })),
    ),
  ],
]);

/** One message the server sent, as text, read by its kind's schema (SocketRead). */
export function readTogetherMessage(text: string): SocketRead<TogetherServerMessage> {
  return readSocketMessage(togetherSchemas, text);
}

/**
 * A session socket's reader: each message read, or undefined for one refused, each kind of refusal
 * reported once (refusalReporter), or of a kind this client does not use, which it passes over
 * without a word, as it always has.
 */
export function togetherMessageReader(): (text: string) => TogetherServerMessage | undefined {
  const reportRefusal = refusalReporter("session socket");
  return (text) => {
    const read = readTogetherMessage(text);
    if (read.outcome === "refused") {
      reportRefusal(read.why);
    }
    return read.outcome === "read" ? read.message : undefined;
  };
}

/** What a socket's owner hears from it. */
export interface TogetherSocketListeners {
  readonly onOpen: () => void;
  readonly onMessage: (text: string) => void;
  /**
   * The socket closed, with the close frame's code (1008: the server refused the hello) and its
   * reason, the server's words, where it said any.
   */
  readonly onClose: (code: number, reason?: string) => void;
}

/** An open session WebSocket, as the connection uses it. */
export interface TogetherSocket {
  readonly send: (text: string) => void;
  readonly close: () => void;
}

/** Opens a session WebSocket whose events go to listeners: the browser's, or a test's stand-in. */
export type OpenTogetherSocket = (listeners: TogetherSocketListeners) => TogetherSocket;

/**
 * The session WebSocket of the server at origin (GET /socket), over the browser's WebSocket:
 * wss: where the page is https:. Nothing secret is in its address; the credential goes in the
 * hello (D154).
 */
export function browserTogetherSocket(origin: string): OpenTogetherSocket {
  return (listeners) => {
    const address = new URL(`${apiPrefix}/socket`, origin);
    address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(address);
    socket.addEventListener("open", listeners.onOpen);
    socket.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (typeof event.data === "string") {
        listeners.onMessage(event.data);
      }
    });
    socket.addEventListener("close", (event) => {
      listeners.onClose(event.code, event.reason);
    });
    return {
      send: (text) => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(text);
        }
      },
      close: () => {
        socket.close();
      },
    };
  };
}
