// SPDX-License-Identifier: MPL-2.0

/**
 * What the Play page's browser-mode layout tests (play-layout*.browser.test.tsx) share beside the
 * walk's film to play (test-walk.tsx's filmToPlay): a browser granting full screen.
 */

import type { vi } from "vitest";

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
