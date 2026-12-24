// SPDX-License-Identifier: MPL-2.0

/**
 * What state a cast is in, as its castee tells the cast's session (D555 §4): starting, waiting for its
 * OK on the castee (D468 §2), or running. The server reads a castee that has said nothing as starting.
 */
export type CastState = "starting" | "waitingForOK" | "running";

/** The cast states this client knows, which a roster device's is read as one of, or as none. */
export const castStates: readonly CastState[] = ["starting", "waitingForOK", "running"];

/**
 * How long a cast's castee may say nothing before the server ends its cast, its devices told
 * receiverGone (D555 §3): the core's together.CastSilentAfter, which a test holds this to. A castee
 * whose connection is lost this long has had its cast ended without hearing so (D823 §1).
 */
export const castSilentAfterMs = 20_000;
