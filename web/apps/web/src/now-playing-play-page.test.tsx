// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// The owner's Chrome, 2026-12-31: on the Play page of a film whose start went unanswered, the bar
// showed the film before with its ×, which did nothing for the page; the player's one way out is
// its ‹ (D787 §4).

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { emptyDeviceFilm, putDeviceFilm } from "./device-film.ts";
import { NowPlayingPlace } from "./now-playing.tsx";
import { useFilmInTheBar } from "./play-way-back.ts";
import { resumes } from "./router.ts";
import { MeContext } from "./signed-in-me.ts";
import { sending, welcome } from "./test-castee.tsx";
import { buttonNamed, settleUntil, type Mounted } from "./test-dom.tsx";
import * as localDevices from "./test-local-devices.tsx";
import { placeBar } from "./test-now-playing.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  emptyDeviceFilm();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

const within = (): HTMLElement =>
  mounted?.container.querySelector<HTMLElement>(".now-playing") ?? document.createElement("div");

describe("the bar on a Play page (the owner's Chrome, 2026-12-31)", () => {
  it("draws no × and not the film before, the player's one way out being its ‹ (D787 §4)", async () => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    const title = {
      id: 10,
      kind: "film",
      name: "Metropolis",
      art: {},
      extras: null,
      identificationState: "identified",
      runtimeMs: 1_000_000,
      playCount: 1,
      versions: [{ id: 1, files: [{ id: 3, streams: null, resumePositionMs: 500_000 }] }],
    };
    const placed = await placeBar(
      <MeContext value={localDevices.signedIn}>
        <NowPlayingPlace form="rail" hasFilm={true} />
      </MeContext>,
      {
        ...localDevices.localDevicesAnswer([localDevices.fireTvPlaying(9)]),
        "GET /items/10": [200, title],
      },
    );
    mounted = placed.mounted;
    const playOfIdle = (): Element | null => within().querySelector(".now-playing__play");
    await settleUntil(() => playOfIdle() !== null);
    expect(buttonNamed(within(), "Close")).toBeDefined();
    act(() => {
      placed.services.navigation.go({ screen: "play", fileId: 5, start: resumes });
    });
    await settleUntil(() => playOfIdle() === null);
    expect(buttonNamed(within(), "Close")).toBeUndefined();
    expect(within().querySelector(".now-playing__title")).toBeNull();
  });

  /** The Play page of file 5, title 50, opened from Home, as a player hands the bar its way back. */
  function PlayPageOfFile5(): null {
    const crumbs = [{ label: "Home", to: { screen: "home" } as const, isIt: () => false }];
    useFilmInTheBar(
      { fileId: 5, itemId: 50 },
      { crumbs, here: "Another film" },
      { isPlayedHere: true },
    );
    return null;
  }

  it("draws a cast of another film without its controls there, the page's way back in their place (D897 §5)", async () => {
    const placed = await placeBar(
      <MeContext value={localDevices.signedIn}>
        <CastsKeptOnEveryPage />
        <NowPlayingPlace form="rail" hasFilm={true} />
      </MeContext>,
      {
        ...localDevices.localDevicesAnswer([localDevices.fireTvPlaying(9)]),
        "GET /items/50": [200, { id: 50, kind: "film", name: "Another film", art: {} }],
      },
      <PlayPageOfFile5 />,
    );
    mounted = placed.mounted;
    await placed.sockets.live.say({ type: "sending", sending });
    await placed.sockets.session.accept();
    await placed.sockets.session.say(welcome);
    const transport = (): Element | null => within().querySelector(".now-playing__transport");
    await settleUntil(() => transport() !== null);
    act(() => {
      placed.services.navigation.go({ screen: "play", fileId: 5, start: resumes });
    });
    await settleUntil(() => transport() === null);
    expect(buttonNamed(within(), "Play")).toBeUndefined();
    expect(buttonNamed(within(), "Close")).toBeUndefined();
    expect(within().querySelector(".player-back--film")).not.toBeNull();
  });
});
