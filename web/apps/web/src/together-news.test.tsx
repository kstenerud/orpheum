// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { everyRight, startingTuning } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { mount, wordsWithoutChips } from "./test-dom.tsx";
import { TogetherNews } from "./together-news.tsx";

const snapshot: TogetherSnapshot = {
  status: "connected",
  memberId: 1,
  isHost: true,
  rights: everyRight,
  group: undefined,
  groupReceivedMonoMs: 0,
  groupPlacedByRttMs: undefined,
  roster: [
    {
      id: 1,
      name: "Karl",
      joinOrder: 0,
      isHost: true,
      devices: [
        {
          id: 3,
          role: "video",
          isBuffering: false,
          cannotKeepUp: undefined,
          status: "watching",
        },
      ],
    },
    {
      id: 2,
      name: "Kim",
      joinOrder: 1,
      isHost: false,
      devices: [
        {
          id: 4,
          role: "video",
          isBuffering: true,
          cannotKeepUp: { linkKbps: 600, lowestKbps: 750 },
          status: "buffering",
        },
      ],
    },
  ],
  endReason: undefined,
  minimumRttMs: undefined,
  lastRejectionCode: undefined,
  answersHeard: 0,
  tracks: [],
  tuning: startingTuning,
};

describe("what everyone in a session is told", () => {
  it("keeps saying what no one did, as waiting for a player, and leaves a person's deed to its notice (the owner, 2026-12-18)", () => {
    const at = (event: "paused" | "waitingFor"): string =>
      renderToStaticMarkup(
        <TogetherNews
          snapshot={{
            ...snapshot,
            group: {
              state: event === "paused" ? "paused" : "waiting",
              positionMs: 2_472_000,
              rate: 1,
              fileId: 7,
              event,
              byMemberId: 2,
              seekedFromMs: 0,
              isHeldPlaying: false,
            },
          }}
        />,
      );
    expect(at("waitingFor")).toContain("Waiting for Kim&#x27;s player at 41:12");
    expect(at("paused")).not.toContain("paused at");
    expect(at("paused")).toContain("Kim");
  });

  it("says where the leading screen plays from to the host, and nothing of it to a guest, their player following it (D774 §7)", () => {
    const leading = {
      ...snapshot,
      group: {
        state: "playing" as const,
        positionMs: 2_472_000,
        rate: 1,
        fileId: 7,
        event: "leaderPlays" as const,
        byMemberId: 1,
        seekedFromMs: 0,
        isHeldPlaying: false,
      },
    };
    expect(renderToStaticMarkup(<TogetherNews snapshot={leading} />)).toContain(
      "screen plays from 41:12",
    );
    expect(renderToStaticMarkup(<TogetherNews snapshot={leading} isAGuests />)).not.toContain(
      "plays from",
    );
  });

  it("names who cannot keep up even at the lowest quality, with both numbers (D247 §8)", () => {
    const shown = renderToStaticMarkup(<TogetherNews snapshot={snapshot} />);
    expect(shown).toContain(
      "Kim&#x27;s connection carries about 0.6 Mb/s, and even the lowest quality needs 0.8 Mb/s",
    );
    expect(shown).not.toContain("Karl&#x27;s connection");
  });

  it("draws who is here by their chips, each before their name, one whose connection was lost said so (D740 §2, D867 §1)", async () => {
    const away = {
      ...snapshot,
      roster: snapshot.roster.map((member) =>
        member.isHost ? member : { ...member, devices: [], lostAtMs: Date.now() - 3 * 60_000 },
      ),
    };
    const mounted = await mount(<TogetherNews snapshot={away} />);
    const here = [...mounted.container.querySelectorAll("p")].find((each) =>
      each.textContent.startsWith("Here:"),
    );
    expect(wordsWithoutChips(here)).toBe("Here: Karl and Kim (Connection lost · 3 min)");
    // Each chip just before its name.
    expect(here?.textContent).toBe("Here: K Karl and K Kim (Connection lost · 3 min)");
    expect(
      [...(here?.querySelectorAll(".person-chip") ?? [])].map((chip) =>
        chip.getAttribute("data-colour"),
      ),
    ).toEqual(["1", "2"]);
    mounted.unmount();
  });

  it("says where each person's player stands, a line each (the owner's session, 2026-10-18)", () => {
    const shown = renderToStaticMarkup(<TogetherNews snapshot={snapshot} />);
    expect(shown).toContain("<li>Karl: watching</li>");
    expect(shown).toContain("<li>Kim: waiting for the film to load</li>");
    const tapping = {
      ...snapshot,
      roster: snapshot.roster.map((member) => ({
        ...member,
        devices: member.devices.map((device) => ({
          ...device,
          status: member.isHost ? undefined : ("needsTap" as const),
        })),
      })),
    };
    const shownTapping = renderToStaticMarkup(<TogetherNews snapshot={tapping} />);
    expect(shownTapping).toContain("<li>Kim: needs to tap the page to start</li>");
    expect(shownTapping).not.toContain("Karl:");
  });
});
