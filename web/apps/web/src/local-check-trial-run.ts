// SPDX-License-Identifier: MPL-2.0

/**
 * The browser check's bare trial (same-network.md §3.7, D875 §18): this page and the trial page of
 * each other device of the person's try to open a WebRTC data channel by local addresses alone, the
 * offers and answers passed through the core (POST and GET /me/local-check-trial), and each side
 * sends what it saw as a result, which the core logs for the trial's record. It lists this device's
 * own candidates, with the microphone allowed or not. It is removed, or becomes the check, once the
 * trial has chosen.
 */

import type { Api } from "@orpheum/sdk/client";
import { setPageAudio } from "@orpheum/sdk/page-audio";
import { useEffect, useState } from "react";

import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import { candidatesOf, keptLocal, type Candidate } from "./local-check-candidates.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { useServices } from "./services.ts";

/** How a check with another device stands. */
type TrialPeerState = "trying" | "opened" | "noAnswer";

/** A check with another device: which, what it is, how it stands, and how long it took to open. */
interface TrialPeer {
  readonly deviceId: number;
  readonly label: string;
  readonly state: TrialPeerState;
  readonly openedInMs?: number;
}

/** What the trial page shows. */
export interface TrialState {
  readonly label: string;
  readonly own: readonly Candidate[];
  readonly hasMicrophone: boolean;
  readonly peers: readonly TrialPeer[];
}

/** How long a check is tried, and how often the page reads the core (same-network.md §3.2). */
const triedForMs = 30_000;
const readEveryMs = 700;
const gatheredWithinMs = 5_000;

type TrialKind = "call" | "here" | "offer" | "answer" | "result";

interface TrialMessage {
  readonly toDeviceId: number;
  readonly fromDeviceId: number;
  readonly kind: TrialKind;
  readonly pair: string;
  readonly data: string;
}

/** What this browser is, as a person tells devices apart: its browser and its system. */
function browserLabel(agent: string): string {
  const browser = /Firefox|Edg|SamsungBrowser|Silk|Chrome|Safari/u.exec(agent)?.[0] ?? "a browser";
  const system =
    /iPhone|iPad|Android|Mac OS X|Windows|CrOS|Tizen|Web0S|Linux/u.exec(agent)?.[0] ?? "";
  return system === "" ? browser : `${browser} · ${system}`;
}

