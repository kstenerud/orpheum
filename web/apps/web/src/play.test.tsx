// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { playbackFailures } from "@orpheum/player";
import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { uprightQuery } from "./device-description.ts";
import { cancelHandOver, playHereFrom, startHandOver } from "./session-store.ts";

import { i18n } from "./i18n.ts";
import { playbackFailureText } from "./film-player-hooks.ts";
import { ladderSoundLevel } from "./ladder-sound.ts";
import type { PlaybackDecision } from "@orpheum/sdk/playback-request";
import { Play } from "./play.tsx";
import { positionToMoveFrom } from "./play-video.ts";
import { resumes, routeHref } from "./router.ts";
import { playUpward } from "./play-up-hooks.ts";
import { usePlayWayBack } from "./play-way-back.ts";
import { failOnUnexpectedRequests, mount, servedBy, type Heard } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { requestPlayback } from "./watching.ts";
import { testServices, withServices } from "./test-services.tsx";
import { parentOf, type Crumb } from "./upward.ts";

// A test here that mounts nothing owns the check unmount() would otherwise do for it (finding 2,
// test-architecture-2026-10-26.md; test-dom.tsx's servedBy doc).
afterEach(failOnUnexpectedRequests);

/** What the Play page of file 2 shows once the server answers its ask with the decision. */
async function playedMarkup(decision: PlaybackDecision, bar?: JSX.Element): Promise<string> {
  const mounted = await mount(
    withServices(
      <>
        <Play fileId={2} start={resumes} />
        {bar}
      </>,
      servedBy({
        "POST /playback": [200, decision],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "GET /files/2/availability": [200, {}],
        "GET /items/10": [200, { id: 10, playCount: 0, art: {} }],
        "GET /items/12": [200, { id: 12, playCount: 0, art: {} }],
        "GET /items/23": [200, { id: 23, playCount: 0, art: {} }],
        "GET /items/30": [200, { id: 30, playCount: 0, art: {} }],
        "PUT /playback/t/wants": [204, null],
        "POST /playback/t/report": [200, {}],
        "DELETE /playback/t": [204, null],
      }),
    ),
  );
  const markup = mounted.container.innerHTML;
  mounted.unmount();
  return markup;
}

/** What run makes on a device held upright, whose film's controls lie under the picture. */
async function heldUpright<T>(run: () => Promise<T>): Promise<T> {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === uprightQuery,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  try {
    return await run();
  } finally {
    vi.unstubAllGlobals();
  }
}

