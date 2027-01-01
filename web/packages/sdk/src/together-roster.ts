// SPDX-License-Identifier: MPL-2.0

/**
 * Who a session's roster names: the devices that play beside this one, the one that leads, and
 * whether this one leads or follows (D371 §1), read from its connection's snapshot.
 */

import type { GroupState, RosterDevice } from "./together.ts";
import type { TogetherSnapshot } from "./together-connection-snapshot.ts";

/** The devices in a snapshot's roster that play, other than this one: none a panel. */
export function otherPlayersOf(snapshot: TogetherSnapshot): RosterDevice[] {
  return snapshot.roster.flatMap((member) =>
    member.devices.filter((device) => device.id !== snapshot.deviceId && device.role !== "panel"),
  );
}

/**
 * The device that leads a snapshot's session, the screen that is the film (D371 §1), by its roster;
 * undefined while none does.
 */
export function leaderOf(snapshot: Pick<TogetherSnapshot, "roster">): RosterDevice | undefined {
  return snapshot.roster
    .flatMap((member) => member.devices)
    .find((device) => device.isLeader === true);
}

/**
 * Whether this device leads its session, by a roster that says so (D371 §1): the leader plays as a
 * device plays a film alone, and is never held, sought to the group's place, run up or nudged.
 */
export function isLeaderOf(snapshot: TogetherSnapshot): boolean {
  const leader = leaderOf(snapshot);
  return leader !== undefined && leader.id === snapshot.deviceId;
}

/**
 * Whether the core holds this device, its session's leader, catching up to its group after a stall
 * the group played on through, by a roster that says so (D374, D908, D909 §1): the core alone judges
 * when that is over, and its page follows the group until it says so.
 */
export function isCatchingUpOf(snapshot: TogetherSnapshot): boolean {
  const leader = leaderOf(snapshot);
  return leader !== undefined && leader.id === snapshot.deviceId && leader.isCatchingUp === true;
}

/**
 * Whether this device follows its session: a player by its roster, which names another device its
 * leader, or none. Before its roster says it plays a device is neither leader nor follower: a cast's
 * receiver whose start gate took it for a follower before its welcome played at once, with nothing
 * loaded, and led its session so (the owner's cast to a Fire TV, staging, 2026-10-28); and a page
 * whose one connection is welcomed as a panel before it plays (session-connection.ts) took itself
 * for a follower as its film's play was asked, which played at once on 2 s loaded where a leader
 * waits for its runway, and the guest, still loading, started a second behind (the acceptance
 * test's sync, 2026-12-20).
 */
export function isFollowerOf(snapshot: TogetherSnapshot): boolean {
  const own = snapshot.roster
    .flatMap((member) => member.devices)
    .find((device) => device.id === snapshot.deviceId);
  return own !== undefined && own.role !== "panel" && !isLeaderOf(snapshot);
}

/**
 * A player's wait, on each new connection, to hear of its group's leader (D377 §3): one that was
 * playing keeps where it was until its roster names a leader, then takes the leader's position as any
 * follower does, or, named the leader itself, leads from where it is; chosen to lead a group no one
 * leads, it presents its own position, which the server takes (§4). Moved to the group's position
 * first, a device back from a dropped connection told the server the held place and lost its own.
 */
export class LeaderAwaited {
  #deviceId: number | undefined;
  #isAwaiting = false;

  /** Whether the player, which was playing when wasPlaying, keeps where it is now. */
  holds(snapshot: TogetherSnapshot, wasPlaying: boolean): boolean {
    if (snapshot.deviceId !== this.#deviceId) {
      this.#deviceId = snapshot.deviceId; // a new connection: the server knows nothing of it yet
      this.#isAwaiting = wasPlaying;
    }
    if (leaderOf(snapshot) !== undefined) {
      this.#isAwaiting = false;
    }
    return this.#isAwaiting;
  }
}

/**
 * Whether a group in state is to play: playing, or waiting for its leader to play, as after a play,
 * a film put on or a seek of a playing group, which stands until its leader has loaded the new place
 * (D371 §1). A remote that drew Waiting as paused flipped its Pause to Play through every seek of a
 * cast, and back as it landed (the owner, casting from a Mac to a Fire TV, 2026-11-29).
 */
export function isGroupToPlay(state: GroupState | undefined): boolean {
  return state === "playing" || state === "waiting";
}

/**
 * Whether this device follows a group that plays, or waits for its players to: its player, held
 * paused while it loads, is asked to play, and its slow load is a stall (D247 §2); one a paused
 * group holds is not.
 */
export function isAskedByItsGroup(snapshot: TogetherSnapshot): boolean {
  return isFollowerOf(snapshot) && isGroupToPlay(snapshot.group?.state);
}

/**
 * Whether this device is the host's, following while a guest's device leads: the host's screen come
 * back, which takes the lead back once it plays in step, as the server judges by its states (D372
 * §3).
 */
export function isHostAwaitingLead(snapshot: TogetherSnapshot): boolean {
  const leader = leaderOf(snapshot);
  if (!snapshot.isHost || leader === undefined || leader.id === snapshot.deviceId) {
    return false;
  }
  return !snapshot.roster.some(
    (member) => member.isHost && member.devices.some((device) => device.id === leader.id),
  );
}
