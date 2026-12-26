// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import { SessionSheet } from "./session-sheet.tsx";
import { buttonWithText, mount, servedBy } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession, theSheetsDevices } from "./test-together.ts";
import { keepMembership } from "./together-storage.ts";

/** The session sheet open at Watching with, Watch Together's one place (D752 §4). */
function WatchTogether(): JSX.Element {
  return <SessionSheet section="watchingWith" onClose={() => undefined} />;
}

/** A link's rights with moving the position and the episode withheld. */
const pauseOnly = { canPlayPause: true, canSeek: false, canNext: false };

describe("a guest's Watching with, in the session sheet (D740's slice 6; D752 §4)", () => {
  /** What each row of the session's panel says: its name, then what is said of them. */
  function panelRows(container: Element): string[] {
    return [...container.querySelectorAll(".session-panel__person")].map(
      (row) =>
        `${row.querySelector(".person-row__name")?.textContent ?? ""} | ${
          row.querySelector(".person-row__detail")?.textContent ?? ""
        }`,
    );
  }

  /**
   * The dialog of a guest of session 5, welcomed with rights, the host and one other in it, Gran,
   * whose devices are gransDevices: by default her phone, nothing playing.
   */
  async function guestsDialog(
    rights: typeof pauseOnly,
    gransDevices: readonly unknown[] = [{ id: 8, role: "both" }],
  ): Promise<Awaited<ReturnType<typeof mount>>> {
    keepMembership(browserStorage(), "viewer", { sessionId: 5, credential: "guest-credential" });
    // The session's own socket opens first: a guest's dialog reads nothing before it.
    const sockets = liveAndSession(2);
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <WatchTogether />
        </LiveProvider>,
        {
          ...servedBy({ ...theSheetsDevices }, [], "token"),
          openTogetherSocket: sockets.openSocket,
        },
      ),
    );
    await sockets.live.accept();
    await sockets.session.accept();
    await sockets.session.say({
      type: "welcome",
      rights,
      tuning: startingTuning,
      seq: 1,
      memberId: 3,
      deviceId: 7,
      isHost: false,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 0 },
      roster: [
        { id: 2, name: "Gran", isHost: false, devices: gransDevices },
        { id: 1, name: "Karl", isHost: true, devices: [] },
        { id: 3, name: "Ada", isHost: false, devices: [] },
      ],
    });
    return mounted;
  }

  afterEach(() => {
    window.localStorage.clear();
  });

  it("draws the host's panel as the guest has it: whose session, the host first, You with what they may do, and Leave where End stands", async () => {
    const mounted = await guestsDialog(pauseOnly);
    const panel = document.querySelector(".session-panel");
    expect(panel?.querySelector(".session-panel__hint")?.textContent).toBe(
      "Karl's session. They choose what plays.",
    );
    expect(panel?.textContent).toContain("Nothing is playing");
    expect(panelRows(document.body)).toEqual([
      "Karl | Host",
      "Gran | Here",
      "You | Can play and pause for everyone",
    ]);
    const end = panel?.querySelector<HTMLElement>(".session-panel__end");
    expect(
      end === null || end === undefined ? undefined : buttonWithText(end, "Leave"),
    ).toBeDefined();
    expect(buttonWithText(document.body, "Invite someone")).toBeUndefined();
    expect(buttonWithText(document.body, "End session for everyone")).toBeUndefined();
    mounted.unmount();
  });

  it("marks the chip of one whose connection is poor and says so in their row, in words (D740 §10)", async () => {
    const mounted = await guestsDialog(pauseOnly, [{ id: 8, role: "both", isLinkPoor: true }]);
    expect(panelRows(document.body)).toEqual([
      "Karl | Host",
      "Gran | Here · Connection poor",
      "You | Can play and pause for everyone",
    ]);
    const chips = [...document.querySelectorAll(".session-panel__person .person-chip")];
    expect(chips.map((chip) => chip.querySelector(".weak-signal-icon") !== null)).toEqual([
      false,
      true,
      false,
    ]);
    mounted.unmount();
  });

  it("says a guest whose link gives no right only watches", async () => {
    const mounted = await guestsDialog(noRight);
    expect(panelRows(document.body).at(-1)).toBe("You | Watches only");
    mounted.unmount();
  });
});
