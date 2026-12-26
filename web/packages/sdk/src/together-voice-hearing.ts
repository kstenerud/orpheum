// SPDX-License-Identifier: MPL-2.0

/**
 * Whom this device cannot hear (D867 §12): another person whose device says its voice sends, and
 * whose connected call has carried no packet to this device since the look before. Silence and mute
 * never raise it: a voice that says it sends sends packets while it is quiet (Opus's own silence), and
 * a muted or closed microphone says it does not send.
 */

import type { CallPackets } from "./together-link.ts";
import type { RosterMember } from "./together.ts";

/** A connection that tells its session whether its voice sends (D867 §12). */
export interface TellsVoiceSending {
  /** Says, from now on, whether this device's voice sends: its microphone on and not muted. */
  readonly setSendingVoice: (isSending: boolean) => void;
}

/**
 * What a connection says of its voice's sending (TellsVoiceSending), said by send only as it changes,
 * and again to a server that has just welcomed it, which knows nothing of it. send says whether it
 * was sent.
 */
export class VoiceSendingSaying {
  #isSending = false;
  /** Whether it was said to send, last: a new device to the server sends nothing until it says otherwise. */
  #wasSending = false;
  readonly #send: (isSending: boolean) => boolean;

  constructor(send: (isSending: boolean) => boolean) {
    this.#send = send;
  }

  /** Takes whether the voice sends now (TellsVoiceSending.setSendingVoice). */
  readonly tell = (isSending: boolean): void => {
    this.#isSending = isSending;
    this.#say();
  };

  /** Says it anew to a server that has just welcomed the connection. */
  welcomed(): void {
    this.#wasSending = false;
    this.#say();
  }

  #say(): void {
    if (this.#isSending !== this.#wasSending && this.#send(this.#isSending)) {
      this.#wasSending = this.#isSending;
    }
  }
}

/** A connected call a look reads: whose it is, and whether their device says its voice sends. */
export interface HeardCall {
  readonly memberId: number;
  readonly isSending: boolean;
  readonly call: { readonly measure: () => Promise<CallPackets> };
}

/** A call this device keeps with another (together-voice-call.ts's CallEntry), as a look sees it. */
interface KeptCall<Call> {
  readonly deviceId: number;
  readonly memberId: number;
  readonly isClosed: boolean;
  readonly call: Call | undefined;
  readonly partner: () => { readonly state: string };
}

/** Those of kept that are connected now, each with its partner device. */
export function connectedCallsOf<Call>(
  kept: Iterable<KeptCall<Call>>,
): { readonly deviceId: number; readonly memberId: number; readonly call: Call }[] {
  return [...kept].flatMap((each) =>
    each.isClosed || each.call === undefined || each.partner().state !== "connected"
      ? []
      : [{ deviceId: each.deviceId, memberId: each.memberId, call: each.call }],
  );
}

/**
 * Those of kept connected now, each with whether its partner device says, in session's roster, that
 * its voice sends.
 */
export function heardCallsOf<Call extends HeardCall["call"]>(
  kept: Iterable<KeptCall<Call>>,
  session: { readonly roster: readonly RosterMember[] } | undefined,
): HeardCall[] {
  const sending = new Set(
    (session?.roster ?? []).flatMap((member) =>
      member.devices.filter((device) => device.isSendingVoice === true).map((device) => device.id),
    ),
  );
  return connectedCallsOf(kept).map(({ deviceId, memberId, call }) => ({
    memberId,
    isSending: sending.has(deviceId),
    call,
  }));
}

/**
 * Judges, at each look, whom this device cannot hear: a member one of whose sending calls carried no
 * packet since the look before, and none of whose did. A call's first look is only its measure, and
 * one that cannot say, or whose partner sends nothing, is no evidence either way.
 */
export class HearingJudge {
  /** How many packets each call had received at its last look. */
  readonly #looked = new WeakMap<HeardCall["call"], number>();

  /** Looks at the calls once, and says the member ids of those not heard. */
  async look(calls: readonly HeardCall[]): Promise<ReadonlySet<number>> {
    const carried = await Promise.all(calls.map(async (heard) => await this.#carried(heard)));
    const heardFrom = new Set(calls.filter((_, at) => carried[at] === true).map((c) => c.memberId));
    return new Set(
      calls
        .filter((heard, at) => carried[at] === false && !heardFrom.has(heard.memberId))
        .map((heard) => heard.memberId),
    );
  }

  /** Whether the call carried a packet since its last look; undefined where that is no evidence. */
  async #carried(heard: HeardCall): Promise<boolean | undefined> {
    let received: number;
    try {
      received = (await heard.call.measure()).packetsReceived;
    } catch {
      return undefined;
    }
    const before = this.#looked.get(heard.call);
    this.#looked.set(heard.call, received);
    return !heard.isSending || before === undefined ? undefined : received !== before;
  }
}
