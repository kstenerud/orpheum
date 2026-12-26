// SPDX-License-Identifier: MPL-2.0

/**
 * The one store of what the tab knows of a Watch Together session (D740 §1; plans/playback-2026-12-17.md
 * §4, slice 1): who is in it, in the order they joined, who talks, who did what last, what each may
 * do, where the host is and where the film stands. The connections the tab holds feed it
 * (use-together.ts, use-voice.ts), the session hosted on another device is noted in it
 * (together-mine.ts), and a membership kept or forgotten tells it (together-storage.ts); every
 * reader reads it, by useSyncExternalStore, rather than a copy of its own.
 */

import type { LiveSnapshot } from "@orpheum/sdk/live-connection";
import type { CastSending, CastToReceive } from "@orpheum/sdk/live-messages";
import {
  everyRight,
  type GroupEvent,
  type GroupState,
  type PlaybackRights,
  type RosterMember,
} from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { TFunction } from "i18next";
import { useEffect, useSyncExternalStore } from "react";

import { resetOnEachTestMount } from "./screen-code-load.ts";
import { monotonicMs } from "./monotonic-clock.ts";
import { isOwnLinkPoor, personStatusOf, type PersonStatus } from "./person-status.ts";
import {
  castTakenWithinMs,
  outputAfter,
  outputHere,
  type HandOverEnd,
  type OutputChange,
  type PlayedBack,
  type SessionOutput,
} from "./session-output.ts";

/**
 * The session the person hosts on another device, as this tab hosts none, or, isGuest, the one they
 * joined signed in whose part is on another device, as this browser keeps none for it: its id, and the
 * name of the device it is on, where the server knows one (D442 §1; D555, the owner's point 3).
 */
export interface HostedElsewhere {
  readonly sessionId: number;
  readonly deviceName: string | undefined;
  readonly isGuest?: boolean;
  /** The receivers of the casts that end were it moved here, as GET /me/together says (D867 §7). */
  readonly castsEnding?: readonly string[];
  /** Whether it moved away from this device, which then takes it back asking nothing (D867 §5, §13). */
  readonly isTakenFrom?: boolean;
}

/** One person in a session, as the tab knows them. */
export interface SessionPerson {
  readonly memberId: number;
  readonly name: string;
  readonly isHost: boolean;
  /** Whether it is this tab's person. */
  readonly isYou: boolean;
  /**
   * Their place in the order the session's people joined, from 0, the host's: the server's, kept for
   * the session whoever leaves, so every device gives them the same colour (D740 §2).
   */
  readonly joinOrder: number;
  /**
   * The name of the device they joined on, as it named itself, "Chrome on Android"; undefined until
   * the roster names one (D742 §3).
   */
  readonly device: string | undefined;
  /**
   * Whether they talk now: this tab's person while their voice is on, another as their voice is heard
   * here (D742 §1); undefined where the tab cannot know it, another's while this tab hears no voice.
   */
  readonly isTalking: boolean | undefined;
  /**
   * Whether their connection is poor: a device of their own, never a castee, judges its link so
   * (D740 §10, D867 §12), its voice breaking up or its film stalling.
   */
  readonly isLinkPoor: boolean;
  /** Their status, as their row says it in words (D867 §1); undefined where none is known. */
  readonly status?: PersonStatus | undefined;
  /** What they may do to playback; undefined where the tab is not told (another guest's). */
  readonly rights: PlaybackRights | undefined;
}

/**
 * What someone last did to the group, and who did it, where the server says who: the group's change
 * numbered seq, as the server counts them, and where the film stood as it was done, kept while later
 * word of where the group stands (a pong's) moves its position on.
 */
