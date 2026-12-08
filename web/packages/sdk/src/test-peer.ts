// SPDX-License-Identifier: MPL-2.0

// Fakes of a browser's peer connection for the tests of rtc-connect.ts: a test's NewPeer makes them.
import type {
  IceCandidateErrorEvent,
  IceCandidateEvent,
  RtcDataChannel,
  RtcStats,
} from "./rtc-types.ts";

/**
 * Any event a fake peer connection tells, so one listener of its stands for each of a peer
 * connection's (RtcPeer); a state's change carries nothing, so noPeerEvent.
 */
export type PeerEvent = IceCandidateEvent & IceCandidateErrorEvent;
export const noPeerEvent: PeerEvent = { candidate: null, url: "", errorCode: 0 };

/** A data channel that never opens. */
class UnopenedChannel {
  readonly readyState = "connecting";
  readonly id = null;
  readonly bufferedAmount = 0;
  binaryType = "arraybuffer";
  send(): void {
    // Nothing is sent before a channel opens.
  }
  close(): void {
    // A channel that never opened has nothing to close.
  }
  addEventListener(): void {
    // It never opens, so nothing is ever told.
  }
}

/**
 * What a peer connection that never connects has besides its offer: states that stay new, no
 * stats, and channels that never open.
 */
export class UnconnectedPeer {
  readonly connectionState = "new";
  readonly iceConnectionState = "new";
  readonly signalingState = "stable";
  createDataChannel(): RtcDataChannel {
    return new UnopenedChannel();
  }
  getStats(): Promise<RtcStats> {
    return Promise.reject(new Error("an unconnected peer has no stats"));
  }
}
