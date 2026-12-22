// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { everyRight, startingTuning } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SessionRemote } from "./session-remote.tsx";

const connected: TogetherSnapshot = {
  status: "connected",
  memberId: 1,
  isHost: true,
  rights: everyRight,
  group: undefined,
  groupReceivedMonoMs: 0,
  groupPlacedByRttMs: undefined,
  roster: [],
  endReason: undefined,
  minimumRttMs: undefined,
  lastRejectionCode: undefined,
  answersHeard: 0,
  tuning: startingTuning,
};

/** What the remote's state line says over snapshot. */
function stateLine(snapshot: TogetherSnapshot): string {
  const shown = renderToStaticMarkup(
    <SessionRemote snapshot={snapshot} connection={undefined} durationMs={0} />,
  );
  return /<output>(.*?)<\/output>/u.exec(shown)?.[1] ?? "";
}

describe("a session's remote", () => {
  it("says why its buttons wait while the session connects or reconnects", () => {
    expect(stateLine({ ...connected, status: "connecting" })).toBe("Connecting…");
    expect(stateLine({ ...connected, status: "reconnecting" })).toBe(
      "Connection lost. Reconnecting…",
    );
    expect(stateLine(connected)).toBe("Starting…");
  });

  it("draws Pause while its group waits for its player to play from a seek, Play only while paused (the owner, 2026-11-29)", () => {
    const group = {
      state: "waiting",
      positionMs: 300_000,
      rate: 1,
      fileId: 4,
      event: "seeked",
      seekedFromMs: 60_000,
      byMemberId: 1,
      isHeldPlaying: false,
    } as const;
    const drawn = (state: "waiting" | "playing" | "paused"): string =>
      renderToStaticMarkup(
        <SessionRemote
          snapshot={{ ...connected, group: { ...group, state } }}
          connection={undefined}
          durationMs={600_000}
        />,
      );
    expect(drawn("waiting")).toContain('aria-label="Pause"');
    expect(drawn("waiting")).not.toContain('aria-label="Play"');
    expect(drawn("playing")).toContain('aria-label="Pause"');
    expect(drawn("paused")).toContain('aria-label="Play"');
  });
});