/** A fresh id for one check. */
function newPair(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** Once connection has gathered its candidates, or after gatheredWithinMs, whichever is first. */
async function gathered(connection: RTCPeerConnection): Promise<void> {
  await new Promise<void>((resolve) => {
    if (connection.iceGatheringState === "complete") {
      resolve();
      return;
    }
    connection.addEventListener("icegatheringstatechange", () => {
      if (connection.iceGatheringState === "complete") {
        resolve();
      }
    });
    window.setTimeout(resolve, gatheredWithinMs);
  });
}

/** A new connection with no ICE servers: no STUN, no TURN (same-network.md §3.2 step 2). */
function newConnection(): RTCPeerConnection {
  return new RTCPeerConnection({ iceServers: [] });
}

/** One check with another device, as this page holds it. */
interface Check {
  readonly connection: RTCPeerConnection;
  readonly deviceId: number;
  readonly label: string;
  readonly startedAt: number;
  isOver: boolean;
}

/** The trial on this page: its checks, what it shows, and the core it passes messages through. */
class Trial {
  private state: TrialState;
  private readonly checks = new Map<string, Check>();
  private calling = "";
  private lastSeq = 0;
  private microphone: MediaStream | undefined;
  private readonly timers: number[] = [];
  private readonly labels = new Map<number, string>();
  private runs = 0;

  constructor(
    private readonly api: Api,
    private readonly onChange: (state: TrialState) => void,
  ) {
    this.state = {
      label: browserLabel(navigator.userAgent),
      own: [],
      hasMicrophone: false,
      peers: [],
    };
  }

  /** Starts: reads past what waits already, lists this device's candidates and reads the core on. */
  async start(): Promise<void> {
    this.runs += 1;
    const run = this.runs;
    const waiting = await this.read();
    if (run !== this.runs) {
      return;
    }
    this.lastSeq = waiting.reduce((last, each) => Math.max(last, each.seq), 0);
    this.timers.push(window.setInterval(() => void this.readOn(), readEveryMs));
    await this.listOwn();
  }

  /** Ends every check and the microphone, and stops reading. */
  stop(): void {
    this.runs += 1;
    this.timers.splice(0).forEach((timer) => {
      window.clearInterval(timer);
      window.clearTimeout(timer);
    });
    this.checks.forEach((check) => {
      check.connection.close();
    });
    this.microphone?.getTracks().forEach((track) => {
      track.stop();
    });
    setPageAudio("playback");
  }

  /** Asks for the microphone, kept open while the page is, and lists the candidates again. */
  async allowMicrophone(): Promise<void> {
    // Safari refuses capture while the page's audio session is "playback" (idiosyncrasies.md).
    setPageAudio("auto");
    this.microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.change({ hasMicrophone: true });
    await this.listOwn();
  }

  /** Calls every other device on its trial page, each that answers checked with this one. */
  async callOthers(): Promise<void> {
    this.calling = newPair();
    await this.send({ toDeviceId: 0, kind: "call", pair: this.calling, data: this.state.label });
  }

  private change(changed: Partial<TrialState>): void {
    this.state = { ...this.state, ...changed };
    this.onChange(this.state);
  }

  private async listOwn(): Promise<void> {
    const connection = newConnection();
    connection.createDataChannel("check");
    await connection.setLocalDescription(await connection.createOffer());
    await gathered(connection);
    this.change({ own: candidatesOf(connection.localDescription?.sdp ?? "") });
    connection.close();
  }

  private async read(): Promise<readonly (TrialMessage & { readonly seq: number })[]> {
    const query = { after: this.lastSeq };
    return dataOrThrow(await this.api.GET("/me/local-check-trial", { params: { query } })).messages;
  }

  private async readOn(): Promise<void> {
    for (const message of await this.read()) {
      this.lastSeq = Math.max(this.lastSeq, message.seq);
      await this.take(message);
    }
  }

  private async send(message: Omit<TrialMessage, "fromDeviceId">): Promise<void> {
    throwIfRefused(
      await this.api.POST("/me/local-check-trial", {
        body: message,
        ...idempotent(newIdempotencyKey()),
      }),
    );
  }

  private async take(message: TrialMessage): Promise<void> {
    if (message.kind === "call" || message.kind === "here") {
      this.labels.set(message.fromDeviceId, message.data);
    }
    if (message.kind === "call") {
      const here = { toDeviceId: message.fromDeviceId, pair: message.pair, data: this.state.label };
      await this.send({ ...here, kind: "here" });
    } else if (message.kind === "here" && message.pair === this.calling) {
      await this.offer(message.fromDeviceId);
    } else if (message.kind === "offer") {
      await this.answer(message);
    } else if (message.kind === "answer") {
      const check = this.checks.get(message.pair);
      await check?.connection.setRemoteDescription({ type: "answer", sdp: message.data });
    }
  }

  private begin(pair: string, deviceId: number): Check {
    const check = {
      connection: newConnection(),
      deviceId,
      label: this.labels.get(deviceId) ?? String(deviceId),
      startedAt: performance.now(),
      isOver: false,
    };
    this.checks.set(pair, check);
    this.show(check, "trying");
    this.timers.push(window.setTimeout(() => void this.end(pair, false), triedForMs));
    return check;
  }

  private async offer(deviceId: number): Promise<void> {
    const pair = `${this.calling}-${String(deviceId)}`;
    const check = this.begin(pair, deviceId);
    const channel = check.connection.createDataChannel("check");
    channel.addEventListener("open", () => void this.end(pair, true));
    await check.connection.setLocalDescription(await check.connection.createOffer());
    await gathered(check.connection);
    const sdp = keptLocal(check.connection.localDescription?.sdp ?? "");
    await this.send({ toDeviceId: deviceId, kind: "offer", pair, data: sdp });
  }

  private async answer(message: TrialMessage): Promise<void> {
    const check = this.begin(message.pair, message.fromDeviceId);
    check.connection.addEventListener("datachannel", () => void this.end(message.pair, true));
    await check.connection.setRemoteDescription({ type: "offer", sdp: message.data });
    await check.connection.setLocalDescription(await check.connection.createAnswer());
    await gathered(check.connection);
    const sdp = keptLocal(check.connection.localDescription?.sdp ?? "");
    await this.send({
      toDeviceId: message.fromDeviceId,
      kind: "answer",
      pair: message.pair,
      data: sdp,
    });
  }

  private show(check: Check, state: TrialPeerState, openedInMs?: number): void {
    const others = this.state.peers.filter((each) => each.deviceId !== check.deviceId);
    const peer = {
      deviceId: check.deviceId,
      label: check.label,
      state,
      ...(openedInMs === undefined ? {} : { openedInMs }),
    };
    this.change({ peers: [...others, peer] });
  }

  /** Ends the check pair as opened or not, once, and sends what this side saw as its result. */
  private async end(pair: string, isOpened: boolean): Promise<void> {
    const check = this.checks.get(pair);
    if (check === undefined || check.isOver) {
      return;
    }
    check.isOver = true;
    const openedInMs = Math.round(performance.now() - check.startedAt);
    this.show(check, isOpened ? "opened" : "noAnswer", isOpened ? openedInMs : undefined);
    const result = {
      by: navigator.userAgent,
      with: check.label,
      isOpened,
      openedInMs,
      hasMicrophone: this.state.hasMicrophone,
      own: candidatesOf(check.connection.localDescription?.sdp ?? ""),
      theirs: candidatesOf(check.connection.remoteDescription?.sdp ?? ""),
    };
    check.connection.close();
    const data = JSON.stringify(result);
    await this.send({ toDeviceId: check.deviceId, kind: "result", pair, data });
  }
}

/** The trial on this page while it shows, with what it shows and its two presses. */
export function useLocalCheckTrial(): {
  readonly state: TrialState | undefined;
  readonly allowMicrophone: () => void;
  readonly callOthers: () => void;
} {
  const { api } = useServices();
  const [state, setState] = useState<TrialState | undefined>(undefined);
  const [trial] = useState(() => new Trial(api, setState));
  useEffect(() => {
    void trial.start();
    return () => {
      trial.stop();
    };
  }, [trial]);
  return {
    state,
    allowMicrophone: () => void trial.allowMicrophone(),
    callOthers: () => void trial.callOthers(),
  };
}
