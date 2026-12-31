// SPDX-License-Identifier: MPL-2.0

/**
 * A connection's ICE restarted on the core's own connection: its offer made again with new ICE
 * credentials and the candidates this device has now, sent through the signaller it was made by, and
 * the core's answer taken only when it is the connection's own (rtcapi's restartICE). Its DTLS and
 * SCTP, its channels and the requests on them, carry on. A Mac renewing its temporary IPv6 address on
 * a Wi-Fi rejoin left both of its page's connections on the old address, each replaced after
 * disconnectedGraceMs and every request on them asked again (the owner's Mac, 2026-12-31;
 * idiosyncrasies.md).
 */

import { fingerprintOf } from "./sdp-fingerprint.ts";
import type { IceGatheringState, SessionDescription } from "./rtc-types.ts";

/**
 * How long a restart's offer waits for the browser to begin gathering again before taking what it
 * holds: the gathering state moves in a task after the offer is set, and gathered resolves at once
 * while it still says complete, the first gathering's.
 */
export const regatherBeginsWithinMs = 1000;

/** What a restart needs of a peer connection: the browser's, or a test's. */
export interface RestartingPeer {
  readonly iceGatheringState: IceGatheringState;
  readonly localDescription: { readonly sdp: string } | null;
  restartIce(): void;
  createOffer(): Promise<SessionDescription>;
  setLocalDescription(description: SessionDescription): Promise<void>;
  setRemoteDescription(description: SessionDescription): Promise<void>;
  addEventListener(type: "icegatheringstatechange", listener: () => void): void;
}

/**
 * What a connection's restart is made with: its peer, the core's first answer, the asking of the
 * core's answer to an offer, given up once signal aborts, the wait for the peer's candidates, and
 * how long the whole may take.
 */
export interface Restarting {
  readonly peer: RestartingPeer;
  readonly answerSdp: string;
  readonly ask: (offerSdp: string, signal: AbortSignal) => Promise<string>;
  readonly gathered: () => Promise<void>;
  readonly withinMs: number;
}

/**
 * Restarts how's peer's ICE on the core's connection each time it is called: resolves once the
 * core's answer is set, and rejects, with why, when the core answered as for a new connection (it
 * no longer holds this one), when a step failed, or after how's withinMs, its ask given up then.
 */
export function restarterOf(how: Restarting): () => Promise<void> {
  return async () => {
    const ending = new AbortController();
    const timer = setTimeout(() => {
      ending.abort(new Error(`it took over ${String(how.withinMs)} ms`));
    }, how.withinMs);
    const once = restartOnce(how, ending.signal);
    // Settled after the bound, its failure is told by the bound's.
    once.catch(() => undefined);
    try {
      await Promise.race([once, abortedBy(ending.signal)]);
    } finally {
      clearTimeout(timer);
    }
  };
}

/** One restart of how's peer's ICE, its ask given up once signal aborts. */
async function restartOnce(how: Restarting, signal: AbortSignal): Promise<void> {
  const { peer, answerSdp, ask, gathered } = how;
  const begun = gatheringBegun(peer);
  peer.restartIce();
  await peer.setLocalDescription(await peer.createOffer());
  await begun;
  await gathered();
  const offer = peer.localDescription?.sdp;
  if (offer === undefined) {
    throw new Error("the connection made no offer");
  }
  const answer = await ask(offer, signal);
  signal.throwIfAborted();
  if (fingerprintOf(answer) !== fingerprintOf(answerSdp)) {
    throw new Error("the core answered as for a new connection: it no longer holds this one");
  }
  await peer.setRemoteDescription({ type: "answer", sdp: answer });
}

/** Resolves once peer's gathering state next moves, or after regatherBeginsWithinMs. */
function gatheringBegun(peer: RestartingPeer): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, regatherBeginsWithinMs);
    peer.addEventListener("icegatheringstatechange", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Rejects with signal's reason once it aborts. */
function abortedBy(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener(
      "abort",
      () => {
        reject(signal.reason instanceof Error ? signal.reason : new Error("given up"));
      },
      { once: true },
    );
  });
}