describe("playing a file", () => {
  it("asks the server with this browser's playable formats, and nothing of where it is", async () => {
    const playableFormats = testServices().playableFormats();
    const heard: Heard[] = [];
    const { api } = servedBy(
      { "POST /playback": [200, { delivery: "direct", url: "/u", notDirectReasons: [] }] },
      heard,
    );
    const decision = await requestPlayback(api, 7, { playableFormats, cause: "playPage" });
    expect(heard).toEqual([
      {
        methodAndPath: "POST /playback",
        // Why it asked and how many times this page has, for the server's log alone; whether the
        // network is limited, for the person's quality, and its kind, for the log (D769); the
        // window its start may begin in around its resume point (D628 §3).
        body: {
          fileId: 7,
          playableFormats,
          cause: "playPage",
          pageStarts: 1,
          isNetworkLimited: false,
          networkKind: "unknown",
          startBehindMs: 3000,
          startAheadMs: 0,
        },
      },
    ]);
    expect(decision.delivery).toBe("direct");
  });

  it("asks a start at the page's place from there, in its cause's window (D633)", async () => {
    const playableFormats = testServices().playableFormats();
    const heard: Heard[] = [];
    const { api } = servedBy(
      { "POST /playback": [200, { delivery: "direct", url: "/u", notDirectReasons: [] }] },
      heard,
    );
    await requestPlayback(api, 7, {
      playableFormats,
      cause: "audioChosen",
      startPositionMs: 90_500,
    });
    await requestPlayback(api, 7, { playableFormats, cause: "castOver", startPositionMs: 0 });
    await requestPlayback(api, 7, { playableFormats, cause: "mediaBack" });
    // A restart in the middle of play goes 0.5 s back; start over from 0:00 and half a second
    // ahead; a restart after a give-up 3 s back, around the core's place, nothing ahead.
    expect(heard.map((each) => each.body)).toMatchObject([
      { cause: "audioChosen", startPositionMs: 90_500, startBehindMs: 500, startAheadMs: 0 },
      { cause: "castOver", startPositionMs: 0, startBehindMs: 0, startAheadMs: 500 },
      { cause: "mediaBack", startBehindMs: 3000, startAheadMs: 0 },
    ]);
  });

  it("levels a ladder's sound by the gain it carries, or by the film's own levelling when it carries none (2026-10-24)", () => {
    const measured = directDecision({ levelling: { isMeasured: true, gainDb: 4.5 } });
    expect(ladderSoundLevel(measured, 3)).toEqual({
      levelling: { isMeasured: true, gainDb: 3 },
      carriedGainDb: 3,
    });
    // Offered unlevelled to a person who plays without levelling: measured, carrying nothing.
    expect(ladderSoundLevel(measured, 0)).toEqual({
      levelling: { isMeasured: true, gainDb: 4.5 },
      carriedGainDb: 0,
    });
  });

  it("asks for the film's own file when the person chose the original over its ladder", async () => {
    const playableFormats = testServices().playableFormats();
    const heard: Heard[] = [];
    const { api } = servedBy(
      { "POST /playback": [200, { delivery: "direct", url: "/u", notDirectReasons: [] }] },
      heard,
    );
    await requestPlayback(api, 7, { playableFormats, cause: "originalChosen" });
    expect(heard.map((each) => each.body)).toEqual([
      expect.objectContaining({ fileId: 7, cause: "originalChosen", preferredDelivery: "direct" }),
    ]);
  });

  it("plays the original in a video element and says so", async () => {
    const markup = await playedMarkup(directDecision());
    expect(markup).toContain('src="/api/v1/bytes/media/direct/abc"');
    expect(markup).toContain('playsinline=""'); // as the page serialises it; the server render wrote playsInline
    // Its tracks say it plays as it is, each the original (the owner, 2026-10-20).
    expect(markup).toContain("Video: H.264 1920×1080, 2.4 Mb/s (original)");
    expect(markup).toContain("Sound: AAC stereo (original)");
    // Levelling is the Sound menu's in every layout, nothing of it under the video (the owner,
    // 2026-11-26; sound-menu.test.tsx).
    expect(markup).not.toContain("Level loudness");
  });

  // The name inside the ←, one press up (the owner, 2026-12-20: "the film title should be considered
  // part of the back button").
  it("names the film in the page's h1 for a screen reader where the controls lie under it, with no ← around it, and nothing where the file is filed as no title (P4)", async () => {
    const named = await heldUpright(() =>
      playedMarkup(directDecision({ titleName: "Metropolis" })),
    );
    expect(named).toMatch(
      /^<div class="play-layer"><h1 class="play__title play__title--unseen">Metropolis<\/h1><div class="play" data-focus-container="" data-focus-start=""[^>]*>/u, // the page's own style after it, set as it mounts
    );
    const unnamed = await heldUpright(() => playedMarkup(directDecision()));
    expect(unnamed).not.toContain("play__title");
  });

  it("draws no ← and no name above the picture held upright, the film's name its h1 for a screen reader alone, no trail and no Back of its own, its ← the panel's under the picture (P4, D367 §6, D913 §2)", async () => {
    const markup = await heldUpright(() =>
      playedMarkup(
        directDecision({
          titleName: "Metropolis",
          plays: { itemId: 10, kind: "film", libraryId: 1, libraryName: "Films" },
        }),
      ),
    );
    expect(markup).toMatch(
      /^<div class="play-layer"><h1 class="play__title play__title--unseen">Metropolis<\/h1>/u,
    );
    const panel = markup.indexOf('class="phone-player__panel"');
    expect(panel).toBeGreaterThan(markup.indexOf('class="film-player__stage"'));
    expect(markup.indexOf("player-back")).toBeGreaterThan(panel);
    expect(markup).toContain('<div class="phone-player__top"><span class="player-back');
    expect(markup).not.toContain("up-trail");
    expect(markup).not.toContain("back-button");
  });

  it("draws no ← and no name above the picture on a computer, the film's name its h1 for a screen reader alone (P4)", async () => {
    const markup = await playedMarkup(
      directDecision({
        titleName: "Metropolis",
        plays: { itemId: 10, kind: "film", libraryId: 1, libraryName: "Films" },
      }),
    );
    expect(markup).toMatch(
      /^<div class="play-layer"><h1 class="play__title play__title--unseen">Metropolis<\/h1><div class="play"/u,
    );
    expect(markup).not.toContain("play__top");
  });

  it("shows the asking's card once, in the pad's place, where the controls lie under the picture (R44)", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === uprightQuery,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      const mounted = await mount(
        withServices(
          <Play fileId={2} start={resumes} />,
          servedBy({
            "POST /playback": [200, directDecision()],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "GET /files/2/availability": [200, {}],
            "PUT /playback/t/wants": [204, null],
            "POST /playback/t/report": [200, {}],
            "DELETE /playback/t": [204, null],
          }),
        ),
      );
      const cards = (): number => mounted.container.querySelectorAll(".cast-hand-over-note").length;
      await vi.waitFor(() => {
        expect(mounted.container.querySelector(".page-controls")).not.toBeNull();
      });
      // The page's own start here goes first; the screen is asked once the film plays here.
      act(() => {
        playHereFrom(3, { positionMs: 4_000, isPaused: false, isTakenBack: false });
        startHandOver(7, { name: "Den TV", sentFromPositionMs: 4_000 }, () => undefined);
      });
      await vi.waitFor(
        () => {
          expect(cards()).toBeGreaterThan(0);
        },
        { timeout: 5_000 },
      );
      await new Promise((settled) => setTimeout(settled, 50)); // a second card's code too
      expect(cards()).toBe(1);
      expect(mounted.container.querySelector(".page-controls .cast-hand-over-note")).not.toBeNull();
      mounted.unmount();
    } finally {
      cancelHandOver(7);
      vi.unstubAllGlobals();
    }
  });

  it("goes up to what plays' own page, a press up (the owner, 2026-10-28)", async () => {
    const trailOf = async (plays: Parameters<typeof directDecision>[0]): Promise<string> => {
      // The way up the page hands the bar's way back (P1, D787 §4).
      let parent: Crumb | undefined;
      function Bar(): null {
        parent = usePlayWayBack(2)?.parent ?? parent;
        return null;
      }
      await playedMarkup(directDecision(plays), <Bar />);
      return `<a href="${parent === undefined ? "" : routeHref(parent.to)}">${parent?.label ?? ""}</a> › Playing`;
    };
    const episode = { seriesId: 20, seriesName: "Glass Tide", seasonNumber: 2, episodeNumber: 3 };
    expect(
      await trailOf({
        titleName: "Low Water",
        plays: { itemId: 23, kind: "episode", libraryId: 1, episode },
      }),
    ).toBe('<a href="/titles/23">S2E3 Low Water</a> › Playing');
    expect(
      await trailOf({
        titleName: "Making Metropolis",
        plays: {
          itemId: 12,
          kind: "extra",
          libraryId: 1,
          filmOfExtra: { id: 10, name: "Metropolis" },
        },
      }),
    ).toBe('<a href="/titles/12">Making Metropolis</a> › Playing');
    expect(
      await trailOf({
        titleName: "Holiday 2019",
        plays: { itemId: 30, kind: "other", libraryId: 4 },
      }),
    ).toBe('<a href="/titles/30">Holiday 2019</a> › Playing');
    expect(
      await trailOf({ titleName: "Metropolis", plays: { itemId: 10, kind: "film", libraryId: 1 } }),
    ).toBe('<a href="/titles/10">Metropolis</a> › Playing');
  });

  it("says a film to convert that came with no ladder cannot be converted, rather than play it (D344)", async () => {
    const markup = await playedMarkup(
      directDecision({
        delivery: "hls",
        profile: "remux",
        notDirectReasons: ["container"],
      }),
    );
    expect(markup).toContain("This file can't be converted for this device.");
    expect(markup).not.toContain("<video");
  });

  it("draws no audio track's chooser under the video, the Sound menu's in every layout (the owner, 2026-11-26)", async () => {
    const markup = await playedMarkup(
      directDecision({
        audioTracks: [
          { streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" },
          { streamId: 81, audioTrackIndex: 1, language: "fr", kind: "commentary" },
        ],
        startingAudioStreamId: 81,
      }),
    );
    expect(markup).not.toContain("<select");
    expect(markup).not.toMatch(/class="route-chooser__button"[^>]*>French · commentary</u);
  });

  it("words every playback failure by the player's code, never the browser's text", () => {
    const t = i18n.t.bind(i18n);
    for (const failure of playbackFailures) {
      const text = playbackFailureText(t, failure);
      expect(text).not.toContain("play.failure");
      expect(text).not.toBe("");
      expect(text).not.toBe(failure);
    }
    const texts = playbackFailures.map((failure) => playbackFailureText(t, failure));
    expect(new Set(texts).size).toBe(texts.length);
    expect(playbackFailureText(t, "unsupported")).toBe("this browser does not play its format");
  });

  it("says a server with no room on its disk as that, and that an admin has been told (D543)", () => {
    const t = i18n.t.bind(i18n);
    expect(t("play.ladderFailed", { reason: playbackFailureText(t, "diskFull") })).toBe(
      "The film could not play: there is no room on the server, its disk too full to prepare this video. An admin has been told.",
    );
  });
});