interface SessionAction {
  readonly event: GroupEvent;
  readonly byMemberId: number | undefined;
  /** The group's change it is, by the server's count: a new action is a new number. */
  readonly seq: number;
  /** Where the film stood as it was done; for a seek, where it went. */
  readonly positionMs: number;
  /** Where a seek went from; 0 for any other event. */
  readonly seekedFromMs: number;
  /** Whether everyone's screen left while it played, the group held to play on (D375). */
  readonly isHeldPlaying: boolean;
}

/** Where the session's film stands, as the server last said it. */
interface SessionPosition {
  readonly state: GroupState;
  readonly positionMs: number;
  readonly rate: number;
  /** What plays; 0 while nothing does. */
  readonly fileId: number;
  readonly itemId: number | undefined;
  /** What it is called, its poster (else its still) and its length, as the group names it (D762). */
  readonly filmName: string | undefined;
  readonly posterSha256: string | undefined;
  readonly stillSha256: string | undefined;
  readonly durationMs: number | undefined;
  /** When it was said, on the device's monotonic clock. */
  readonly receivedMonoMs: number;
}

/** A session as one membership of this tab's connections knows it. */
export interface SessionState {
  readonly status: TogetherSnapshot["status"];
  /** Whether this tab's membership hosts the session, as its welcome said. */
  readonly isHost: boolean;
  /** Everyone in it, in join order; this tab's person among them once welcomed. */
  readonly people: readonly SessionPerson[];
  /** This tab's person, once welcomed. */
  readonly you: SessionPerson | undefined;
  /** The host, while the roster names one. */
  readonly host: SessionPerson | undefined;
  readonly lastAction: SessionAction | undefined;
  /** Where the film stands; undefined until the server says it. */
  readonly position: SessionPosition | undefined;
}

/** What may be done in a session: a playback right's, or the host's alone. */
export type SessionDeed =
  "playPause" | "seek" | "next" | "changeFilm" | "inviteSomeone" | "endForEveryone";

/**
 * Whether person may do deed, from their rights and their role: the host may do everything; a
 * guest, what their rights give (D471 §2, D740 §3); anyone whose rights the tab is not told, nothing.
 */
export function mayDo(person: SessionPerson | undefined, deed: SessionDeed): boolean {
  if (person?.isHost === true) {
    return true;
  }
  const right = rightFor[deed];
  return right !== undefined && person?.rights?.[right] === true;
}

/** The playback right each deed needs of a guest; undefined for the host's own. */
const rightFor: Readonly<Record<SessionDeed, keyof PlaybackRights | undefined>> = {
  playPause: "canPlayPause",
  seek: "canSeek",
  next: "canNext",
  changeFilm: undefined,
  inviteSomeone: undefined,
  endForEveryone: undefined,
};

/** What shownName reads of a person: who they are, their name, and the device they joined on. */
export type NamedPerson = Pick<SessionPerson, "memberId" | "name" | "isYou" | "device">;

/**
 * The name person is shown by among everyone in the session: their name, and, where another of them
 * has the same name, "(you)" after this tab's person's and the device they joined on after another's,
 * where the roster names it (D740 §7, D742 §3). Every place that shows a person's name in a session
 * shows this one.
 */
export function shownName(
  t: TFunction,
  person: NamedPerson,
  everyone: readonly NamedPerson[],
): string {
  const isShared = everyone.some(
    (other) => other.memberId !== person.memberId && isSameName(other.name, person.name),
  );
  if (!isShared) {
    return person.name;
  }
  if (person.isYou) {
    return t("together.person.you", { name: person.name });
  }
  return person.device === undefined
    ? person.name
    : t("together.person.onDevice", { name: person.name, device: person.device });
}

/**
 * Who watches with this tab's person: everyone in the session but them, in the order they joined, each
 * by shownName; none until another has joined.
 */
export function othersShown(t: TFunction, everyone: readonly NamedPerson[]): string[] {
  return everyone.filter((person) => !person.isYou).map((person) => shownName(t, person, everyone));
}

/**
 * shownName for each of everyone, by member id: what a place shows each person by, their own name for
 * one everyone does not hold.
 */
