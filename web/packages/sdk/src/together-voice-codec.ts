// SPDX-License-Identifier: MPL-2.0

/**
 * The Opus settings voice asks its partner to send with (D262 §3): in-band FEC, which carries a
 * lower copy of the frame before in each packet, on; DTX, sending almost nothing in silence, on, as
 * Signal's calls do; and an average of 40 kbit/s, room for FEC beside the voice. A browser sends as
 * its partner's description asks, so each side asks it of the other in its own.
 */
const opusVoiceParameters: Readonly<Record<string, string>> = {
  useinbandfec: "1",
  usedtx: "1",
  maxaveragebitrate: "40000",
};

/**
 * How long each of voice's packets is, as its partner's description asks (D737 §1): 60 ms, as
 * Signal's calls send, against the browser's 20. A third of the packets carries a third of their
 * headers, about 7 kbit/s where 20 ms's cost 20, and a third of the packets to queue on a link
 * shared with a film; the price is 40 ms more delay, and each packet lost is 60 ms missing, which
 * RED's copy and in-band FEC each cover.
 */
export const voicePacketMs = 60;

/** The payload type a description gives Opus, or undefined for one without it. */
function opusPayloadType(lines: readonly string[]): string | undefined {
  for (const line of lines) {
    const found = /^a=rtpmap:(\d+) opus\/48000/iu.exec(line);
    if (found !== null) {
      return found[1];
    }
  }
  return undefined;
}

/** A format line's parameters, after its prefix, by name, in order. */
function parametersOf(line: string | undefined, prefix: string): Map<string, string> {
  const parameters = new Map<string, string>();
  for (const pair of (line ?? prefix).slice(prefix.length).split(";")) {
    const [key = "", value = ""] = pair.trim().split("=");
    if (key !== "") {
      parameters.set(key, value);
    }
  }
  return parameters;
}

/**
 * A session description with Opus's format parameters set to opusVoiceParameters and its audio's
 * packets voicePacketMs long, the rest of each line kept; one with no Opus is given back as it is.
 */
export function withOpusSettings(sdp: string): string {
  const lineEnd = sdp.includes("\r\n") ? "\r\n" : "\n";
  const lines = sdp.split(lineEnd);
  const payloadType = opusPayloadType(lines);
  if (payloadType === undefined) {
    return sdp;
  }
  const prefix = `a=fmtp:${payloadType} `;
  const at = lines.findIndex((line) => line.startsWith(prefix));
  const parameters = parametersOf(lines[at], prefix);
  for (const [key, value] of Object.entries(opusVoiceParameters)) {
    parameters.set(key, value);
  }
  const line = prefix + [...parameters].map(([key, value]) => `${key}=${value}`).join(";");
  if (at === -1) {
    lines.splice(
      lines.findIndex((each) => each.startsWith(`a=rtpmap:${payloadType} `)) + 1,
      0,
      line,
    );
  } else {
    lines[at] = line;
  }
  return withPacketTime(lines, payloadType).join(lineEnd);
}

/**
 * lines with the packet time of the media section whose formats list payloadType set to
 * voicePacketMs: its a=ptime line replaced, or one added after Opus's format line.
 */
function withPacketTime(lines: readonly string[], payloadType: string): string[] {
  const start = lines.findIndex(
    (line) => line.startsWith("m=audio ") && line.split(" ").slice(3).includes(payloadType),
  );
  if (start === -1) {
    return [...lines];
  }
  const next = lines.findIndex((line, index) => index > start && line.startsWith("m="));
  const end = next === -1 ? lines.length : next;
  const packetTime = `a=ptime:${String(voicePacketMs)}`;
  const at = lines.findIndex(
    (line, index) => index > start && index < end && line.startsWith("a=ptime:"),
  );
  if (at !== -1) {
    return lines.with(at, packetTime);
  }
  const format = lines.findIndex((line) => line.startsWith(`a=fmtp:${payloadType} `));
  return lines.toSpliced(format + 1, 0, packetTime);
}

