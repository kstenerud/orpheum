// SPDX-License-Identifier: MPL-2.0

import { wirePicture } from "./playback-picture.ts";
import { wireSound } from "./playback-sound.ts";
import type { PlaybackTracks } from "./playback-tracks.ts";
import type { LeftPage, ShownPage } from "./shown-page.ts";
import { expectedPositionMs } from "./together-drift.ts";
import {
  noRight,
  startingTuning,
  coreProtocolVersion,
  unknownKeyCode,
  versionMismatchCode,
  type CastEndPlace,
  type DeviceRole,
  type GroupView,
  type OpenTogetherSocket,
  type PlaybackReport,
  type PlaybackRights,
  type RosterMember,
  type SyncTuning,
  type TogetherEndReason,
  type TogetherServerMessage,
} from "./together.ts";

/**
 * How far apart two devices' clocks are taken to run, in parts per million: a placing ages by this
 * share of its age, so one a few minutes old gives way to a pong whose round trip is a little
 * longer (D268 §1; BBC's figure for DVB-CSS, which assumes 50 ppm of frequency error).
 */
const assumedClockSkewPpm = 50;

/**
 * Whether the device is connected: connecting the first time (or not yet opened, or closed by its
 * page), welcomed, connecting again after a drop, or ended (the session is over for it).
 */
type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "ended";

/** The host moving the session to another device of theirs, as a guest is told it (D740 §4). */
interface HostMoved {
  /** The host's member. */
  readonly memberId: number;
  /** The device's name, by its sign-in; "" where the server did not know it. */
  readonly device: string;
  /** When it was heard, on the monotonic clock: where the film stood then is the group's then. */
  readonly heardAtMs: number;
}

/** The film taken back from the session the host hosts, as the host's devices are told it (D875 §6). */
interface FilmTaken {
  /** The device's name, by its sign-in; "" where the server did not know it. */
  readonly device: string;
  /** The session the film is in now, the device's own. */
  readonly sessionId: number;
  /** When it was heard, on the monotonic clock: a new one each time. */
  readonly heardAtMs: number;
}

/** What the connection knows of the session now. */
export interface TogetherSnapshot {
  readonly status: ConnectionStatus;
  readonly memberId: number | undefined;
  /**
   * This device's own id in the roster, as its welcome said, a new one on each connection;
   * undefined, or absent, until then.
   */
  readonly deviceId?: number | undefined;
  readonly isHost: boolean;
  /** What this device's member may do to playback, as the welcome said (D271 §4). */
  readonly rights: PlaybackRights;
  readonly group: GroupView | undefined;
  /**
   * The number of the group's change that group is, as the server counts them; absent until the
   * welcome. A player's word that it followed a change names it (the groupFollowed note).
   */
  readonly groupSeq?: number;
  /** The monotonic time at which group arrived: a playing group has moved on from it since. */
  readonly groupReceivedMonoMs: number;
  /**
   * The round trip of the pong that last placed group, in ms: it arrived half of it after the
   * server said it (D264). Undefined while the group message that announced it places it, whose
   * wait on the way no one knows.
   */
  readonly groupPlacedByRttMs: number | undefined;
  readonly roster: readonly RosterMember[];
  /**
   * The tracks of each castee playback the core last sent, the newest first, at most
   * tracksKeptMost: found by the playbackId a castee's report names (casteeTracksIn, D905 §1).
   */
  readonly tracks: readonly PlaybackTracks[];
  /**
   * Whether the session is open to others, Watch Together's, as its welcome and rosters say: a
   * device's own is not until Start opens it (D841 §3). Absent until the welcome.
   */
  readonly isOpen?: boolean | undefined;
  /** Why it ended, when the server ended it; undefined while it goes on or when closed here. */
  readonly endReason: TogetherEndReason | undefined;
  /**
   * Where a castee that ended its cast itself said its film stood, told with the end; undefined
   * where it said not, or the session goes on.
   */
  readonly endPlace?: CastEndPlace | undefined;
  /**
   * For an end movedAway, the name of the device the part moved to, by its sign-in, where the server
   * said it (D740 §4); undefined where it said not, or the session goes on.
   */
  readonly endMovedTo?: string | undefined;
  /**
   * For an end movedAway, the session the film went into where it is not the one ended, which Take
   * back finds it by (D875 §6); undefined otherwise.
   */
  readonly endMovedInto?: number | undefined;
  /**
   * The last time the host moved the session to another device of theirs, as a guest is told (D740
   * §4): undefined until they do, a new one each time.
   */
  readonly hostMoved?: HostMoved | undefined;
  /** The last time a device took the film back from the session the host hosts (D875 §6). */
  readonly filmTaken?: FilmTaken | undefined;
  /** The shortest round trip a ping has measured on this connection, in ms. */
  readonly minimumRttMs: number | undefined;
  /** The last command the server refused, by its code (cut-a §5.2). */
  readonly lastRejectionCode: string | undefined;
  /**
   * How many messages that answer a command, a group or a rejection, have been heard: a command
   * is answered once it moves on, and a pong or a roster is no answer.
   */
  readonly answersHeard: number;
  /** How to follow the group, as the welcome said (D250 §1). */
  readonly tuning: SyncTuning;
}

