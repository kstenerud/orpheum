// SPDX-License-Identifier: MPL-2.0

/**
 * WebRTC as the SDK uses it, declared here so the SDK compiles with no DOM library (README.md): each
 * type is the part of the browser's own (RTCPeerConnection, RTCDataChannel, their configuration,
 * states and events) the SDK reads, so a browser's object is one of them as it is, and a React
 * Native client's (react-native-webrtc) one too. The SDK never makes a peer connection itself: its
 * client gives it a NewPeer (@orpheum/sdk-web's newBrowserPeer in a browser).
 */

/** An ICE server, as RTCIceServer. */
export interface IceServer {
  readonly urls: string | string[];
  readonly username?: string;
  readonly credential?: string;
}

/** A peer connection's configuration, as the part of RTCConfiguration the SDK sets. */
export interface RtcConfig {
  readonly iceServers?: IceServer[];
  readonly iceTransportPolicy?: "all" | "relay";
}

/** RTCPeerConnectionState. */
export type PeerConnectionState =
  "closed" | "connected" | "connecting" | "disconnected" | "failed" | "new";

/** RTCIceConnectionState. */
export type IceConnectionState =
  "checking" | "closed" | "completed" | "connected" | "disconnected" | "failed" | "new";

/** RTCIceGatheringState. */
export type IceGatheringState = "complete" | "gathering" | "new";

/** RTCSignalingState. */
export type SignalingState =
  | "closed"
  | "have-local-offer"
  | "have-local-pranswer"
  | "have-remote-offer"
  | "have-remote-pranswer"
  | "stable";

/** RTCDataChannelState. */
export type DataChannelState = "closed" | "closing" | "connecting" | "open";

/** A candidate gathered, as RTCPeerConnectionIceEvent tells it: its type alone. */
export interface IceCandidateEvent {
  readonly candidate: { readonly type: string | null } | null;
}

/** A gathering error, as RTCPeerConnectionIceErrorEvent tells it. */
export interface IceCandidateErrorEvent {
  readonly url: string;
  readonly errorCode: number;
}

/** A session description, as RTCSessionDescriptionInit. */
export interface SessionDescription {
  readonly type: "answer" | "offer" | "pranswer" | "rollback";
  readonly sdp?: string;
}

/** A peer connection's stats, as RTCStatsReport: its reports, read one by one. */
export interface RtcStats {
  values(): Iterable<unknown>;
}

/** A data channel, as the part of RTCDataChannel the SDK uses. */
export interface RtcDataChannel {
  readonly readyState: DataChannelState;
  readonly id: number | null;
  readonly bufferedAmount: number;
  binaryType: string;
  send(data: string | ArrayBuffer): void;
  close(): void;
  addEventListener(
    type: "bufferedamountlow" | "close" | "error" | "open",
    listener: () => void,
    options?: Readonly<Record<"once", boolean>>,
  ): void;
  addEventListener(type: "message", listener: (event: { readonly data: unknown }) => void): void;
}

/** A peer connection, as the part of RTCPeerConnection the SDK uses. */
export interface RtcPeer {
  readonly connectionState: PeerConnectionState;
  readonly iceConnectionState: IceConnectionState;
  readonly iceGatheringState: IceGatheringState;
  readonly signalingState: SignalingState;
  readonly localDescription: { readonly sdp: string } | null;
  createDataChannel(label: string): RtcDataChannel;
  addTransceiver(kind: "video", init: { direction: "recvonly" }): unknown;
  /** Absent where a browser cannot restart a connection's ICE (rtc-restart.ts). */
  restartIce?(): void;
  createOffer(): Promise<SessionDescription>;
  setLocalDescription(description: SessionDescription): Promise<void>;
  setRemoteDescription(description: SessionDescription): Promise<void>;
  getStats(): Promise<RtcStats>;
  close(): void;
  addEventListener(
    type:
      | "connectionstatechange"
      | "icegatheringstatechange"
      | "iceconnectionstatechange"
      | "signalingstatechange",
    listener: () => void,
  ): void;
  addEventListener(type: "icecandidate", listener: (event: IceCandidateEvent) => void): void;
  addEventListener(
    type: "icecandidateerror",
    listener: (event: IceCandidateErrorEvent) => void,
  ): void;
}

/** Makes a peer connection on a configuration: `new RTCPeerConnection(config)` in a browser. */
export type NewPeer = (config: RtcConfig) => RtcPeer;