/**
 * The bitrates voice sends at, best first (D737 §1): 40 kbit/s, room for in-band FEC beside the
 * voice (D262 §3), then 24, then 16, where Opus's speech is still clear and voice with RED's copy
 * and its headers takes about 40 kbit/s of a starved link where it took 100.
 */
export const voiceBitrates: readonly number[] = [40_000, 24_000, 16_000];

/** The share of voice's packets the partner reports lost, before FEC and RED, that steps it down. */
export const voiceLossStepsDown = 0.05;

/** The share lost below which reports count as clear, and how long they must stay so to step up. */
export const voiceLossClear = 0.02;
export const voiceClearForMs = 20_000;

/**
 * What the partner last reported of the voice it received (RTCP's receiver report, read as the
 * sender's remote-inbound-rtp statistics): the share of packets lost since its report before, and
 * when the report was read, in milliseconds.
 */
export interface VoiceLossReport {
  readonly fractionLost: number;
  readonly at: number;
}

/** The partner's last report of loss in a sender's statistics' reports, or undefined before one. */
export function voiceLossReportOf(
  reports: readonly Record<string, unknown>[],
): VoiceLossReport | undefined {
  const report = reports.find(
    (each) => each["type"] === "remote-inbound-rtp" && each["kind"] === "audio",
  );
  const fractionLost = report?.["fractionLost"];
  const at = report?.["timestamp"];
  if (typeof fractionLost !== "number" || typeof at !== "number") {
    return undefined;
  }
  return { fractionLost, at };
}

/**
 * Voice's bitrate as its partner's reports of loss move it along voiceBitrates (D737 §1): a step
 * down at each report of voiceLossStepsDown or more lost, a step up once reports have stayed below
 * voiceLossClear for voiceClearForMs. Loss on a starved link is the link refusing what is sent, and
 * WhatsApp's calls, which held on the link where ours broke up, send less there; a link merely
 * lossy loses as much at 16 kbit/s, and RED's copy covers it either way.
 */
export class VoiceBitrateFollower {
  #step = 0;
  #clearSince: number | undefined;
  #lastAt: number | undefined;

  /** The bitrate to send at now. */
  get bitrate(): number {
    return voiceBitrates[this.#step] ?? 0;
  }

  /** Takes report, once however often it is read again, and returns the bitrate to send at. */
  follow(report: VoiceLossReport): number {
    if (report.at === this.#lastAt) {
      return this.bitrate;
    }
    this.#lastAt = report.at;
    if (report.fractionLost >= voiceLossStepsDown) {
      this.#step = Math.min(this.#step + 1, voiceBitrates.length - 1);
      this.#clearSince = undefined;
    } else if (report.fractionLost >= voiceLossClear) {
      this.#clearSince = undefined;
    } else {
      this.#clearSince ??= report.at;
      if (this.#step > 0 && report.at - this.#clearSince >= voiceClearForMs) {
        this.#step -= 1;
        this.#clearSince = report.at;
      }
    }
    return this.bitrate;
  }
}

/** A codec as the browser lists what it can send and receive. */
export interface ListedCodec {
  readonly mimeType: string;
}

/**
 * The browser's audio codecs in the order voice prefers them (D262 §3): RED first, each packet
 * carrying the frame before as well, which Chrome and Safari use only when it leads; then Opus;
 * then the rest as the browser listed them. Firefox lists no RED, and plain Opus is negotiated.
 */
export function voiceCodecOrder<Codec extends ListedCodec>(codecs: readonly Codec[]): Codec[] {
  const rank = (codec: Codec): number => {
    const mimeType = codec.mimeType.toLowerCase();
    if (mimeType === "audio/red") {
      return 0;
    }
    return mimeType === "audio/opus" ? 1 : 2;
  };
  return [...codecs].sort((a, b) => rank(a) - rank(b));
}