function namesShown(
  t: TFunction,
  everyone: readonly NamedPerson[],
): (who: Pick<NamedPerson, "memberId" | "name">) => string {
  const shown = new Map(
    everyone.map((person) => [person.memberId, shownName(t, person, everyone)]),
  );
  return (who) => shown.get(who.memberId) ?? who.name;
}

/** namesShown for the people of the session of credential, re-rendering as they change. */
export function useNamesShown(
  t: TFunction,
  credential: string | undefined,
): (who: Pick<NamedPerson, "memberId" | "name">) => string {
  return namesShown(t, useSessionState(credential)?.people ?? []);
}

/**
 * namesShown for the members of roster, this tab's member youId among them, for a place that holds
 * the roster itself.
 */
export function rosterNamesShown(
  t: TFunction,
  roster: readonly RosterMember[],
  youId: number | undefined,
): (member: Pick<RosterMember, "id" | "name">) => string {
  const shown = namesShown(
    t,
    roster.map((member): NamedPerson => ({
      memberId: member.id,
      name: member.name,
      isYou: member.id === youId,
      device: member.device,
    })),
  );
  return (member) => shown({ memberId: member.id, name: member.name });
}

/** Whether two names read alike: the same letters, whatever their case or the spaces around them. */
function isSameName(one: string, other: string): boolean {
  return one.trim().toLocaleLowerCase() === other.trim().toLocaleLowerCase();
}

/** What a connection of a membership gives the store. */
export interface SessionFeed {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => TogetherSnapshot;
}

/** A session's entry: what feeds it, what it was built from and what it says. */
interface SessionEntry {
  readonly feeds: Set<SessionFeed>;
  from: TogetherSnapshot | undefined;
  isTalking: boolean | undefined;
  /** The others heard talking here, by member id; undefined while this tab hears no voice. */
  othersTalking: ReadonlySet<number> | undefined;
  state: SessionState | undefined;
}

let elsewhere: HostedElsewhere | undefined;
/** Each session by the credential of the membership its connections act by. */
const sessions = new Map<string, SessionEntry>();
const listeners = new Set<() => void>();

