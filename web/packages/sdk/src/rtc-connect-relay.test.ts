// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import { withoutRelayServers, withUdpRelaysAlone } from "./rtc-candidates.ts";
import { connectRtc, RtcUnconnected, type Signaller } from "./rtc-connect.ts";
import { forgetRelayNeeded, relayAfterMs } from "./rtc-ladder.ts";
import {
  relayCredentialLifeMs,
  relayCredentialMarginMs,
  relayExpiryOf,
} from "./rtc-relay-credentials.ts";
import { RtcTransport } from "./rtc-transport.ts";
import { forgetSteps, stepsSoFar } from "./steps.ts";
import type {
  DataChannelState,
  IceCandidateErrorEvent,
  IceCandidateEvent,
  IceConnectionState,
  IceServer,
  PeerConnectionState,
  RtcConfig,
  RtcStats,
  SessionDescription,
} from "./rtc-types.ts";

/** An offer's SDP holding one server-reflexive candidate, at a documentation address. */
const reflexiveSdp = [
  "v=0",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "a=candidate:3 1 UDP 1685921791 203.0.113.7 40000 typ srflx raddr 0.0.0.0 rport 0",
  "",
].join("\r\n");

/**
 * A browser's peer connection made on the servers it was given, which gathers at once, takes the
 * core's answer, and connects or fails as the test says; once connected, the core holds it.
 */
const racingPeers: RacingPeer[] = [];

/** A data channel that tells its listeners what the test says happened on it. */
class TellingChannel {
  readyState: DataChannelState = "connecting";
  readonly id = null;
  readonly bufferedAmount = 0;
  binaryType = "arraybuffer";
  readonly #listeners = new Map<string, ((event: { readonly data: unknown }) => void)[]>();
  send(): void {
    // What the client sends is not looked at here.
  }
  close(): void {
    // Its peer's isClosed says what the test looks at.
  }
  addEventListener(type: string, listener: (event: { readonly data: unknown }) => void): void {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  tell(type: string, data?: unknown): void {
    (this.#listeners.get(type) ?? []).forEach((listener) => {
      listener({ data });
    });
  }
}

class RacingPeer {
  readonly signalingState = "stable";
  readonly iceGatheringState = "complete";
  connectionState: PeerConnectionState = "new";
  iceConnectionState: IceConnectionState = "new";
  readonly localDescription = { type: "offer" as const, sdp: reflexiveSdp };
  readonly channel = new TellingChannel();
  isClosed = false;
  /** What its getStats tells, by id. */
  stats: readonly Readonly<Record<string, string>>[] = [];
  readonly #onState: ((event: IceCandidateEvent & IceCandidateErrorEvent) => void)[] = [];
  constructor(readonly config: RtcConfig) {
    racingPeers.push(this);
  }
  createDataChannel(): TellingChannel {
    return this.channel;
  }
  addTransceiver(): void {
    // The video m-line is offered; nothing comes of it here.
  }
  addEventListener(
    type: string,
    listener: (event: IceCandidateEvent & IceCandidateErrorEvent) => void,
  ): void {
    if (type === "connectionstatechange") {
      this.#onState.push(listener);
    }
  }
  createOffer(): Promise<SessionDescription> {
    return Promise.resolve(this.localDescription);
  }
  setLocalDescription(): Promise<void> {
    return Promise.resolve();
  }
  setRemoteDescription(): Promise<void> {
    return Promise.resolve();
  }
  getStats(): Promise<RtcStats> {
    return Promise.resolve(
      new Map(this.stats.map((entry) => [entry["id"], entry])) as unknown as RtcStats,
    );
  }
  close(): void {
    this.isClosed = true;
  }
  connects(): void {
    this.#moves("connected");
    this.channel.readyState = "open";
    this.channel.tell("open");
    this.channel.tell("message", JSON.stringify({ isHeld: true }));
  }
  fails(ice: IceConnectionState = "failed"): void {
    this.iceConnectionState = ice;
    this.#moves("failed");
  }
  #moves(connection: PeerConnectionState): void {
    this.connectionState = connection;
    this.#onState.forEach((listener) => {
      listener({ candidate: null, url: "", errorCode: 0 });
    });
  }
}

