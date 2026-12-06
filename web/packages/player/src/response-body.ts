// SPDX-License-Identifier: MPL-2.0

/**
 * An answer's body read whole, its bytes counted as they come: what a load made by fetch
 * (fetch-loader.ts) and a start's chunks asked ahead (start-asks.ts) both read by.
 */

/** The body of answer, its bytes counted to onBytes as each piece arrives. */
export async function bodyOf(
  answer: Response,
  onBytes: (loaded: number) => void,
): Promise<Uint8Array> {
  if (answer.body === null) {
    const whole = new Uint8Array(await answer.arrayBuffer());
    onBytes(whole.byteLength);
    return whole;
  }
  const reader = answer.body.getReader();
  const pieces: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done: isDone, value } = await reader.read();
    if (isDone) {
      break;
    }
    pieces.push(value);
    loaded += value.byteLength;
    onBytes(loaded);
  }
  const whole = new Uint8Array(loaded);
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.byteLength;
  }
  return whole;
}
