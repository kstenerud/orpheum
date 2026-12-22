// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useNotesTheBarPlays } from "./bar-plays.ts";
import { PlayIconLink } from "./play-button.tsx";
import type { PlayerSource } from "./playback-target.ts";
import { click, mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A source of the bar's, noting each press of its play or pause. */
function sourceNoting(
  pressed: string[],
  how: Pick<PlayerSource, "isPaused" | "canPlayPause">,
): PlayerSource {
  return {
    positionMs: 0,
    durationMs: 0,
    isReady: true,
    playOrPause: () => {
      pressed.push("playOrPause");
    },
    seekTo: () => undefined,
    ...how,
  };
}

/** The bar showing barsFileId by source, beside a page's ▶ of fileId. */
function BarAndPlay(props: {
  readonly barsFileId: number;
  readonly source: PlayerSource;
  readonly fileId: number;
}): JSX.Element {
  useNotesTheBarPlays(props.barsFileId, props.source);
  return <PlayIconLink film={{ fileId: props.fileId }} words="Play" />;
}

/** Presses the ▶ of fileId with the bar showing barsFileId by source; where the page went after. */
async function pressPlay(barsFileId: number, source: PlayerSource, fileId = 4): Promise<string> {
  const services = testServices();
  mounted = await mount(
    withServices(<BarAndPlay barsFileId={barsFileId} source={source} fileId={fileId} />, services),
  );
  await click(mounted.container.querySelector("a"));
  return services.navigation.route().screen;
}

// The owner, 2026-12-20: in a Watch Together session, the ▶ of the film on opened its player paused;
// "anyone pressing a ▶ button would expect it to start playing immediately".
describe("a page's ▶ of the film the bar shows", () => {
  it("plays it where it stands paused, as it opens its player", async () => {
    const pressed: string[] = [];
    const screen = await pressPlay(4, sourceNoting(pressed, { isPaused: true }));
    expect(pressed).toEqual(["playOrPause"]);
    expect(screen).toBe("play");
  });

  it("leaves it playing where it plays, and a film the bar does not show alone", async () => {
    const pressed: string[] = [];
    await pressPlay(4, sourceNoting(pressed, { isPaused: false }));
    mounted?.unmount();
    await pressPlay(8, sourceNoting(pressed, { isPaused: true }));
    expect(pressed).toEqual([]);
  });

  it("presses nothing for a guest whose link gives no play or pause", async () => {
    const pressed: string[] = [];
    await pressPlay(4, sourceNoting(pressed, { isPaused: true, canPlayPause: false }));
    expect(pressed).toEqual([]);
  });
});
