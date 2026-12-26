// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import type { RosterDevice } from "./together.ts";
import { HearingJudge, heardCallsOf, VoiceSendingSaying } from "./together-voice-hearing.ts";

/** A call whose received packets are packets.count, or whose measure fails where isFailing is set. */
function counted(count: number): {
  packets: { count: number; isFailing: boolean };
  call: { measure: () => Promise<{ packetsReceived: number; packetsLost: number }> };
} {
  const packets = { count, isFailing: false };
  const call = {
    measure: async () => {
      if (packets.isFailing) {
        throw new Error("unread");
      }
      return await Promise.resolve({ packetsReceived: packets.count, packetsLost: 0 });
    },
  };
  return { packets, call };
}

describe("whom this device cannot hear (D867 §12)", () => {
  it("names a member whose sending call carried no packet since the look before", async () => {
    const judge = new HearingJudge();
    const karl = counted(100);
    const calls = [{ memberId: 8, isSending: true, call: karl.call }];
    expect(await judge.look(calls)).toEqual(new Set()); // a first look is only its measure
    karl.packets.count = 150;
    expect(await judge.look(calls)).toEqual(new Set());
    expect(await judge.look(calls)).toEqual(new Set([8]));
    karl.packets.count = 151;
    expect(await judge.look(calls)).toEqual(new Set());
  });

  it("names nobody whose device says it does not send, whose call cannot say, or whom another call carries", async () => {
    const judge = new HearingJudge();
    const quiet = counted(10);
    const unread = counted(10);
    const tablet = counted(10);
    const phone = counted(10);
    const calls = [
      { memberId: 8, isSending: false, call: quiet.call },
      { memberId: 6, isSending: true, call: unread.call },
      { memberId: 5, isSending: true, call: tablet.call },
      { memberId: 5, isSending: true, call: phone.call },
    ];
    await judge.look(calls);
    unread.packets.isFailing = true;
    phone.packets.count = 20;
    expect(await judge.look(calls)).toEqual(new Set());
  });

  it("reads which connected calls' devices send from the roster", () => {
    const call = counted(0).call;
    const kept = [
      { deviceId: 30, memberId: 8, isClosed: false, call, partner: () => ({ state: "connected" }) },
      { deviceId: 40, memberId: 6, isClosed: false, call, partner: () => ({ state: "connected" }) },
      {
        deviceId: 50,
        memberId: 5,
        isClosed: false,
        call,
        partner: () => ({ state: "connecting" }),
      },
      { deviceId: 60, memberId: 4, isClosed: true, call, partner: () => ({ state: "connected" }) },
    ];
    const device = (id: number, isSendingVoice: boolean): RosterDevice => ({
      id,
      role: "panel",
      isBuffering: false,
      status: undefined,
      isLeader: false,
      isLinkPoor: false,
      isSendingVoice,
      isCastee: false,
      castState: undefined,
    });
    const roster = [
      { id: 8, name: "Karl", devices: [device(30, true)], joinOrder: 1, isHost: false },
      { id: 6, name: "Bo", devices: [device(40, false)], joinOrder: 2, isHost: false },
    ];
    expect(heardCallsOf(kept, { roster })).toEqual([
      { memberId: 8, isSending: true, call },
      { memberId: 6, isSending: false, call },
    ]);
    expect(heardCallsOf(kept, undefined).map((each) => each.isSending)).toEqual([false, false]);
  });
});

describe("saying whether this device's voice sends (D867 §12)", () => {
  it("says only a change, retries one the socket could not take, and says it anew on a welcome", () => {
    const said: boolean[] = [];
    let isOpen = false;
    const saying = new VoiceSendingSaying((isSending) => {
      if (isOpen) {
        said.push(isSending);
      }
      return isOpen;
    });
    saying.tell(true);
    expect(said).toEqual([]);
    isOpen = true;
    saying.welcomed();
    saying.tell(true);
    expect(said).toEqual([true]);
    saying.tell(false);
    saying.welcomed();
    expect(said).toEqual([true, false]); // a new server takes a silent device as not sending
  });
});
