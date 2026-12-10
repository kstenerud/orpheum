// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetFileSoundOffsetFailure } from "./file-sound-offset.tsx";
import { PlayerMenus, PlayerMenusContext, type PlayerMenusWays } from "./player-menus.tsx";
import { PlayerTracksProvider } from "./player-tracks.tsx";
import { forgetSoundOffsetSetInThisTab, soundOffsetKeptAfterMs } from "./sound-delay.tsx";
import { buttonNamed, fire, mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import type { SoundRange } from "./own-sound-keeping.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";
import { IsAdminContext } from "./is-admin.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  forgetSoundOffsetSetInThisTab();
  forgetFileSoundOffsetFailure();
  vi.useRealTimers();
});

const off = { isOn: false, switchTo: () => undefined, problem: undefined };

/** A film's tracks with one audio track and no subtitles. */
const tracks: PlayerTracks = {
  subtitles: {
    tracks: [],
    chosenTrackKey: undefined,
    choose: () => undefined,
    offsetMs: 0,
    shiftOffset: () => undefined,
    style: "automatic",
    chooseStyle: () => undefined,
    failure: undefined,
  },
  audio: {
    tracks: [{ streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" }],
    chosenStreamId: 80,
    choose: () => undefined,
    problem: undefined,
  },
  levelling: off,
  level: { levelling: { isMeasured: true, gainDb: 3 }, carriedGainDb: 0 },
  measuring: undefined,
  boost: undefined,
};

/** The ways of a playback of file 3, its own offset everyone's 0 and the person's ownMs. */
function waysOwning(ownMs: number | undefined): PlayerMenusWays {
  return {
    fileId: 3,
    soundOffsetMs: 0,
    fileSoundOffset: {
      everyonesMs: 0,
      soundOffsetMs: ownMs ?? 0,
      ...(ownMs === undefined ? {} : { ownMs }),
    },
    onSubtitleFetched: () => undefined,
  };
}

/** Draws the overlay's menus, the Sound menu open, as an admin or not, served routes. */
async function soundMenuOpen(
  ways: PlayerMenusWays,
  isAdmin: boolean,
  served: { readonly routes: Parameters<typeof servedBy>[0]; readonly heard: Heard[] },
): Promise<Mounted> {
  mounted = await mount(
    withServices(
      <IsAdminContext value={isAdmin}>
        <PlayerTracksContext value={tracks}>
          <PlayerMenusContext value={ways}>
            <PlayerMenus
              videoRef={createRef()}
              shown={["audio", "more"]}
              onOpenChange={() => undefined}
            />
          </PlayerMenusContext>
        </PlayerTracksContext>
      </IsAdminContext>,
      servedBy(served.routes, served.heard),
    ),
  );
  const opener = mounted.container.querySelector('[aria-label="Sound"]');
  await fire(opener, new MouseEvent("click", { bubbles: true }));
  return mounted;
}

function press(on: Mounted, name: string): void {
  const button = buttonNamed(on.container, name);
  if (button === undefined) {
    throw new Error(`no button ${name}`);
  }
  act(() => {
    button.click();
  });
}

/** The open menu's choice whose text is text, else undefined. */
function choiceNamed(on: Mounted, text: string): HTMLElement | undefined {
  return [...on.container.querySelectorAll<HTMLElement>('dialog .list-box [role="button"]')].find(
    (each) => each.textContent === text,
  );
}

describe("the Sound menu's timing (D537, D538 §8)", () => {
  it("shows This device and This file apart, and keeps a step of This file as the person's own", async () => {
    const heard: Heard[] = [];
    const on = await soundMenuOpen(waysOwning(undefined), false, {
      routes: { "PUT /files/3/preferences": [204, undefined] },
      heard,
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // Its heading names what it times (the owner, 2026-11-23), over This device and This file.
    expect(on.container.querySelector(".sound-menu__heading")?.textContent).toBe("Sound timing");
    press(on, "This file later");
    press(on, "This file later");
    expect(on.container.textContent).toContain("Sound plays 100 ms later in this file");
    expect(on.container.textContent).not.toContain("100 ms later on this device");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(soundOffsetKeptAfterMs);
    });
    expect(heard).toEqual([
      { methodAndPath: "PUT /files/3/preferences", body: { soundOffsetMs: 100 } },
    ]);
  });

  it("offers anyone but an admin Tell the admin, a report suggesting their own, where it is not everyone's", async () => {
    const on = await soundMenuOpen(waysOwning(-150), false, { routes: {}, heard: [] });
    expect(choiceNamed(on, "Make it everyone's")).toBeUndefined();
    await fire(choiceNamed(on, "Tell the admin"), new MouseEvent("click", { bubbles: true }));
    expect(on.container.textContent).toContain(
      "It suggests this file's sound play 150 ms earlier for everyone.",
    );
  });

  it("offers an admin Make it everyone's, which sets every person's to theirs and forgets their own", async () => {
    const heard: Heard[] = [];
    const on = await soundMenuOpen(waysOwning(200), true, {
      routes: {
        "PUT /files/3/sound-offset": [204, undefined],
        "PUT /files/3/preferences": [204, undefined],
      },
      heard,
    });
    expect(choiceNamed(on, "Tell the admin")).toBeUndefined();
    await fire(choiceNamed(on, "Make it everyone's"), new MouseEvent("click", { bubbles: true }));
    await act(async () => {
      await Promise.resolve();
    });
    // The server forgets the admin's own in the same request, the one a report's Apply to everyone
    // makes (D666): no second write of the person's preferences.
    expect(heard).toEqual([
      { methodAndPath: "PUT /files/3/sound-offset", body: { soundOffsetMs: 200 } },
    ]);
  });

  it("offers neither where the person's own is every person's", async () => {
    const on = await soundMenuOpen(waysOwning(undefined), true, { routes: {}, heard: [] });
    expect(choiceNamed(on, "Make it everyone's")).toBeUndefined();
    expect(choiceNamed(on, "Tell the admin")).toBeUndefined();
  });
});

/**
 * Draws the overlay's menus over a film's tracks held by the provider, the device's kept range
 * soundRange, the Sound menu open; onSoundRangeKept undefined where the page offers no range.
 */
async function rangeMenuOpen(
  soundRange: SoundRange,
  onSoundRangeKept: (() => void) | undefined,
  heard: Heard[],
): Promise<Mounted> {
  const decision = directDecision({ audioTracks: [tracks.audio.tracks[0]!] });
  mounted = await mount(
    withServices(
      <PlayerTracksProvider
        fileId={3}
        decision={{ ...decision, preferences: { ...decision.preferences, soundRange } }}
        videoRef={createRef()}
        level={tracks.level}
        onAudioChosen={() => undefined}
        boost={{ isInitiallyOn: false, onSwitched: () => undefined, isOffered: false }}
        onSoundRangeKept={onSoundRangeKept}
      >
        <PlayerMenusContext value={waysOwning(undefined)}>
          <PlayerMenus videoRef={createRef()} shown={["audio"]} onOpenChange={() => undefined} />
        </PlayerMenusContext>
      </PlayerTracksProvider>,
      servedBy({ "PUT /me/preferences": [204, undefined], "GET /files/3/waits": [200, {}] }, heard),
    ),
  );
  const opener = mounted.container.querySelector('[aria-label="Sound"]');
  await fire(opener, new MouseEvent("click", { bubbles: true }));
  return mounted;
}

/** The open menu's submenu entry saying text, its › mark aside, else undefined. */
function submenuNamed(on: Mounted, text: string): HTMLElement | undefined {
  return [...on.container.querySelectorAll<HTMLElement>("dialog .list-box__submenu-entry")].find(
    (each) => each.firstElementChild?.textContent === text,
  );
}

describe("the Sound menu's dynamic range (D336 §2, §5)", () => {
  it("keeps the range chosen for the device, then asks for the film again to make its sound at it", async () => {
    const heard: Heard[] = [];
    const kept = vi.fn();
    const on = await rangeMenuOpen("full", kept, heard);
    await fire(
      submenuNamed(on, "Dynamic range: Full range"),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(choiceNamed(on, "Light compression")).toBeDefined();
    await fire(choiceNamed(on, "Night mode"), new MouseEvent("click", { bubbles: true }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(heard).toContainEqual({
      methodAndPath: "PUT /me/preferences",
      body: { soundRange: "night" },
    });
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("starts at the device's kept range", async () => {
    const on = await rangeMenuOpen("light", vi.fn(), []);
    expect(submenuNamed(on, "Dynamic range: Light compression")).toBeDefined();
  });

  it("is not offered where the page asks for no film again at another range", async () => {
    const on = await rangeMenuOpen("full", undefined, []);
    expect(on.container.textContent).not.toContain("Dynamic range");
  });
});
