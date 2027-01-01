// SPDX-License-Identifier: MPL-2.0

/**
 * What the Play page's tests share beside the walk's film to play (test-walk.tsx's filmToPlay): a
 * browser granting full screen, and a device whose pointer is a finger.
 */

import type { vi } from "vitest";

import { touchPointerQuery } from "./device-description.ts";

/**
 * Grants full screen as a browser does, telling the page; returns what is full screen. The test
 * passes vitest's own vi, which no file but a test's may import.
 */
export function grantsFullScreen(vitest: typeof vi): () => Element | null {
  let fullScreen: Element | null = null;
  vitest.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(() => fullScreen);
  const grant = (asked: Element): Promise<void> => {
    fullScreen = asked;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  };
  vitest.spyOn(Element.prototype, "requestFullscreen").mockImplementation(function (this: Element) {
    return grant(this);
  });
  vitest.spyOn(Document.prototype, "exitFullscreen").mockImplementation(() => {
    fullScreen = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  });
  return () => fullScreen;
}

/**
 * Makes the device's pointer a finger, as a phone's or a tablet's is, for what asks
 * (touchPointerQuery); every other query is the browser's own. The test passes vitest's own vi.
 */
export function heldByAFinger(vitest: typeof vi): void {
  const own = window.matchMedia.bind(window);
  vitest.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = own(query);
    if (query === touchPointerQuery) {
      Object.defineProperty(list, "matches", { get: () => true });
    }
    return list;
  });
}