/** What a connection needs. */
export interface TogetherConnectionOptions {
  /** The membership credential, sent in the hello, never in the address (D154). */
  readonly credential: string;
  /**
   * The web client's script the page runs, said in the hello for the server's log, so a device's
   * report says which client made it (agent-failures A28); undefined for a development page.
   */
  readonly clientScript?: string | undefined;
  /** The client's codebase's name, said in the hello (D675 §6): "orpheum-web", "orpheum-cast". */
  readonly name?: string | undefined;
  /** The client's release, its build's git description, said in the hello (D675 §6). */
  readonly release?: string | undefined;
  /**
   * The device's name for people to read, "Chrome on Android", said in the hello: the first a
   * member's devices say is theirs in the roster, by which two people of one name are told apart
   * (D742 §3).
   */
  readonly deviceName?: string | undefined;
  /** A signed-in person's session token, which makes the membership theirs (D243 §2). */
  readonly sessionToken?: string | undefined;
  /**
   * The part of its member the device fulfils (D120, D338 §4), said in the hello: "video", the
   * video viewer, when not given.
   */
  readonly role?: DeviceRole | undefined;
  /**
   * How often it says where it is when nothing changes, in ms: stateEveryMs when not given; a cast's
   * castee says it each castReportEveryMs, its silence ending its cast (D555 §3).
   */
  readonly stateEveryMs?: number | undefined;
  /**
   * How often it pings, in ms: pingEveryMs when not given; a cast receiver pings each
   * castReceiverPingEveryMs, so a dropped connection is noticed within the span its cast ends after
   * (D826 §2).
   */
  readonly pingEveryMs?: number | undefined;
  readonly openSocket: OpenTogetherSocket;
  /** A monotonic clock in ms (performance.now): no clock is shared with the server (D66). */
  readonly monotonicMs: () => number;
  /**
   * The page the device is on, whose showing again has the socket checked at once
   * (shownAnswerWithinMs): a locked phone, a sleeping computer or a tab in the background may come
   * back on a socket that died meanwhile. Absent, nothing is checked but by the pings.
   */
  readonly page?: ShownPage | undefined;
  /**
   * Tells its listener each time the way to the core may work again (RtcTransport.onBack, or the
   * browser online); returns its removal. Told, it does as when its page is shown again: the owner's
   * Chrome otherwise played on out of step for 28 s after its media came back (VQ130).
   */
  readonly pathBack?: ((listener: () => void) => () => void) | undefined;
  /**
   * The page's window, whose pagehide gives the socket up at once and whose pageshow from the
   * back/forward cache connects again: a Play page navigated away sat there with its socket open,
   * leading, until the core's silence limit (the owner, 2026-10-29). Absent, only closing the tab
   * gives it up.
   */
  readonly leftPage?: LeftPage | undefined;
}

/** The snapshot of a connection not yet opened. */
export const startingSnapshot: TogetherSnapshot = {
  status: "connecting",
  memberId: undefined,
  deviceId: undefined,
  isHost: false,
  rights: noRight,
  group: undefined,
  groupReceivedMonoMs: 0,
  groupPlacedByRttMs: undefined,
  roster: [],
  tracks: [],
  endReason: undefined,
  endPlace: undefined,
  minimumRttMs: undefined,
  lastRejectionCode: undefined,
  answersHeard: 0,
  tuning: startingTuning,
};

/**
 * Whether next keeps playing the film current plays, at its rate, from where it was: the same
 * timeline, told again. A seek or a film put on again is a new one, as a group that plays on through
 * them, with no leader to stand for, tells them (D371 §2).
 */
