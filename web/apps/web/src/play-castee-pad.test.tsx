// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";
import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, heldUpright } from "./test-castee.tsx";
import type { Mounted } from "./test-dom.tsx";

// One test alone in its file: each file loads its modules afresh, so the hand-over's code is still
// to come as this page is first drawn, as on a phone opening it.
describe("the remote's pad held upright, as the hand-over's code comes (PlayerHandOver)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("keeps the one pad it drew first, not a second drawn in its place once the code has come, which a press on the first then missed", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const padsRemoved: Element[] = [];
    const hear = (records: MutationRecord[]): void => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node instanceof Element && node.matches(".remote-pad")) {
            padsRemoved.push(node);
          }
        }
      }
    };
    const observer = new MutationObserver(hear);
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
      mounted = drawn.mounted;
      expect(mounted.container.querySelector(".phone-player__panel > .remote-pad")).not.toBeNull();
      hear(observer.takeRecords());
      expect(padsRemoved).toEqual([]);
    } finally {
      observer.disconnect();
    }
  });
});
