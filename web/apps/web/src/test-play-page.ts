// SPDX-License-Identifier: MPL-2.0

/**
 * What the Play page's browser-mode layout tests (play-layout*.browser.test.tsx) share beside the
 * walk's film to play (test-walk.tsx's filmToPlay): a browser granting full screen.
 */

import { vi } from "vitest";

/** Grants full screen as a browser does, telling the page; returns what is full screen. */
export function grantsFullScreen(): () => Element | null {
  let fullScreen: Element | null = null;
  vi.spyOn(Document.prototype, "fullscreenElement", "get").mockImplementation(() => fullScreen);
  const grant = (asked: Element): Promise<void> => {
    fullScreen = asked;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  };
  vi.spyOn(Element.prototype, "requestFullscreen").mockImplementation(function (this: Element) {
    return grant(this);
  });
  vi.spyOn(Document.prototype, "exitFullscreen").mockImplementation(() => {
    fullScreen = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  });
  return () => fullScreen;
}
