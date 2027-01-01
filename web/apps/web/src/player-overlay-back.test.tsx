// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fillsWindowClass } from "./film-fullscreen.ts";
import { NowPlayingBarDrawnContext } from "./now-playing-bar-drawn.ts";
import { overlayUpClass } from "./overlay-up.ts";
import { PlayItemContext, PlayUpwardContext } from "./play-upward.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import { playingVideo } from "./test-overlay.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The title 7 as the server answers it: a film, or an episode of a show. */
function titleAnswer(isEpisode: boolean): Record<string, unknown> {
  return {
    id: 7,
    kind: isEpisode ? "episode" : "film",
    name: "Film 3",
    identificationState: "identified",
    art: { posterSha256: "p".repeat(64) },
    extras: [],
    versions: [],
    year: 2019,
    genres: [
      { id: 1, name: "Drama" },
      { id: 2, name: "Mystery" },
      { id: 3, name: "Crime" },
    ],
    ...(isEpisode
      ? { episode: { seriesId: 5, seriesName: "Show 1", seasonNumber: 1, episodeNumber: 4 } }
      : {}),
  };
}

/**
 * The overlay over a playing video, on a stage filling the window (isFullScreen) or not, its Play
 * page playing the title 7 (title, as the server answers it; none read where undefined), the shell
 * drawing its bar under the page where isBarDrawn, which no Play page does (D913 §2).
 */
async function overlayOn(
  isFullScreen: boolean,
  title?: Record<string, unknown>,
  isBarDrawn = false,
): Promise<Mounted> {
  const videoRef = createRef<HTMLVideoElement>();
  Reflect.set(videoRef, "current", playingVideo());
  const send = (request: Request): Promise<Response> =>
    Promise.resolve(
      title !== undefined && new URL(request.url).pathname.endsWith("/items/7")
        ? Response.json(title)
        : new Response(null, { status: 404 }),
    );
  return await mount(
    withInputLayer(
      <NowPlayingBarDrawnContext value={isBarDrawn}>
        <PlayUpwardContext
          value={{
            crumbs: [{ label: "Film", to: { screen: "home" }, isIt: () => false }],
            here: "Playing",
          }}
        >
          <PlayItemContext value={title === undefined ? undefined : 7}>
            <div
              className={
                isFullScreen ? `film-player__stage ${fillsWindowClass}` : "film-player__stage"
              }
            >
              <PlayerOverlay
                videoRef={videoRef}
                readLinkKbps={() => undefined}
                failure={undefined}
              />
            </div>
          </PlayItemContext>
        </PlayUpwardContext>
      </NowPlayingBarDrawnContext>,
      testServices("token", "/play/4", send),
    ),
  );
}

// P9: full screen's way back names the film, its poster and two lines, the second the show and the
// episode's place, or a film's year and first two genres.
describe("full screen's way back names its film (D787, P9)", () => {
  for (const [kind, isEpisode, line] of [
    ["an episode", true, "Show 1 · S1 E4"],
    ["a film", false, "2019 · Drama, Mystery"],
  ] as const) {
    it(`draws ‹, the poster, the name and its second line, for ${kind}, marked for Up next`, async () => {
      mounted = await overlayOn(true, titleAnswer(isEpisode));
      await settleUntil(() => mounted?.container.querySelector(".player-back--film") !== null);
      const back = mounted.container.querySelector(".player-back--film")!;
      expect(back.classList.contains(overlayUpClass)).toBe(true);
      expect(back.querySelector(".player-back__poster")).not.toBeNull();
      expect(back.querySelector(".player-back__title")?.textContent).toBe("Film 3");
      expect(back.querySelector(".player-back__line")?.textContent).toBe(line);
      expect(mounted.container.querySelectorAll(".player-back")).toHaveLength(1);
    });
  }
});

// D793: full screen's way back in two, as the bar's (D789): a press on the poster and lines went
// back, not to the film's page (the owner, 2026-12-22).
describe("full screen's way back in two (D793)", () => {
  it("parts ‹, up to the page above, from the poster and lines, which open the title's page", async () => {
    mounted = await overlayOn(true, titleAnswer(false));
    await settleUntil(() => mounted?.container.querySelector(".player-back__info") !== null);
    const back = mounted.container.querySelector(".player-back__back");
    expect(back?.getAttribute("href")).toBe("/");
    expect(back?.querySelector(".player-back__poster")).toBeNull();
    const info = mounted.container.querySelector(".player-back__info");
    expect(info?.getAttribute("href")).toBe("/titles/7");
    expect(info?.querySelector(".player-back__poster")).not.toBeNull();
    // Up next hears a press on either and puts itself away (up-next-offer.ts).
    expect(back?.closest(`.${overlayUpClass}`)).not.toBeNull();
  });
});

// D787, P4, P6–P8, D913 §2: off a television the overlay's ← stands at its bottom, with the mark by
// which Up next hears a press on it to put itself away (up-next-offer.ts), in full screen and, no bar
// being drawn on a Play page, in a window too; none only where a bar under the page holds it.
describe("the overlay's way back on a computer (D787, P4, P6–P8, D913 §2)", () => {
  it("draws its ← and the pill in the bottom rows in full screen and in a window, marked for Up next, and neither where a bar is drawn under the page", async () => {
    for (const [isFullScreen, isBarDrawn, isDrawn] of [
      [true, false, true],
      [false, false, true],
      [true, true, true],
      [false, true, false],
    ] as const) {
      mounted = await overlayOn(isFullScreen, undefined, isBarDrawn);
      const ups = [...mounted.container.querySelectorAll(`.${overlayUpClass}`)];
      // Where in the bottom rows it stands is the page's measure, which happy-dom has none of: the
      // browser tests read it (player-overlay-layout.browser.test.tsx).
      expect(
        ups.map((up) => up.closest(".player-overlay__buttons, .player-overlay__scrub") !== null),
      ).toEqual(isDrawn ? [true] : []);
      expect(mounted.container.querySelector(".player-overlay .session-chip") !== null).toBe(
        isDrawn,
      );
      mounted.unmount();
      mounted = undefined;
    }
  });
});

/** A Fire TV's browser, which a television's player answers to. */
const silk =
  "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36";

// D792: a television's player is drawn as full screen is, its way back the film's, at the bottom,
// whether or not its stage fills the window; its top row holds no ← of its own.
describe("the overlay's way back on a television (D792)", () => {
  it("draws its ← in the bottom rows, its film named, and none in the top row", async () => {
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(silk);
    mounted = await overlayOn(false, titleAnswer(false));
    await settleUntil(
      () => mounted?.container.querySelector(".player-back__title")?.textContent === "Film 3",
    );
    const ups = [...mounted.container.querySelectorAll(`.${overlayUpClass}`)];
    expect(
      ups.map((up) => up.closest(".player-overlay__buttons, .player-overlay__scrub") !== null),
    ).toEqual([true]);
    expect(mounted.container.querySelectorAll(".player-back")).toHaveLength(1);
    expect(
      mounted.container.querySelector(".player-overlay__top .player-overlay__heading .player-back"),
    ).toBeNull();
    vi.restoreAllMocks();
  });
});
