// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetFileSoundOffsetFailure } from "./file-sound-offset.tsx";
import { PlayerMenus, PlayerMenusContext, type PlayerMenusWays } from "./player-menus.tsx";
import { PlayerTracksProvider } from "./player-tracks.tsx";
import { soundOffsetKeptAfterMs } from "./device-sound-offset-keeping.ts";
import { forgetSoundOffsetSetInThisTab } from "./sound-delay.tsx";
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
  level: { levelling: { isMeasured: true, gainDb: 3 }, carriedGainDb: 0 },
  boost: undefined,
};

/** The ways of a playback of file 3, its offset everyone's 0. */
function waysOfFile3(): PlayerMenusWays {
  return {
    fileId: 3,
    soundOffsetMs: 0,
    fileSoundOffset: { soundOffsetMs: 0 },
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
  return await soundOpened(mounted);
}

/** Opens ⚙ › Sound (R61). */
async function soundOpened(on: Mounted): Promise<Mounted> {
  const opener = on.container.querySelector('[aria-label="Settings"]');
  await fire(opener, new MouseEvent("click", { bubbles: true }));
  const sound = [...on.container.querySelectorAll("dialog .list-box__submenu-entry")].find((each) =>
    each.textContent.startsWith("Sound:"),
  );
  if (sound !== undefined) {
    await fire(sound, new MouseEvent("click", { bubbles: true }));
  }
  return on;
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

describe("⚙ › Sound's timing (D537, D754 §3; R61)", () => {
  it("shows an admin This device and This file apart, and keeps a step of This file as everyone's", async () => {
    const heard: Heard[] = [];
    const on = await soundMenuOpen(waysOfFile3(), true, {
      routes: { "PUT /files/3/sound-offset": [204, undefined] },
      heard,
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    expect(on.container.querySelector(".sound-menu__heading")?.textContent).toBe("Sound timing");
    press(on, "This file later");
    press(on, "This file later");
    expect(on.container.textContent).toContain("Sound plays 100 ms later in this file");
    expect(on.container.textContent).not.toContain("100 ms later on this device");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(soundOffsetKeptAfterMs);
    });
    expect(heard).toEqual([
      { methodAndPath: "PUT /files/3/sound-offset", body: { soundOffsetMs: 100 } },
    ]);
  });

  it("shows anyone but an admin no file timing, nor a way to keep their own", async () => {
    const on = await soundMenuOpen(waysOfFile3(), false, { routes: {}, heard: [] });
    expect(buttonNamed(on.container, "This file later")).toBeUndefined();
    expect(choiceNamed(on, "Tell the admin")).toBeUndefined();
    expect(choiceNamed(on, "Make it everyone's")).toBeUndefined();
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
        <PlayerMenusContext value={waysOfFile3()}>
          <PlayerMenus videoRef={createRef()} shown={["more"]} onOpenChange={() => undefined} />
        </PlayerMenusContext>
      </PlayerTracksProvider>,
      servedBy({ "PUT /me/preferences": [204, undefined], "GET /files/3/waits": [200, {}] }, heard),
    ),
  );
  return await soundOpened(mounted);
}

describe("⚙ › Sound's dynamic range (D336 §2, §5; R61)", () => {
  it("keeps the range chosen for the device, then asks for the film again to make its sound at it", async () => {
    const heard: Heard[] = [];
    const kept = vi.fn();
    const on = await rangeMenuOpen("full", kept, heard);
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
    expect(choiceNamed(on, "Light compression")?.getAttribute("aria-current")).toBe("true");
    expect(on.container.textContent).toContain("Sound: Light compression");
  });

  it("is not offered where the page asks for no film again at another range", async () => {
    const on = await rangeMenuOpen("full", undefined, []);
    expect(on.container.textContent).not.toContain("Dynamic range");
  });
});
