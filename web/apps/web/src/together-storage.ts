// SPDX-License-Identifier: MPL-2.0

import type { StringStorage } from "./browser-storage.ts";
import { emptyDeviceFilm } from "./device-film.ts";

/**
 * A Watch Together membership as it is kept: its session, the credential it acts by, and, for a
 * guest's, the link it was joined by, so the same link opened again in this browser comes back as
 * the same member (D267 §1), and the locator a discovery finds the server by for it, so a guest's
 * page on a discovery's origin reaches the server again, after a reload or a lost connection, without
 * the spent link (the owner's guest, 2026-10-15).
 */
export interface Membership {
  readonly sessionId: number;
  readonly credential: string;
  readonly link?: string | undefined;
  readonly locator?: string | undefined;
}

/**
 * Whose membership: the host's, for the session they started (D246 §5), kept in the tab, which has
 * it back from the server on any device they sign in on (D267 §2); or a viewer's, from their link
 * (D246 §3), kept in the browser, so closing the page does not lose it (D267 §1).
 */
export type MembershipRole = "host" | "viewer";

const membershipKeys: Readonly<Record<MembershipRole, string>> = {
  host: "orpheum.together.host",
  viewer: "orpheum.together.viewer",
};

/** Whether a kept value is text with something in it. */
function isFilledText(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

/** What was kept, when it is a membership this tab wrote. */
function asMembership(kept: unknown): Membership | undefined {
  if (typeof kept !== "object" || kept === null) {
    return undefined;
  }
  const sessionId: unknown = Reflect.get(kept, "sessionId");
  const credential: unknown = Reflect.get(kept, "credential");
  const link: unknown = Reflect.get(kept, "link");
  const locator: unknown = Reflect.get(kept, "locator");
  if (typeof sessionId !== "number" || typeof credential !== "string" || credential === "") {
    return undefined;
  }
  return {
    sessionId,
    credential,
    ...(typeof link === "string" ? { link } : {}),
    ...(isFilledText(locator) ? { locator } : {}),
  };
}

/** The membership this tab keeps for role, or undefined when it keeps none. */
export function readMembership(
  storage: StringStorage,
  role: MembershipRole,
): Membership | undefined {
  const kept = storage.getItem(membershipKeys[role]);
  try {
    return kept === null ? undefined : asMembership(JSON.parse(kept));
  } catch {
    return undefined; // not what this tab wrote
  }
}

/** Who is told when this tab keeps or forgets a membership: storage itself tells no one in the tab. */
const membershipListeners = new Set<() => void>();

/** Calls listener whenever this tab keeps or forgets a membership; returns the unsubscribe. */
export function subscribeToMemberships(listener: () => void): () => void {
  membershipListeners.add(listener);
  return () => {
    membershipListeners.delete(listener);
  };
}

function tellMembershipChanged(): void {
  for (const listener of membershipListeners) {
    listener();
  }
}

/**
 * Keeps a membership for role in this tab, across a reload. A guest's arriving here, however it
 * comes (a join, their part moved to this device, or had back from the server), removes the bar's
 * film, the guest's own, for good: the group's takes its place as it plays (D787 §6).
 */
export function keepMembership(
  storage: StringStorage,
  role: MembershipRole,
  membership: Membership,
): void {
  if (role === "viewer" && readMembership(storage, role)?.sessionId !== membership.sessionId) {
    emptyDeviceFilm(undefined, storage);
  }
  storage.setItem(
    membershipKeys[role],
    JSON.stringify({
      sessionId: membership.sessionId,
      credential: membership.credential,
      link: membership.link,
      locator: membership.locator,
    }),
  );
  tellMembershipChanged();
}

/** The membership kept for role, as its stored text: what changes when it does, for a snapshot. */
export function membershipText(storage: StringStorage, role: MembershipRole): string | null {
  return storage.getItem(membershipKeys[role]);
}

/** Forgets role's membership: the session ended, or the person left it. */
export function forgetMembership(storage: StringStorage, role: MembershipRole): void {
  storage.removeItem(membershipKeys[role]);
  tellMembershipChanged();
}

const heldHereKey = "orpheum.together.heldHere";

/**
 * Keeps, in this browser, the membership a signed-in person's place in a session (a host's or a
 * signed-in guest's) was held by on this device as it moves away: moving it back here asks the server
 * to bind that same credential again, one key per device, rather than make another (D871 §2).
 */
export function keepHeldHere(storage: StringStorage, membership: Membership): void {
  storage.setItem(
    heldHereKey,
    JSON.stringify({
      sessionId: membership.sessionId,
      credential: membership.credential,
      locator: membership.locator,
    }),
  );
}

/** The membership this browser held sessionId's place by before it moved away, where it keeps one. */
export function heldHere(storage: StringStorage, sessionId: number): Membership | undefined {
  const kept = storage.getItem(heldHereKey);
  try {
    const held = kept === null ? undefined : asMembership(JSON.parse(kept));
    return held?.sessionId === sessionId ? held : undefined;
  } catch {
    return undefined; // not what this browser wrote
  }
}

/** Forgets the membership held here before a move away: the place is back, or gone. */
export function forgetHeldHere(storage: StringStorage): void {
  storage.removeItem(heldHereKey);
}

/**
 * The header a member's request carries: their membership credential, in place of a session
 * token, never in the address (D154).
 */
export function membershipHeaders(credential: string): { readonly authorization: string } {
  return { authorization: `Bearer ${credential}` };
}

/**
 * The tab's key for a guest by link alone whose session ended here: their membership is forgotten as
 * it ends, and their page, loaded again (an update reloads it at once where no film shows), said
 * "This address has no invitation in it" in place of the session being over (staging, 2026-10-29).
 */
const endedHereKey = "orpheum.together.endedHere";

/**
 * The tab's keys for the membership a guest by link alone held as their place moved away, which Take
 * back presents, and the link they joined by, kept with the membership taken back (D870).
 */
const movedAwayCredentialKey = "orpheum.together.movedAwayCredential";
const movedAwayLinkKey = "orpheum.together.movedAwayLink";
const movedAwayLocatorKey = "orpheum.together.movedAwayLocator";

/**
 * A place that moved away from this device: the membership it held here, which Take back presents
 * (POST /together/take-back, D870), and the link it was joined by, where it was. Its locator, where it
 * had one, is kept too: taking the place back binds the same membership to it again, and the server
 * makes no new locator for it (D871 §3).
 */
export interface MovedAway {
  readonly credential: string;
  readonly link: string | undefined;
  readonly locator?: string | undefined;
}

/** Why a session ended here, and the place that moved away, where it did (noteEndedHere). */
export interface EndedHere {
  readonly reason: string;
  readonly moved: MovedAway | undefined;
}

/**
 * Notes, in the tab's storage, that the session this page's guest was in ended, why, and their place
 * that moved away if it did, for their page mounted afresh as the Play page gives way to it (VQ580,
 * VQ581); the membership itself is forgotten as it ends. Where they go on from it is the page's dead
 * end's (D807 §2).
 */
export function noteEndedHere(storage: StringStorage, { reason, moved }: EndedHere): void {
  storage.setItem(endedHereKey, reason);
  storage.removeItem(movedAwayCredentialKey);
  storage.removeItem(movedAwayLinkKey);
  storage.removeItem(movedAwayLocatorKey);
  if (moved === undefined) {
    return;
  }
  storage.setItem(movedAwayCredentialKey, moved.credential);
  if (moved.link !== undefined) {
    storage.setItem(movedAwayLinkKey, moved.link);
  }
  if (moved.locator !== undefined) {
    storage.setItem(movedAwayLocatorKey, moved.locator);
  }
}

/** Whether the session this page's guest was in ended, as noted. */
export function isEndedHere(storage: StringStorage): boolean {
  return storage.getItem(endedHereKey) !== null;
}

/** Why the session this page's guest was in ended, and their place that moved away, as noted. */
export function endedHere(storage: StringStorage): EndedHere | undefined {
  const reason = storage.getItem(endedHereKey);
  if (reason === null) {
    return undefined;
  }
  const credential = storage.getItem(movedAwayCredentialKey);
  return { reason, moved: credential === null ? undefined : movedAwayKept(storage, credential) };
}

/** The place that moved away holding credential, as noted with it. */
function movedAwayKept(storage: StringStorage, credential: string): MovedAway {
  const link = storage.getItem(movedAwayLinkKey) ?? undefined;
  const locator = storage.getItem(movedAwayLocatorKey);
  return locator === null ? { credential, link } : { credential, link, locator };
}

/** Forgets that a session ended here: the guest joins again, or joins another. */
export function forgetEndedHere(storage: StringStorage): void {
  storage.removeItem(endedHereKey);
  storage.removeItem(movedAwayCredentialKey);
  storage.removeItem(movedAwayLinkKey);
  storage.removeItem(movedAwayLocatorKey);
}

/**
 * The tab's key for the credential and session it was last handed for each cast it sends or
 * receives, by cast: sent back as the page asks for its casts, so the server hands the same
 * credential while the cast stays in that session (the owner, 2026-12-03), as a cast's receiver
 * keeps its own. Kept in the tab, as the host's membership is, and forgotten as the cast ends or the
 * person signs out.
 */
const castsKey = "orpheum.together.casts";

/** A cast's membership: the session its credential was made for, and the credential. */
export type CastMembership = Pick<Membership, "sessionId" | "credential">;

/** The cast memberships this tab keeps, by cast id: none where it keeps none, or not what it wrote. */
export function readCastMemberships(storage: StringStorage): ReadonlyMap<number, CastMembership> {
  const kept = new Map<number, CastMembership>();
  let stored: unknown;
  try {
    stored = JSON.parse(storage.getItem(castsKey) ?? "{}");
  } catch {
    return kept; // not what this tab wrote
  }
  if (typeof stored !== "object" || stored === null) {
    return kept;
  }
  for (const [castId, each] of Object.entries(stored)) {
    const membership = asMembership(each);
    if (membership !== undefined && /^[1-9][0-9]*$/.test(castId)) {
      kept.set(Number(castId), {
        sessionId: membership.sessionId,
        credential: membership.credential,
      });
    }
  }
  return kept;
}

/** Writes kept as the tab's cast memberships, removing the key once none is left. */
function writeCastMemberships(
  storage: StringStorage,
  kept: ReadonlyMap<number, CastMembership>,
): void {
  if (kept.size === 0) {
    storage.removeItem(castsKey);
    return;
  }
  const stored: Record<string, CastMembership> = {};
  for (const [castId, each] of kept) {
    stored[String(castId)] = { sessionId: each.sessionId, credential: each.credential };
  }
  storage.setItem(castsKey, JSON.stringify(stored));
}

/** Keeps, in this tab, the credential and session the cast castId was last handed in. */
export function keepCastMembership(
  storage: StringStorage,
  castId: number,
  membership: CastMembership,
): void {
  const kept = new Map(readCastMemberships(storage));
  kept.set(castId, membership);
  writeCastMemberships(storage, kept);
}

/** Forgets the cast memberships of castIds, their casts ended; every one this tab keeps for none. */
export function forgetCastMemberships(storage: StringStorage, castIds?: Iterable<number>): void {
  if (castIds === undefined) {
    storage.removeItem(castsKey);
    return;
  }
  const kept = new Map(readCastMemberships(storage));
  for (const castId of castIds) {
    kept.delete(castId);
  }
  writeCastMemberships(storage, kept);
}
