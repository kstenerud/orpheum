// SPDX-License-Identifier: MPL-2.0

/**
 * The DTLS fingerprint an SDP names: what a discovery's offer proof and the core's signed answer are
 * over (discovery.ts), and what tells a connection's ICE restart answered by the core's own
 * connection from one the core answered as new (rtc-restart.ts).
 */

/** Each a=fingerprint value an SDP carries, in its order. */
function fingerprintsOf(sdp: string): string[] {
  const mark = "a=fingerprint:";
  return sdp
    .replaceAll("\r\n", "\n")
    .split("\n")
    .filter((line) => line.startsWith(mark))
    .map((line) => line.slice(mark.length));
}

/** The DTLS fingerprint an SDP carries, its first a=fingerprint value: rtcapi.FingerprintOf. */
export function fingerprintOf(sdp: string): string {
  return fingerprintsOf(sdp)[0] ?? "";
}

/** Whether sdp carries one DTLS fingerprint, and that one SHA-256's (D776 §12). */
export function hasOneSha256Fingerprint(sdp: string): boolean {
  const fingerprints = fingerprintsOf(sdp);
  return fingerprints.length === 1 && /^sha-256 /iu.test(fingerprints[0] ?? "");
}