export function isSameTimeline(
  current: GroupView | undefined,
  next: GroupView,
): current is GroupView {
  return (
    current?.state === "playing" &&
    next.state === "playing" &&
    current.fileId === next.fileId &&
    current.rate === next.rate &&
    next.event !== "seeked" &&
    next.event !== "changedItem"
  );
}

/**
 * Where the group a snapshot follows is at the monotonic time nowMs: told at groupReceivedMonoMs by a
 * message on its way half the round trip of the pong that placed it, or, placed by its group
 * message, half the shortest round trip measured (D66, D264); undefined while it follows none.
 */
export function expectedGroupPositionMs(
  snapshot: TogetherSnapshot,
  nowMs: number,
): number | undefined {
  const { group } = snapshot;
  return group === undefined
    ? undefined
    : expectedPositionMs(group, { ...placingOf(snapshot), nowMs });
}

/** A playback in whole numbers, as the server reads them. */
export function wholePlayback(playback: PlaybackReport): PlaybackReport {
  const { playbackId, qualityKbps, linkKbps, sound, picture } = playback;
  return {
    ...(playbackId === undefined ? {} : { playbackId }),
    delivery: playback.delivery,
    ...(qualityKbps === undefined ? {} : { qualityKbps: Math.round(qualityKbps) }),
    ...(linkKbps === undefined ? {} : { linkKbps: Math.round(linkKbps) }),
    ...(sound === undefined ? {} : { sound: wireSound(sound) }),
    ...(picture === undefined ? {} : { picture: wirePicture(picture) }),
  };
}

/** When what placed a snapshot's group arrived, and how long it took to (D66, D264). */
function placingOf(snapshot: TogetherSnapshot): { receivedMonoMs: number; transitMs: number } {
  return {
    receivedMonoMs: snapshot.groupReceivedMonoMs,
    transitMs: (snapshot.groupPlacedByRttMs ?? snapshot.minimumRttMs ?? 0) / 2,
  };
}

/** The snapshot after a group message: a new timeline, or the one it follows told again. */
function afterGroup(current: TogetherSnapshot, group: GroupView, nowMs: number): TogetherSnapshot {
  if (isSameTimeline(current.group, group)) {
    // News of a group that plays on as it was, "continuing without" someone, moves no one: the
    // timeline stays the one first heard, so each message's own delay on the way does not nudge
    // every player. Re-based on each, a host on a tethered link was nudged every few seconds
    // while a viewer kept catching up, and Firefox's sound drifted ahead of its picture
    // (staging, 2026-10-06).
    return {
      ...current,
      group: { ...group, positionMs: current.group.positionMs },
    };
  }
  return {
    ...current,
    group,
    groupReceivedMonoMs: nowMs,
    groupPlacedByRttMs: undefined,
  };
}

/**
 * Whether a pong of rttMs, at nowMs, places the group better than the placing a snapshot has: by
 * what each may be off now, half its round trip, and for the placing also its age times
 * assumedClockSkewPpm, so a placing ages and gives way (D264, D268 §1).
 */
function isBetterPlacing(current: TogetherSnapshot, rttMs: number, nowMs: number): boolean {
  const placedRttMs = current.groupPlacedByRttMs;
  if (placedRttMs === undefined) {
    return true;
  }
  const ageMs = nowMs - current.groupReceivedMonoMs;
  return rttMs / 2 < placedRttMs / 2 + (ageMs * assumedClockSkewPpm) / 1_000_000;
}

/**
 * Whether a pong of rttMs, heard at nowMs, says the server moved its group on the timeline a snapshot
 * follows (D587 §4): where it says the group is lies further from where the snapshot expects it
 * than both placings could be off together, half each one's round trip and the snapshot's age times
 * assumedClockSkewPpm. A group whose leader's reports placed it anew is so (D587 §2); within that,
 * the two placings agree, and the better one stands.
 */
function isMovedPlacing(
  current: TogetherSnapshot,
  group: GroupView,
  { rttMs, nowMs }: { readonly rttMs: number; readonly nowMs: number },
): boolean {
  const placedRttMs = current.groupPlacedByRttMs;
  const expectedMs = expectedGroupPositionMs(current, nowMs);
  if (placedRttMs === undefined || expectedMs === undefined) {
    return false;
  }
  const saysMs = expectedPositionMs(group, { receivedMonoMs: nowMs, nowMs, transitMs: rttMs / 2 });
  const ageMs = nowMs - current.groupReceivedMonoMs;
  const mayBeOffMs =
    (rttMs / 2 + placedRttMs / 2 + (ageMs * assumedClockSkewPpm) / 1_000_000) * group.rate;
  return Math.abs(saysMs - expectedMs) > mayBeOffMs;
}