describe("where a player moving to a lower quality goes on from", () => {
  it("is where its video is once it has loaded, and where it was to start before then", () => {
    expect(positionToMoveFrom({ readyState: 4, currentTime: 3090 }, 3_082_298)).toBe(3_090_000);
    // Not loaded, the video reads 0: a film resumed at 51:22 went on from its first minute.
    expect(positionToMoveFrom({ readyState: 0, currentTime: 0 }, 3_082_298)).toBe(3_082_298);
    expect(positionToMoveFrom(null, 3_082_298)).toBe(3_082_298);
  });
});

describe("the page above a Play page, where its Back goes with no page of this app behind it", () => {
  /** The page above, as the Play page's remote's Up reads it (UpByTheRemote): home with none. */
  const playUp = (plays: Parameters<typeof playUpward>[0]): unknown =>
    parentOf(playUpward(plays, "", { t: i18n.t, behind: [] }))?.to ?? { screen: "home" };

  it("is what plays' own page, a film's, an extra's, an episode's or an other video's", () => {
    expect(playUp({ itemId: 10, kind: "film", libraryId: 1 })).toEqual({
      screen: "title",
      itemId: 10,
    });
    expect(
      playUp({
        itemId: 12,
        kind: "extra",
        libraryId: 1,
        filmOfExtra: { id: 10, name: "Metropolis" },
      }),
    ).toEqual({ screen: "title", itemId: 12 });
    const aired = { seriesId: 20, seriesName: "Glass Tide", seasonNumber: 2, episodeNumber: 3 };
    expect(playUp({ itemId: 23, kind: "episode", libraryId: 1, episode: aired })).toEqual({
      screen: "title",
      itemId: 23,
    });
    expect(playUp({ itemId: 30, kind: "other", libraryId: 4 })).toEqual({
      screen: "title",
      itemId: 30,
    });
  });

  it("has above it an extra's film, an episode's series at its season or group, an other video's library", () => {
    const grandparent = (plays: Parameters<typeof playUpward>[0]): unknown =>
      playUpward(plays, "", { t: i18n.t, behind: [] }).crumbs.at(-2)?.to;
    expect(
      grandparent({
        itemId: 12,
        kind: "extra",
        libraryId: 1,
        filmOfExtra: { id: 10, name: "Metropolis" },
      }),
    ).toEqual({ screen: "title", itemId: 10 });
    const aired = { seriesId: 20, seriesName: "Glass Tide", seasonNumber: 2, episodeNumber: 3 };
    expect(grandparent({ itemId: 23, kind: "episode", libraryId: 1, episode: aired })).toEqual({
      screen: "series-page",
      collectionId: 20,
      season: 2,
    });
    const inDVDOrder = {
      ...aired,
      ordering: "tmdb:dvd",
      inOrdering: { groupNumber: 1, numberInGroup: 4 },
    };
    expect(grandparent({ itemId: 23, kind: "episode", libraryId: 1, episode: inDVDOrder })).toEqual(
      {
        screen: "series-page",
        collectionId: 20,
        season: 1,
      },
    );
    // An ordering that leaves it out: the series' top.
    const leftOut = { ...aired, ordering: "tmdb:dvd" };
    expect(grandparent({ itemId: 23, kind: "episode", libraryId: 1, episode: leftOut })).toEqual({
      screen: "series-page",
      collectionId: 20,
    });
    expect(grandparent({ itemId: 30, kind: "other", libraryId: 4 })).toEqual({
      screen: "browse",
      library: 4,
    });
    expect(grandparent({ itemId: 30, kind: "other" })).toEqual({ screen: "home" });
  });

  it("is home where the server does not say what it plays: a file filed as no title, an older server", () => {
    expect(playUp(undefined)).toEqual({ screen: "home" });
  });
});
