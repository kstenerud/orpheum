// SPDX-License-Identifier: MPL-2.0

/**
 * The device's own way of sending a link (the Web Share API), the one way the client offers it
 * (AGENTS rule 11): phones and some desktop browsers have it, and a page where it is missing offers
 * Copy alone.
 */

/** Whether this browser can hand a link to the device's own sharing. */
export function canShareLinks(): boolean {
  return typeof globalThis.navigator.share === "function";
}

/**
 * Hands url to the device's own sharing; onRefused is told when the browser refuses it, but not when
 * the person closes the device's sheet themselves (an AbortError), which is their choice made.
 */
export function shareLink(url: string, onRefused: () => void): void {
  globalThis.navigator.share({ url }).catch((cause: unknown) => {
    if (!(cause instanceof DOMException && cause.name === "AbortError")) {
      onRefused();
    }
  });
}