/**
 * The snapshot after a pong: its round trip measured, and the group placed anew by it when it places
 * it better (D264, D268 §1) or says the server moved it (D587 §4).
 */
function afterPong(
  current: TogetherSnapshot,
  message: Extract<TogetherServerMessage, { readonly type: "pong" }>,
  nowMs: number,
): TogetherSnapshot {
  const rttMs = Math.max(0, nowMs - message.tMono);
  const measured = { ...current, minimumRttMs: Math.min(rttMs, current.minimumRttMs ?? rttMs) };
  // A pong of the timeline followed places it anew when it is off by less than the placing now:
  // its wait is bounded by what was measured, a group message's by nothing (D264, D268 §1); or when
  // the two cannot both be right, the server having moved its group since (D587 §4).
  return message.group !== undefined &&
    isSameTimeline(current.group, message.group) &&
    (isBetterPlacing(current, rttMs, nowMs) ||
      isMovedPlacing(current, message.group, { rttMs, nowMs }))
    ? {
        ...measured,
        group: { ...current.group, positionMs: message.group.positionMs },
        groupReceivedMonoMs: nowMs,
        groupPlacedByRttMs: rttMs,
      }
    : measured;
}

/**
 * What this device's member may do to playback after a roster: a guest's own entry says what the
 * host gives them now, so a control shows or goes the moment the host's switch moves (R24, D752 §7);
 * the host's, or a roster without this member, leaves them as they were.
 */
function rightsIn(current: TogetherSnapshot, roster: readonly RosterMember[]): PlaybackRights {
  if (current.isHost) {
    return current.rights;
  }
  return roster.find((each) => each.id === current.memberId)?.rights ?? current.rights;
}

/**
 * How many castee playbacks' tracks a snapshot keeps: a cast has one castee, and a Watch Together
 * session one for each of its people's casts, each sending its tracks again only for a new playback.
 */
const tracksKeptMost = 8;

/** The tracks kept after a tracks message: its own first, any before of its playback dropped. */
function tracksAfter(
  kept: readonly PlaybackTracks[],
  tracks: PlaybackTracks,
): readonly PlaybackTracks[] {
  return [tracks, ...kept.filter((each) => each.playbackId !== tracks.playbackId)].slice(
    0,
    tracksKeptMost,
  );
}

/** The tracks the core sent of the playback playbackId; undefined for one it sent none of. */
export function casteeTracksIn(
  snapshot: Pick<TogetherSnapshot, "tracks"> | undefined,
  playbackId: number | undefined,
): PlaybackTracks | undefined {
  return playbackId === undefined
    ? undefined
    : snapshot?.tracks.find((each) => each.playbackId === playbackId);
}

/** The snapshot after one message from the server, and whether it was the welcome. */
export function afterMessage(
  current: TogetherSnapshot,
  message: TogetherServerMessage,
  nowMs: number,
): TogetherSnapshot {
  if (isNews(message)) {
    return afterNews(current, message, nowMs);
  }
  switch (message.type) {
    case "welcome":
      return afterWelcome(current, message, nowMs);
    case "group":
      return {
        ...afterGroup(current, message.group, nowMs),
        groupSeq: message.seq,
        answersHeard: current.answersHeard + 1,
      };
    case "roster":
      return {
        ...current,
        roster: message.roster,
        isOpen: message.isOpen,
        rights: rightsIn(current, message.roster),
      };
    case "tracks":
      return { ...current, tracks: tracksAfter(current.tracks, message.tracks) };
    case "error":
      return afterError(current, message.error.code, message.isEnding);
    case "pong":
      return afterPong(current, message, nowMs);
    case "ended":
      return afterEnded(current, message);
  }
}

function afterWelcome(
  current: TogetherSnapshot,
  message: Extract<TogetherServerMessage, { type: "welcome" }>,
  nowMs: number,
): TogetherSnapshot {
  return {
    ...current,
    status: "connected",
    memberId: message.memberId,
    deviceId: message.deviceId,
    isHost: message.isHost,
    rights: message.rights,
    group: message.group,
    groupSeq: message.seq,
    groupReceivedMonoMs: nowMs,
    groupPlacedByRttMs: undefined,
    roster: message.roster,
    isOpen: message.isOpen,
    minimumRttMs: undefined,
    tuning: message.tuning,
    answersHeard: current.answersHeard + 1,
  };
}

