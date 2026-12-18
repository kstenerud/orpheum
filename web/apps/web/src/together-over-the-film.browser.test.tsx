// SPDX-License-Identifier: MPL-2.0

/**
 * Watch Together's sign over the film as a real browser lays it out (together-over-the-film.css): in
 * a session it carries how many are in it, a small status-blue pill over the button's top end corner
 * (D740, board 22).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk";
import { afterEach, describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { computedAs } from "./test-parts.ts";
import { withServices } from "./test-services.tsx";
import { feedSession } from "./together-state.ts";
import { TogetherPanel, TogetherSignOverTheFilm } from "./together-over-the-film.tsx";

/** Where element is drawn; it fails the test when there is none. */
function boxOf(element: Element | null | undefined): DOMRect {
  if (element === null || element === undefined) {
    throw new Error("an element the test measures is not drawn");
  }
  return element.getBoundingClientRect();
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
});

describe("the count on Watch Together's sign (D740, board 22)", () => {
  it("draws how many watch in a status-blue pill over the button's top end corner, smaller than the button", async () => {
    window.sessionStorage.setItem(
      "orpheum.together.host",
      JSON.stringify({ sessionId: 3, credential: "host-credential" }),
    );
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          {
            sessionId: 3,
            nextRights: { canPlayPause: true, canSeek: true },
            links: [],
            members: [{ id: 1, name: "Karl", isHost: true, devices: [] }],
          },
        ],
      },
      [],
      "token",
    );
    services.navigation.go({ screen: "play", fileId: 9, start: resumes });
    mounted = await mount(
      withServices(
        <>
          <TogetherPanel>
            <p>the session</p>
          </TogetherPanel>
          <div className="player-overlay">
            <TogetherSignOverTheFilm onOpenChange={() => undefined} />
          </div>
        </>,
        services,
      ),
    );
    await settleUntil(
      () => document.querySelector(".player-overlay__together [role=button]") !== null,
    );
    const snapshot = {
      status: "connected",
      memberId: 1,
      isHost: true,
      roster: [
        { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] },
        { id: 2, name: "Dan", joinOrder: 1, isHost: false, devices: [] },
        { id: 3, name: "Kim", joinOrder: 2, isHost: false, devices: [] },
      ],
    } as unknown as TogetherSnapshot;
    const detach = feedSession("host-credential", {
      subscribe: () => () => undefined,
      snapshot: () => snapshot,
    });
    try {
      await settleUntil(() => document.querySelector(".together-button__count") !== null);
      const count = document.querySelector(".together-button__count");
      const button = boxOf(document.querySelector(".player-overlay__together [role=button]"));
      const pill = boxOf(count);
      // The button's top end corner lies under the pill, which reaches over its edge.
      expect(pill.left).toBeLessThan(button.right);
      expect(pill.right).toBeGreaterThan(button.right);
      expect(pill.top).toBeLessThan(button.top);
      expect(pill.bottom).toBeGreaterThan(button.top);
      expect(pill.width).toBeLessThan(button.width / 2);
      expect(pill.height).toBeLessThan(button.height / 2);
      const drawn = getComputedStyle(count ?? document.body);
      expect([drawn.backgroundColor, drawn.color]).toEqual([
        computedAs("background-color", "var(--color-status)"),
        computedAs("color", "var(--color-on-status)"),
      ]);
    } finally {
      detach();
    }
  });
});