/** Calls listener whenever anything the store holds changes; returns the unsubscribe. */
export function subscribeToTogether(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tells every listener the store changed: as it does, and as a membership is kept or forgotten. */
export function tellTogetherChanged(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Notes the session the person hosts on another device, or that there is none. */
export function noteHostedElsewhere(next: HostedElsewhere | undefined): void {
  if (isSameElsewhere(next, elsewhere)) {
    return;
  }
  elsewhere = next;
  tellTogetherChanged();
}

/** Whether two notes of a session elsewhere say the same. */
function isSameElsewhere(
  one: HostedElsewhere | undefined,
  other: HostedElsewhere | undefined,
): boolean {
  return saidOf(one) === saidOf(other);
}

/** What a note of a session elsewhere says, as one string to compare. */
function saidOf(note: HostedElsewhere | undefined): string {
  if (note === undefined) {
    return "";
  }
  const { sessionId, deviceName, isGuest = false, castsEnding = [], isTakenFrom = false } = note;
  return JSON.stringify([sessionId, deviceName ?? null, isGuest, castsEnding, isTakenFrom]);
}

/** The session the person hosts on another device, as last learned. */
export function readHostedElsewhere(): HostedElsewhere | undefined {
  return elsewhere;
}

/** The session the person hosts on another device, re-rendering as it is learned or goes. */
export function useHostedElsewhere(): HostedElsewhere | undefined {
  return useSyncExternalStore(subscribeToTogether, readHostedElsewhere, readHostedElsewhere);
}

/** The session the membership of credential is in, as its connections say it; undefined unheard. */
export function readSessionState(credential: string | undefined): SessionState | undefined {
  return credential === undefined ? undefined : sessions.get(credential)?.state;
}

/** The session the membership of credential is in, re-rendering as it changes. */
export function useSessionState(credential: string | undefined): SessionState | undefined {
  const read = (): SessionState | undefined => readSessionState(credential);
  return useSyncExternalStore(subscribeToTogether, read, read);
}

/** The entry for credential, made as it is first fed. */
function entryOf(credential: string): SessionEntry {
  let entry = sessions.get(credential);
  if (entry === undefined) {
    entry = {
      feeds: new Set(),
      from: undefined,
      isTalking: undefined,
      othersTalking: undefined,
      state: undefined,
    };
    sessions.set(credential, entry);
  }
  return entry;
}

/**
 * Feeds the store, for the membership of credential, from feed's snapshots until the returned
 * detach: the entry goes with its last feed and its voice, so a session left leaves nothing behind.
 */
export function feedSession(credential: string, feed: SessionFeed): () => void {
  const entry = entryOf(credential);
  entry.feeds.add(feed);
  const heard = (): void => {
    if (sessions.get(credential) === entry) {
      rebuild(credential, feed.snapshot());
    }
  };
  const unsubscribe = feed.subscribe(heard);
  heard();
  return () => {
    unsubscribe();
    entry.feeds.delete(feed);
    const [other] = entry.feeds;
    if (other !== undefined) {
      rebuild(credential, other.snapshot());
    } else if (isVoiceless(entry)) {
      dropEntry(credential, entry);
    }
  };
}

/**
 * Notes whether this tab's person talks in the session of credential (the voice's status, on), or
 * undefined as their voice goes.
 */
export function noteTalking(credential: string, isTalking: boolean | undefined): void {
  const entry = sessions.get(credential);
  if (entry === undefined && isTalking === undefined) {
    return;
  }
  const kept = entry ?? entryOf(credential);
  if (kept.isTalking === isTalking) {
    return;
  }
  kept.isTalking = isTalking;
  keepOrDrop(credential, kept);
}

/**
 * Notes which others this tab hears talking in the session of credential, by member id, or undefined
 * as it stops hearing them (D742 §1).
 */
export function noteOthersTalking(
  credential: string,
  memberIds: readonly number[] | undefined,
): void {
  const entry = sessions.get(credential);
  if (entry === undefined && memberIds === undefined) {
    return;
  }
  const kept = entry ?? entryOf(credential);
  const next = memberIds === undefined ? undefined : new Set(memberIds);
  if (isSameTalking(kept.othersTalking, next)) {
    return;
  }
  kept.othersTalking = next;
  keepOrDrop(credential, kept);
}

/** Whether two notes of the others talking name the same people. */
function isSameTalking(
  one: ReadonlySet<number> | undefined,
  other: ReadonlySet<number> | undefined,
): boolean {
  if (one === undefined || other === undefined) {
    return one === other;
  }
  return one.size === other.size && [...one].every((memberId) => other.has(memberId));
}

/** Whether the entry holds nothing of a voice: neither this tab's person's talk nor others'. */
function isVoiceless(entry: SessionEntry): boolean {
  return entry.isTalking === undefined && entry.othersTalking === undefined;
}

/** Builds the entry's state again for a change of who talks, or drops it with no feed and no voice. */
function keepOrDrop(credential: string, entry: SessionEntry): void {
  if (isVoiceless(entry) && entry.feeds.size === 0) {
    dropEntry(credential, entry);
    return;
  }
  rebuild(credential, entry.from, true);
}

function dropEntry(credential: string, entry: SessionEntry): void {
  if (sessions.get(credential) !== entry) {
    return;
  }
  sessions.delete(credential);
  if (entry.state !== undefined) {
    tellTogetherChanged();
  }
}

/** Whether snapshot says nothing the store reads that from did not. */
function isSameReading(from: TogetherSnapshot | undefined, snapshot: TogetherSnapshot): boolean {
  return (
    from?.status === snapshot.status &&
    from.memberId === snapshot.memberId &&
    from.isHost === snapshot.isHost &&
    from.rights === snapshot.rights &&
    from.roster === snapshot.roster &&
    from.group === snapshot.group &&
    from.groupReceivedMonoMs === snapshot.groupReceivedMonoMs
  );
}

/** Builds the state of credential's session again from snapshot, telling the listeners where it changed. */
function rebuild(
  credential: string,
  snapshot: TogetherSnapshot | undefined,
  isTalkingChanged = false,
): void {
  const entry = sessions.get(credential);
  if (
    entry === undefined ||
    snapshot === undefined ||
    (!isTalkingChanged && isSameReading(entry.from, snapshot))
  ) {
    return;
  }
  entry.from = snapshot;
  const was = entry.state?.lastAction;
  const next = sessionStateOf(snapshot, entry.isTalking, entry.othersTalking);
  // The same change heard again, by a pong, is the action it was, where it was done.
  entry.state =
    was !== undefined && was.seq === next.lastAction?.seq ? { ...next, lastAction: was } : next;
  tellTogetherChanged();
}

/** The session as snapshot says it. */
function sessionStateOf(
  snapshot: TogetherSnapshot,
  isTalking: boolean | undefined,
  othersTalking: ReadonlySet<number> | undefined,
): SessionState {
  const people = snapshot.roster
    .map((member): SessionPerson => {
      const isYou = member.id === snapshot.memberId;
      return {
        memberId: member.id,
        name: member.name,
        isHost: member.isHost,
        isYou,
        joinOrder: member.joinOrder,
        device: member.device,
        isTalking: isYou ? (isTalking ?? false) : othersTalking?.has(member.id),
        isLinkPoor: isOwnLinkPoor(member),
        status: personStatusOf(member, snapshot.group?.state === "paused"),
        rights: rightsOf(member.isHost, isYou, snapshot.rights),
      };
    })
    .sort((one, other) => one.joinOrder - other.joinOrder);
  const group = snapshot.group;
  return {
    status: snapshot.status,
    isHost: snapshot.isHost,
    people,
    you: people.find((person) => person.isYou),
    host: people.find((person) => person.isHost),
    lastAction:
      group?.event === undefined
        ? undefined
        : {
            event: group.event,
            byMemberId: group.byMemberId,
            seq: snapshot.groupSeq ?? 0,
            positionMs: group.positionMs,
            seekedFromMs: group.seekedFromMs,
            isHeldPlaying: group.isHeldPlaying,
          },
    position:
      group === undefined
        ? undefined
        : {
            state: group.state,
            positionMs: group.positionMs,
            rate: group.rate,
            fileId: group.fileId,
            itemId: group.itemId,
            filmName: group.filmName,
            posterSha256: group.posterSha256,
            stillSha256: group.stillSha256,
            durationMs: group.durationMs,
            receivedMonoMs: snapshot.groupReceivedMonoMs,
          },
  };
}

/** A member's rights: every one for the host, the welcome's for this tab's own, unknown otherwise. */
function rightsOf(
  isHost: boolean,
  isYou: boolean,
  own: PlaybackRights,
): PlaybackRights | undefined {
  if (isHost) {
    return everyRight;
  }
  return isYou ? own : undefined;
}

/** What the store reads of the live connection: its snapshot, and its word of a change. */
interface LiveSource {
  readonly snapshot: () => Pick<LiveSnapshot, "sending" | "isSendingKnown" | "deviceIds">;
  readonly subscribe: (listener: () => void) => () => void;
}

let live: { readonly source: LiveSource; readonly unsubscribe: () => void } | undefined;
let output: SessionOutput = outputHere;
/** The sent word output last followed; null before it followed any. */
let followedSent: CastSending | undefined | null = null;
/** How many pages show each cast on another screen, by its id. */
const remotes = new Map<number, number>();
let handOverClock:
  { readonly castId: number; readonly timer: ReturnType<typeof setTimeout> } | undefined;
let received: CastToReceive | undefined;
const noDevices: readonly number[] = [];

/**
 * Feeds the store the live connection's word, source's: the cast this device sends and the person's
 * devices connected. Called as the page's connection is made, so the render that makes it reads it,
 * telling no one (isTold false); and as it is held, telling every reader where it changed.
 */
export function attachLive(source: LiveSource, isTold: boolean): void {
  if (live?.source === source) {
    return;
  }
  live?.unsubscribe();
  live = {
    source,
    unsubscribe: source.subscribe(() => {
      readSessionOutput(); // each word followed as it comes, read or not, so none is missed
      tellTogetherChanged();
    }),
  };
  readSessionOutput();
  if (isTold) {
    tellTogetherChanged();
  }
}

/** Stops feeding the store from source, as the page's connection closes. */
export function detachLive(source: LiveSource): void {
  if (live?.source !== source) {
    return;
  }
  live.unsubscribe();
  live = undefined;
  tellTogetherChanged();
}

/** The cast this device sends, as the server last said; undefined for none. */
function readCastSent(): CastSending | undefined {
  return live?.source.snapshot().sending;
}

/**
 * Whether the server has said what this device sends: true with no live connection, which sends
 * nothing.
 */
function readIsSentKnown(): boolean {
  return live?.source.snapshot().isSendingKnown ?? true;
}

/** The person's devices connected now, as the live connection last said; none before it said. */
function readConnectedDeviceIds(): readonly number[] {
  return live?.source.snapshot().deviceIds ?? noDevices;
}

/**
 * The output as the server's word on the cast sent leaves it, followed once per word: as the word
 * comes (attachLive), and as it is read, for a word said before the store was told of it.
 */
export function readSessionOutput(): SessionOutput {
  const sent = readCastSent();
  if (sent !== followedSent) {
    followedSent = sent;
    output = outputAfter(output, { kind: "sent", sent, isHeld: isShownElsewhere(output) });
  }
  return output;
}

/** Whether a page shows the cast output plays on another screen. */
function isShownElsewhere(now: SessionOutput): boolean {
  return now.where.kind === "another" && (remotes.get(now.where.cast.castId) ?? 0) > 0;
}

/** Moves the output by change, then by the server's word again, telling every reader where it moved. */
function moveOutput(change: OutputChange): void {
  const was = readSessionOutput();
  const moved = outputAfter(was, change);
  output = outputAfter(moved, {
    kind: "sent",
    sent: readCastSent(),
    isHeld: isShownElsewhere(moved),
  });
  if (handOverClock !== undefined && !isStillHandingOver(handOverClock.castId)) {
    clearTimeout(handOverClock.timer);
    handOverClock = undefined;
  }
  if (output !== was) {
    tellTogetherChanged();
  }
}

/** Whether the output hands the cast castId over now. */
function isStillHandingOver(castId: number): boolean {
  return output.where.kind === "handingOver" && output.where.castId === castId;
}

/**
 * Hands the film over to the screen named, asked to take the cast castId: it plays on here until the
 * screen takes it, and for no longer than castTakenWithinMs, when it gives up (giveUp), the film still
 * here (D752 §12). The film was sent to it from sentFromPositionMs (undefined: to resume at its place), for its card.
 */
export function startHandOver(
  castId: number,
  to: { readonly name: string; readonly sentFromPositionMs: number | undefined },
  giveUp: () => void,
): void {
  const { name, sentFromPositionMs } = to;
  if (isStillHandingOver(castId) && handOverClock?.castId === castId) {
    return; // started already: its clock runs on
  }
  moveOutput({
    kind: "handOverStarted",
    castId,
    name,
    startedMonoMs: monotonicMs(),
    sentFromPositionMs,
  });
  if (!isStillHandingOver(castId)) {
    return; // taken already
  }
  if (handOverClock !== undefined) {
    clearTimeout(handOverClock.timer);
  }
  handOverClock = {
    castId,
    timer: setTimeout(() => {
      handOverClock = undefined;
      if (isStillHandingOver(castId)) {
        moveOutput({ kind: "handOverEnded", castId, reason: "unanswered" });
        giveUp();
      }
    }, castTakenWithinMs),
  };
}

/** Ends the hand-over of castId, not taken, for reason; the film plays on here. */
export function endHandOver(castId: number, reason: HandOverEnd): void {
  moveOutput({ kind: "handOverEnded", castId, reason });
}

/** Cancels the hand-over of castId: the film plays on here, and no card says so. */
export function cancelHandOver(castId: number): void {
  moveOutput({ kind: "handOverCancelled", castId });
}

/** Plays the film of the cast castId here again, from back (transition 5): it leaves the cast. */
export function playHereFrom(castId: number, back: PlayedBack): void {
  moveOutput({ kind: "playedHere", castId, back });
}

/**
 * Notes a page showing the cast castId on another screen until the returned release: while any does,
 * the cast's end leaves the output on it until the page says where the film goes; the last let go of
 * once it is over, nothing plays it elsewhere.
 */
export function holdRemote(castId: number): () => void {
  remotes.set(castId, (remotes.get(castId) ?? 0) + 1);
  let isHeld = true;
  return () => {
    if (!isHeld) {
      return;
    }
    isHeld = false;
    const left = (remotes.get(castId) ?? 1) - 1;
    if (left > 0) {
      remotes.set(castId, left);
      return;
    }
    remotes.delete(castId);
    moveOutput({ kind: "remoteGone", castId });
  };
}

/** Holds the cast castId as shown on another screen (holdRemote) while the calling page shows it. */
export function useHoldsRemote(castId: number): void {
  useEffect(() => holdRemote(castId), [castId]);
}

/** Notes the cast this device receives now, or undefined as it receives none. */
export function noteReceived(cast: CastToReceive | undefined): void {
  if (received === cast) {
    return;
  }
  received = cast;
  tellTogetherChanged();
}

/** The cast this device receives now; undefined for none. */
export function readCastReceived(): CastToReceive | undefined {
  return received;
}

/** The output, re-rendering as it moves. */
export function useSessionOutput(): SessionOutput {
  return useSyncExternalStore(subscribeToTogether, readSessionOutput, readSessionOutput);
}

/** The cast this device sends as the server last said, re-rendering as it says another. */
export function useCastSent(): CastSending | undefined {
  return useSyncExternalStore(subscribeToTogether, readCastSent, readCastSent);
}

/** Whether the server has said what this device sends (readIsSentKnown), re-rendering as it does. */
export function useIsSentKnown(): boolean {
  return useSyncExternalStore(subscribeToTogether, readIsSentKnown, readIsSentKnown);
}

/** The person's devices connected now, re-rendering as they change. */
export function useConnectedDeviceIds(): readonly number[] {
  return useSyncExternalStore(subscribeToTogether, readConnectedDeviceIds, readConnectedDeviceIds);
}

/** The cast this device receives now, re-rendering as it changes. */
export function useCastReceived(): CastToReceive | undefined {
  return useSyncExternalStore(subscribeToTogether, readCastReceived, readCastReceived);
}

/**
 * Test-only: forgets everything the store holds, as a page loaded anew. A session elsewhere is
 * the test's to note before it mounts, as the server's answer would.
 */
function forgetSessions(): void {
  sessions.clear();
  live?.unsubscribe();
  live = undefined;
  output = outputHere;
  followedSent = null;
  remotes.clear();
  if (handOverClock !== undefined) {
    clearTimeout(handOverClock.timer);
    handOverClock = undefined;
  }
  received = undefined;
}

resetOnEachTestMount(forgetSessions);
