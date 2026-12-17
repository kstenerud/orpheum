// SPDX-License-Identifier: MPL-2.0

/**
 * The one store of what the tab knows of a Watch Together session (D740 §1; plans/playback-2026-12-17.md
 * §4, slice 1): who is in it, in the order they joined, who talks, who did what last, what each may
 * do, where the host is and where the film stands. The connections the tab holds feed it
 * (use-together.ts, use-voice.ts), the session hosted on another device is noted in it
 * (together-mine.ts), and a membership kept or forgotten tells it (together-storage.ts); every
 * reader reads it, by useSyncExternalStore, rather than a copy of its own.
 */

import {
  everyRight,
  type GroupEvent,
  type GroupState,
  type PlaybackRights,
  type TogetherSnapshot,
} from "@orpheum/sdk";
import { useSyncExternalStore } from "react";

import { resetOnEachTestMount } from "./screen-code-load.ts";

/**
 * The session the person hosts on another device, as this tab hosts none, or, isGuest, the one they
 * joined signed in whose part is on another device, as this browser keeps none for it: its id, and the
 * name of the device it is on, where the server knows one (D442 §1; D555, the owner's point 3).
 */
export interface HostedElsewhere {
  readonly sessionId: number;
  readonly deviceName: string | undefined;
  readonly isGuest?: boolean;
}

/** One person in a session, as the tab knows them. */
export interface SessionPerson {
  readonly memberId: number;
  readonly name: string;
  readonly isHost: boolean;
  /** Whether it is this tab's person. */
  readonly isYou: boolean;
  /**
   * Their place in the order the session's people joined, from 0: as this tab first heard of them,
   * the roster read in member order, until the server says the order itself (D740 §2).
   */
  readonly joinOrder: number;
  /** Whether they talk now; undefined where the tab cannot know it (another's voice). */
  readonly isTalking: boolean | undefined;
  /** What they may do to playback; undefined where the tab is not told (another guest's). */
  readonly rights: PlaybackRights | undefined;
}

/** What someone last did to the group, and who did it, where the server says who. */
export interface SessionAction {
  readonly event: GroupEvent;
  readonly byMemberId: number | undefined;
}

/** Where the session's film stands, as the server last said it. */
export interface SessionPosition {
  readonly state: GroupState;
  readonly positionMs: number;
  readonly rate: number;
  /** What plays; 0 while nothing does. */
  readonly fileId: number;
  readonly itemId: number | undefined;
  /** When it was said, on the device's monotonic clock. */
  readonly receivedAtMs: number;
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

/**
 * The name person is shown by among everyone. Their name as it is for now; where two share a name,
 * D740 §7 tells them apart by "(you)" on this tab's person's and the device on the other's, which
 * comes here (the plan's slice 2), so every place showing a person gains it at once.
 */
export function shownName(
  person: SessionPerson,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- whose names D740 §7 tells apart: slice 2
  _everyone: readonly SessionPerson[],
): string {
  return person.name;
}

/** What a connection of a membership gives the store. */
export interface SessionFeed {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => TogetherSnapshot;
}

/** A session's entry: what feeds it, what it was built from and what it says. */
interface SessionEntry {
  readonly feeds: Set<SessionFeed>;
  /** Each member's join order, as first heard of. */
  readonly joinOrders: Map<number, number>;
  from: TogetherSnapshot | undefined;
  isTalking: boolean | undefined;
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
  return (
    one?.sessionId === other?.sessionId &&
    one?.deviceName === other?.deviceName &&
    one?.isGuest === other?.isGuest
  );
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
      joinOrders: new Map(),
      from: undefined,
      isTalking: undefined,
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
    } else if (entry.isTalking === undefined) {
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
  if (isTalking === undefined && kept.feeds.size === 0) {
    dropEntry(credential, kept);
    return;
  }
  rebuild(credential, kept.from, true);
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
    from.groupReceivedAtMs === snapshot.groupReceivedAtMs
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
  entry.state = sessionStateOf(snapshot, entry.joinOrders, entry.isTalking);
  tellTogetherChanged();
}

/** The session as snapshot says it, each member's join order kept in joinOrders. */
function sessionStateOf(
  snapshot: TogetherSnapshot,
  joinOrders: Map<number, number>,
  isTalking: boolean | undefined,
): SessionState {
  const roster = [...snapshot.roster].sort((one, other) => one.id - other.id);
  for (const member of roster) {
    if (!joinOrders.has(member.id)) {
      joinOrders.set(member.id, joinOrders.size);
    }
  }
  const people = roster
    .map((member): SessionPerson => {
      const isYou = member.id === snapshot.memberId;
      return {
        memberId: member.id,
        name: member.name,
        isHost: member.isHost,
        isYou,
        joinOrder: joinOrders.get(member.id) ?? 0,
        isTalking: isYou ? (isTalking ?? false) : undefined,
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
      group?.event === undefined ? undefined : { event: group.event, byMemberId: group.byMemberId },
    position:
      group === undefined
        ? undefined
        : {
            state: group.state,
            positionMs: group.positionMs,
            rate: group.rate,
            fileId: group.fileId,
            itemId: group.itemId,
            receivedAtMs: snapshot.groupReceivedAtMs,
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

/**
 * Test-only: forgets the sessions the store holds, as a page loaded anew. A session elsewhere is
 * the test's to note before it mounts, as the server's answer would.
 */
function forgetSessions(): void {
  sessions.clear();
}

resetOnEachTestMount(forgetSessions);