function afterEnded(
  current: TogetherSnapshot,
  message: Extract<TogetherServerMessage, { type: "ended" }>,
): TogetherSnapshot {
  const isMoved = message.reason === "movedAway";
  return {
    ...current,
    status: "ended",
    endReason: message.reason,
    endPlace: message.place,
    endMovedTo: isMoved ? message.device : undefined,
    endMovedInto: isMoved ? message.sessionId : undefined,
  };
}

/**
 * A message that leaves the session's state as it was: the host's move to another device, the
 * guest's news (D740 §4); voice signalling and sound and picture choices, which go to their
 * listeners.
 */
type NewsMessage = Extract<
  TogetherServerMessage,
  { type: "hostMoved" | "filmTaken" | "rtc" | "sound" | "picture" }
>;

const newsTypes: ReadonlySet<TogetherServerMessage["type"]> = new Set<NewsMessage["type"]>([
  "hostMoved",
  "filmTaken",
  "rtc",
  "sound",
  "picture",
]);

function isNews(message: TogetherServerMessage): message is NewsMessage {
  return newsTypes.has(message.type);
}

/**
 * The snapshot after news: the host's move and a film taken back kept, a new one each time; anything
 * else, unchanged.
 */
function afterNews(
  current: TogetherSnapshot,
  message: NewsMessage,
  nowMs: number,
): TogetherSnapshot {
  switch (message.type) {
    case "hostMoved":
      return {
        ...current,
        hostMoved: { memberId: message.memberId, device: message.device, heardAtMs: nowMs },
      };
    case "filmTaken":
      return {
        ...current,
        filmTaken: { device: message.device, sessionId: message.sessionId, heardAtMs: nowMs },
      };
    case "rtc":
    case "sound":
    case "picture":
      return current;
  }
}

/**
 * The codes of an ending error whose close says what comes next, as it did before the server told
 * the error first (D675 §8): a refusal before the welcome ends as "gone", a failure of the server's
 * or a hello too late connects again (#closed).
 */
const codesTheCloseDecides: ReadonlySet<string> = new Set([
  "notFound",
  "invalidRequest",
  "internal",
  "authRequired",
  "forbidden",
]);

/**
 * What is known after the server's error, by its code (D675 §8): a refused command is recorded and
 * the connection goes on. An ending error refused for the version ends it, the page speaking another
 * protocol than the core; one for a key in the hello ends it for the key (D672 §1); one whose close
 * decides waits for the close; and one of a code this page does not know ends it as "refused".
 */
function afterError(current: TogetherSnapshot, code: string, isEnding: boolean): TogetherSnapshot {
  const answered = {
    ...current,
    lastRejectionCode: code,
    answersHeard: current.answersHeard + 1,
  };
  if (!isEnding || codesTheCloseDecides.has(code)) {
    return answered;
  }
  if (code === versionMismatchCode) {
    return { ...answered, status: "ended", endReason: "versionMismatch" };
  }
  if (code === unknownKeyCode) {
    return { ...answered, status: "ended", endReason: "unknownKey" };
  }
  return { ...answered, status: "ended", endReason: "refused" };
}

/** The seq of the group as a message tells it, or undefined when it tells none. */
export function seqOf(message: TogetherServerMessage): number | undefined {
  return message.type === "welcome" || message.type === "group" ? message.seq : undefined;
}

/**
 * The hello a device opens with, in its role (cut-a §5.1): one that plays says it can set its
 * player's rate; a voice device has no player.
 */
export function helloText(options: TogetherConnectionOptions): string {
  const role = options.role ?? "video";
  return JSON.stringify({
    protocolVersion: coreProtocolVersion,
    type: "hello",
    channel: "together",
    credential: options.credential,
    ...(options.sessionToken === undefined ? {} : { sessionToken: options.sessionToken }),
    role,
    ...(options.clientScript === undefined ? {} : { clientScript: options.clientScript }),
    ...(options.name === undefined ? {} : { name: options.name }),
    ...(options.release === undefined ? {} : { release: options.release }),
    ...(options.deviceName === undefined ? {} : { deviceName: options.deviceName }),
    ...(role === "panel" ? {} : { canSetRate: true }),
  });
}