/** A STUN server and two TURN ones, with credentials; and the same with its TURN servers taken out. */
const stunAndTurn: RtcConfig = {
  iceServers: [
    {
      urls: ["stun:stun.example.com:3478", "turn:relay.example.com:3478"],
      username: "user",
      credential: "secret",
    },
    { urls: "turns:relay.example.com:5349", username: "user", credential: "secret" },
  ],
};
const stunOnly: RtcConfig = {
  iceServers: [{ urls: ["stun:stun.example.com:3478"], username: "user", credential: "secret" }],
};
/** stunAndTurn with its UDP relay alone: the TLS one taken out (D561 §2). */
const stunAndUdpTurn: RtcConfig = {
  iceServers: [
    {
      urls: ["stun:stun.example.com:3478", "turn:relay.example.com:3478"],
      username: "user",
      credential: "secret",
    },
  ],
};
/** A STUN server and a relay named by its TLS URL alone, with no UDP one. */
const stunAndTlsTurn: RtcConfig = {
  iceServers: [
    { urls: "stun:stun.example.com:3478" },
    { urls: "turns:relay.example.com:443?transport=tcp", username: "user", credential: "secret" },
  ],
};

describe("a connection asks the relays only once it has not connected without them (D559 §1)", () => {
  afterEach(() => {
    forgetSteps();
    forgetRelayNeeded();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    racingPeers.length = 0;
  });

  /**
   * Starts connecting on config through signaller, a core that answers at once where not given: its
   * connecting settles as connectRtc does, with the transport or the failure.
   */
  async function startConnecting(
    config: RtcConfig,
    signaller: Signaller = () => Promise.resolve({ type: "answer", sdp: "v=0" }),
  ): Promise<{ connecting: Promise<unknown> }> {
    vi.useFakeTimers();
    const connecting = connectRtc(signaller, config, {
      count: 1,
      newPeer: (config) => new RacingPeer(config),
    }).catch((problem: unknown) => problem);
    await vi.advanceTimersByTimeAsync(0);
    return { connecting };
  }

  /** The steps so far, without their times. */
  function steps(): string[] {
    return stepsSoFar().map((step) => step.replace(/^\d+ ms /, ""));
  }

  it("tries first with every TURN server taken out", async () => {
    expect(withoutRelayServers(stunAndTurn)).toEqual(stunOnly);
    await startConnecting(stunAndTurn);
    expect(racingPeers).toHaveLength(1);
    expect(racingPeers[0]?.config).toEqual(stunOnly);
  });

  it("makes no second connection when the first connects within relayAfterMs", async () => {
    const { connecting } = await startConnecting(stunAndTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs - 1);
    racingPeers[0]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    expect(racingPeers).toHaveLength(1);
    expect(racingPeers[0]?.isClosed).toBe(false);
  });

  it("asks the relays beside it once not connected relayAfterMs after the answer, the first up taken", async () => {
    const { connecting } = await startConnecting(stunAndTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs - 1);
    expect(racingPeers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(racingPeers).toHaveLength(2);
    expect(racingPeers[1]?.config).toEqual(stunAndUdpTurn);
    racingPeers[1]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
    expect(racingPeers.map((peer) => peer.isClosed)).toEqual([true, false]);
    expect(steps()).toContain(
      "WebRTC: not connected 3 s after the answer; trying with the relay over UDP too",
    );
    expect(steps()).toContain(
      "WebRTC: connected through the attempt that asked the relay over UDP",
    );
    expect(steps().filter((step) => step.startsWith("WebRTC: failed"))).toEqual([]);
  });

  it("takes the connection without the relays when it connects first, and closes the other", async () => {
    const { connecting } = await startConnecting(stunAndTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(racingPeers).toHaveLength(2);
    racingPeers[0]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
    expect(racingPeers.map((peer) => peer.isClosed)).toEqual([false, true]);
    expect(steps()).toContain("WebRTC: connected through the attempt without the relay");
  });

  it("asks the relays at once, for the page's life, once a connection needed them", async () => {
    const { connecting: first } = await startConnecting(stunAndTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    racingPeers[1]?.connects();
    await first;
    const { connecting: next } = await startConnecting(stunAndTurn);
    expect(racingPeers).toHaveLength(3);
    expect(racingPeers[2]?.config).toEqual(stunAndUdpTurn);
    racingPeers[2]?.connects();
    expect(await next).toBeInstanceOf(RtcTransport);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    expect(racingPeers).toHaveLength(3);
    expect(steps()).toContain(
      "WebRTC: this page's network needed the relay over UDP; asking it at once",
    );
  });

  it("names the relay its connection through the relays takes by the servers that attempt was made with (D761 §6)", async () => {
    const household: RtcConfig = {
      iceServers: [
        { urls: ["stun:stun.example.com:3478"] },
        { urls: ["turn:relay.home.example:3478"], username: "1900000000:found", credential: "c" },
      ],
    };
    const { connecting } = await startConnecting(household);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    const relayed = racingPeers[1];
    expect(relayed?.config).toEqual(household);
    if (relayed === undefined) {
      return;
    }
    relayed.stats = [
      {
        id: "L",
        type: "local-candidate",
        candidateType: "relay",
        url: "turn:relay.home.example:3478",
      },
      { id: "R", type: "remote-candidate", candidateType: "host", address: "192.168.1.199" },
      { id: "P", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "R" },
      { id: "T", type: "transport", selectedCandidatePairId: "P" },
    ];
    relayed.connects();
    const transport = await connecting;
    expect(transport).toBeInstanceOf(RtcTransport);
    expect(await (transport as RtcTransport).route()).toBe("householdRelay");
  });

  it("never makes a second connection where no TURN server is named", async () => {
    const { connecting } = await startConnecting(stunOnly);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    racingPeers[0]?.fails();
    expect(await connecting).toBeInstanceOf(RtcUnconnected);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    expect(racingPeers).toHaveLength(1);
  });

  it("asks the relays at once when the first fails after the answer, and tells their failure when both fail", async () => {
    const { connecting } = await startConnecting(stunAndTurn);
    racingPeers[0]?.fails();
    await vi.advanceTimersByTimeAsync(0);
    expect(racingPeers).toHaveLength(2);
    expect(racingPeers[1]?.config).toEqual(stunAndUdpTurn);
    expect(steps()).toContain(
      "WebRTC: failed without the relay; trying with the relay over UDP too",
    );
    racingPeers[1]?.fails();
    await vi.advanceTimersByTimeAsync(0);
    expect(racingPeers).toHaveLength(3);
    expect(racingPeers[2]?.config).toEqual(stunAndTurn);
    expect(steps()).toContain(
      "WebRTC: failed with the relay over UDP; trying with the relay's every address too",
    );
    racingPeers[2]?.fails("checking");
    const problem = await connecting;
    expect(problem instanceof Error ? problem.message : "").toBe(
      "the WebRTC connection failed (ICE checking, connection failed, no pair selected)",
    );
  });

  it("does not ask the relays when its offer reached no core", async () => {
    const { connecting } = await startConnecting(stunAndTurn, () =>
      Promise.reject(new Error("the offer reached no server")),
    );
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    const problem = await connecting;
    expect(problem instanceof Error ? problem.message : "").toBe("the offer reached no server");
    expect(racingPeers).toHaveLength(1);
  });
  it("asks a relay's UDP URLs alone first, keeping its STUN ones (D561 §2)", () => {
    const hosted: RtcConfig = {
      iceServers: [
        { urls: "stun:stun.example.com:3478" },
        {
          urls: [
            "turn:relay.example.com:3478?transport=udp",
            "turns:relay.example.com:443?transport=tcp",
            "turn:relay.example.com:3478?transport=tcp",
          ],
          username: "user",
          credential: "secret",
        },
      ],
    };
    expect(withUdpRelaysAlone(hosted)).toEqual({
      iceServers: [
        { urls: ["stun:stun.example.com:3478"] },
        {
          urls: ["turn:relay.example.com:3478?transport=udp"],
          username: "user",
          credential: "secret",
        },
      ],
    });
    expect(withUdpRelaysAlone(stunAndTurn)).toEqual(stunAndUdpTurn);
  });

  it("asks the relay's every address only once the UDP one has not connected relayAfterMs after it started (D561 §2)", async () => {
    const { connecting } = await startConnecting(stunAndTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(racingPeers).toHaveLength(2);
    expect(racingPeers[1]?.config).toEqual(stunAndUdpTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs - 1);
    racingPeers[1]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    expect(racingPeers).toHaveLength(2);
  });

  it("asks the relay's every address relayAfterMs after the UDP attempt started, though the core never answered it (D561 §2)", async () => {
    let offers = 0;
    const { connecting } = await startConnecting(stunAndTurn, (_offer, signal) => {
      offers += 1;
      return offers !== 2
        ? Promise.resolve({ type: "answer", sdp: "v=0" })
        : new Promise((_, reject) => {
            signal?.addEventListener("abort", () => {
              reject(new Error("given up"));
            });
          });
    });
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(racingPeers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(relayAfterMs - 1);
    expect(racingPeers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(racingPeers).toHaveLength(3);
    expect(racingPeers[2]?.config).toEqual(stunAndTurn);
    expect(steps()).toContain(
      "WebRTC: not connected 3 s after trying with the relay over UDP; trying with the relay's every address too",
    );
    racingPeers[2]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
    expect(racingPeers.map((peer) => peer.isClosed)).toEqual([true, true, false]);
    expect(steps()).toContain(
      "WebRTC: connected through the attempt that asked the relay's every address",
    );
  });

  it("starts a page's later connections at the relay's every address once one needed it, with no rung after (D561 §2)", async () => {
    const { connecting: first } = await startConnecting(stunAndTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 2);
    expect(racingPeers).toHaveLength(3);
    racingPeers[2]?.connects();
    await first;
    const { connecting: next } = await startConnecting(stunAndTurn);
    expect(racingPeers).toHaveLength(4);
    expect(racingPeers[3]?.config).toEqual(stunAndTurn);
    expect(steps()).toContain(
      "WebRTC: this page's network needed the relay's every address; asking it at once",
    );
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    expect(racingPeers).toHaveLength(4);
    racingPeers[3]?.connects();
    expect(await next).toBeInstanceOf(RtcTransport);
  });

  it("goes straight to the relay's every address where it names no UDP one (D561 §2)", async () => {
    const { connecting } = await startConnecting(stunAndTlsTurn);
    expect(racingPeers[0]?.config).toEqual({
      iceServers: [{ urls: ["stun:stun.example.com:3478"] }],
    });
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(racingPeers).toHaveLength(2);
    expect(racingPeers[1]?.config).toEqual(stunAndTlsTurn);
    expect(steps()).toContain(
      "WebRTC: not connected 3 s after the answer; trying with the relay's every address too",
    );
    racingPeers[1]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
  });

  it("asks no more than the UDP relay where the relay names no other address, and tells its failure (D561 §2)", async () => {
    const { connecting } = await startConnecting(stunAndUdpTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(racingPeers).toHaveLength(2);
    expect(racingPeers[1]?.config).toEqual(stunAndUdpTurn);
    await vi.advanceTimersByTimeAsync(relayAfterMs * 3);
    expect(racingPeers).toHaveLength(2);
    racingPeers[0]?.fails();
    racingPeers[1]?.fails("checking");
    await vi.advanceTimersByTimeAsync(0);
    expect(racingPeers).toHaveLength(2);
    const problem = await connecting;
    expect(problem instanceof Error ? problem.message : "").toBe(
      "the WebRTC connection failed (ICE checking, connection failed, no pair selected)",
    );
  });
});

describe("an attempt asking a relay fetches its credentials again once they are stale (D564 §3)", () => {
  afterEach(() => {
    forgetSteps();
    forgetRelayNeeded();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    racingPeers.length = 0;
  });

  /** The steps so far, without their times. */
  function steps(): string[] {
    return stepsSoFar().map((step) => step.replace(/^\d+ ms /, ""));
  }

  /** A relay's TURN REST credential, its username stating its expiry in Unix seconds. */
  function relayUntil(expiresAtMs: number, credential: string): RtcConfig {
    return {
      iceServers: [
        {
          urls: ["turn:relay.example.com:3478"],
          username: `${String(expiresAtMs / 1000)}:client:household:8000`,
          credential,
        },
      ],
    };
  }

  /** A fetch of the ICE servers again that the test answers, and how often it was asked. */
  function heldFetch(): {
    again: () => Promise<IceServer[]>;
    answer: (servers: IceServer[]) => void;
    fail: () => void;
    asked: () => number;
  } {
    let asked = 0;
    let settle:
      { resolve: (servers: IceServer[]) => void; reject: (problem: Error) => void } | undefined;
    return {
      again: () => {
        asked += 1;
        return new Promise((resolve, reject) => {
          settle = { resolve, reject };
        });
      },
      answer: (servers) => settle?.resolve(servers),
      fail: () => settle?.reject(new Error("the discovery did not answer")),
      asked: () => asked,
    };
  }

  async function startConnecting(
    config: RtcConfig,
    again: () => Promise<IceServer[]>,
  ): Promise<{ connecting: Promise<unknown> }> {
    const signaller: Signaller = () => Promise.resolve({ type: "answer", sdp: "v=0" });
    const connecting = connectRtc(signaller, config, {
      count: 1,
      newPeer: (config) => new RacingPeer(config),
      iceServersAgain: again,
    }).catch((problem: unknown) => problem);
    await vi.advanceTimersByTimeAsync(0);
    return { connecting };
  }

  it("states a credential's expiry by its username, else fifteen minutes after its fetch", () => {
    expect(relayExpiryOf(relayUntil(1_800_000_000_000, "c").iceServers ?? [], 0)).toBe(
      1_800_000_000_000,
    );
    expect(relayExpiryOf(stunAndTurn.iceServers ?? [], 5_000)).toBe(5_000 + relayCredentialLifeMs);
  });

  it("offers the credentials held, fetching none, while they are good", async () => {
    vi.useFakeTimers({ now: 1_000_000_000_000 });
    const fetched = heldFetch();
    const config = relayUntil(1_000_000_000_000 + relayCredentialLifeMs, "held");
    await startConnecting(config, fetched.again);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(racingPeers.map((peer) => peer.config)).toEqual([{ iceServers: [] }, config]);
    expect(fetched.asked()).toBe(0);
  });

  it("tries without the relay at once, and asks the relay on credentials fetched again", async () => {
    vi.useFakeTimers({ now: 1_000_000_000_000 });
    const fetched = heldFetch();
    const stale = relayUntil(1_000_000_000_000 + relayCredentialMarginMs, "stale");
    const renewed = relayUntil(1_000_000_000_000 + relayCredentialLifeMs, "renewed");
    const { connecting } = await startConnecting(stale, fetched.again);
    // The attempt without the relay waits on no fetch (D561 §2).
    expect(racingPeers.map((peer) => peer.config)).toEqual([{ iceServers: [] }]);
    expect(fetched.asked()).toBe(0);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    expect(fetched.asked()).toBe(1);
    expect(racingPeers).toHaveLength(1);
    fetched.answer(renewed.iceServers ?? []);
    await vi.advanceTimersByTimeAsync(0);
    expect(racingPeers.map((peer) => peer.config)).toEqual([{ iceServers: [] }, renewed]);
    racingPeers[1]?.connects();
    expect(await connecting).toBeInstanceOf(RtcTransport);
    expect(steps()).toContain("WebRTC: the relay's credentials were stale; fetched them again");
    expect(steps().join("\n")).not.toContain("renewed");
  });

  it("offers the credentials held where the fetch fails", async () => {
    vi.useFakeTimers({ now: 1_000_000_000_000 });
    const fetched = heldFetch();
    const stale = relayUntil(1_000_000_000_000, "stale");
    await startConnecting(stale, fetched.again);
    await vi.advanceTimersByTimeAsync(relayAfterMs);
    fetched.fail();
    await vi.advanceTimersByTimeAsync(0);
    expect(racingPeers.map((peer) => peer.config)).toEqual([{ iceServers: [] }, stale]);
    expect(steps()).toContain(
      "WebRTC: could not fetch the relay's credentials again (the discovery did not answer); offering those held",
    );
  });

  it("fetches again a credential that was good at the transport's start and aged past its life", async () => {
    vi.useFakeTimers({ now: 1_000_000_000_000 });
    let asked = 0;
    const renewed = relayUntil(1_000_000_000_000 + 2 * relayCredentialLifeMs, "renewed");
    const again = (): Promise<IceServer[]> => {
      asked += 1;
      return Promise.resolve(renewed.iceServers ?? []);
    };
    const held = relayUntil(1_000_000_000_000 + relayCredentialLifeMs, "held");
    const { connecting } = await startConnecting(held, again);
    racingPeers[0]?.connects();
    const transport = await connecting;
    expect(transport).toBeInstanceOf(RtcTransport);
    expect(asked).toBe(0);
    await vi.advanceTimersByTimeAsync(relayCredentialLifeMs);
    // The connection is lost on a new network: its replacement asks the relay on new credentials.
    racingPeers[0]?.fails();
    await vi.advanceTimersByTimeAsync(relayAfterMs * 4);
    expect(asked).toBe(1);
    const relayAsked = racingPeers
      .slice(1)
      .filter((peer) => (peer.config.iceServers ?? []).length > 0);
    expect(relayAsked.map((peer) => peer.config)).toEqual([renewed]);
    (transport as RtcTransport).close();
  });
});

/** A racing peer whose browser can restart its ICE, and whose connection the network can drop. */
class RestartablePeer extends RacingPeer {
  restarted = 0;
  restartIce(): void {
    this.restarted += 1;
  }
  disconnects(): void {
    this.connectionState = "disconnected";
    this.iceConnectionState = "disconnected";
  }
}

describe("a connection disconnected restarts its ICE through the signaller that connected it", () => {
  afterEach(() => {
    forgetSteps();
    forgetRelayNeeded();
    vi.useRealTimers();
    racingPeers.length = 0;
  });

  it("offers again through the same signaller once disconnected, its ICE restarted", async () => {
    vi.useFakeTimers();
    const offers: string[] = [];
    const signaller: Signaller = (offer) => {
      offers.push(offer.sdp);
      return Promise.resolve({ type: "answer", sdp: "v=0" });
    };
    const connecting = connectRtc(signaller, stunOnly, {
      count: 1,
      newPeer: (config) => new RestartablePeer(config),
    });
    await vi.advanceTimersByTimeAsync(0);
    const peer = racingPeers[0] as RestartablePeer;
    peer.connects();
    const transport = await connecting;
    expect(offers).toHaveLength(1);
    peer.disconnects();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(peer.restarted).toBe(1);
    expect(offers).toHaveLength(2);
    expect(peer.isClosed).toBe(false);
    transport.close();
  });
});
