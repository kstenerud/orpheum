// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { ContinueWatchingView, watchedPercent } from "./continue-watching.tsx";
import {
  rowName,
  type EpisodeNaming,
  type ContinueWatchingRow,
} from "./continue-watching-hooks.ts";
import { failOnUnexpectedRequests } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

// This file never mounts, so it owns the check unmount() would otherwise do for it (finding 2,
// test-architecture-2026-10-26.md; test-dom.tsx's servedBy doc).
afterEach(failOnUnexpectedRequests);

const metropolis: ContinueWatchingRow = {
  id: 10,
  kind: "movie",
  name: "Metropolis",
  fileId: 3,
  positionMs: 500_000,
  durationMs: 1_000_000,
  fileName: "Metropolis (1927) - 720p.mkv",
};

describe("Continue Watching", () => {
  it("leads a row that cannot be played now to its page, which says why (D241 §3)", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <ContinueWatchingView
          kind="continueWatching"
          rows={[{ ...metropolis, unavailable: { reason: "nodeAway", nodeName: "devnas" } }]}
        />,
      ),
    );
    expect(markup).not.toContain('href="/play/3"');
    expect(markup).toContain(`href="/titles/${String(metropolis.id)}"`);
    expect(markup).toContain("Cannot be played now");
  });

  it("plays each work's file at once, says how far along and which copy", () => {
    const markup = renderToStaticMarkup(
      withServices(<ContinueWatchingView kind="continueWatching" rows={[metropolis]} />),
    );
    expect(markup).toContain('href="/play/3?item=10"');
    expect(markup).toContain("Metropolis (1927) - 720p.mkv");
    expect(markup).toContain('value="50"');
  });

  it("resumes a Continue Watching row and plays a Next Up row from its beginning (D743 §4)", () => {
    const rowOf = (kind: "continueWatching" | "nextUp"): string =>
      renderToStaticMarkup(withServices(<ContinueWatchingView kind={kind} rows={[metropolis]} />));
    expect(rowOf("continueWatching")).toContain('href="/play/3?item=10"');
    expect(rowOf("nextUp")).toContain('href="/play/3?item=10&amp;at=0"');
  });

  it("shows nothing when there is nothing", () => {
    const empty = renderToStaticMarkup(
      withServices(<ContinueWatchingView kind="continueWatching" rows={[]} />),
    );
    expect(empty).toBe("");
  });

  it("names an episode by its series and place, and a film by its name", () => {
    const formatEpisodeName = (place: EpisodeNaming): string =>
      `${place.seriesName} ${String(place.seasonNumber)}x${String(place.episodeNumber)} ${place.episodeName}`;
    expect(rowName(metropolis, formatEpisodeName)).toBe("Metropolis");
    expect(
      rowName(
        {
          name: "Pilot",
          episode: { seriesId: 20, seriesName: "Brass Arena", seasonNumber: 1, episodeNumber: 1 },
        },
        formatEpisodeName,
      ),
    ).toBe("Brass Arena 1x1 Pilot");
  });

  it("gives no percentage for a file of unknown length", () => {
    expect(watchedPercent({ positionMs: 60_000, durationMs: 0 })).toBeUndefined();
    expect(watchedPercent({ positionMs: 250, durationMs: 1000 })).toBe(25);
  });
});
