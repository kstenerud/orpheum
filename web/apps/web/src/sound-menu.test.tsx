// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetFileSoundOffsetFailure } from "./file-sound-offset.tsx";
import { PlayerMenusContext } from "./player-menus.tsx";
import type { PlayerMenusWays } from "./player-menus-hooks.ts";
import { PlayerTracksProvider } from "./player-tracks.tsx";
import { soundOffsetKeptAfterMs } from "./device-sound-offset-keeping.ts";
import { forgetSoundOffsetSetInThisTab } from "./sound-delay.tsx";
import { buttonNamed, fire, mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { soundRangeOpener, soundRangesOpened } from "./test-castee.tsx";
import { withServices } from "./test-services.tsx";
import type { SoundRangeMode } from "./own-sound-keeping.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";
import { IsAdminContext } from "./is-admin.ts";
import { HereMenus } from "./test-player-menus.tsx";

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
    fileSoundOffsetMs: 0,
    onSubtitleFetched: () => undefined,
  };
}

/** Draws the overlay's menus, 🔊 open where it is drawn, as an admin or not, served routes. */
async function soundMenuOpen(
  ways: PlayerMenusWays,
  isAdmin: boolean,
  served: { readonly routes: Parameters<typeof servedBy>[0]; readonly heard: Heard[] },
): Promise<Mounted> {
  return await soundOpened(await menusDrawn(ways, isAdmin, served));
}

/** Draws the overlay's menus, none open, as an admin or not, served routes. */
async function menusDrawn(
  ways: PlayerMenusWays,
  isAdmin: boolean,
  served: { readonly routes: Parameters<typeof servedBy>[0]; readonly heard: Heard[] },
): Promise<Mounted> {
  mounted = await mount(
    withServices(
      <IsAdminContext value={isAdmin}>
        <PlayerTracksContext value={tracks}>
          <PlayerMenusContext value={ways}>
            <HereMenus
              videoRef={createRef()}
              shown={["audio", "more", "sound"]}
              onOpenChange={() => undefined}
            />
          </PlayerMenusContext>
        </PlayerTracksContext>
      </IsAdminContext>,
      servedBy(served.routes, served.heard),
    ),
  );
  return mounted;
}

/** 🔊's button, where it is drawn (D774 §8). */
function soundOpener(on: Mounted): Element | null {
  return on.container.querySelector('[aria-haspopup][aria-label="Sound"]');
}

/** Opens 🔊 where it is drawn (D774 §8). */
async function soundOpened(on: Mounted): Promise<Mounted> {
  const opener = soundOpener(on);
  if (opener !== null) {
    await fire(opener, new MouseEvent("click", { bubbles: true }));
  }
  return on;
}

/** Opens ⚙ where it is drawn. */
async function settingsOpened(on: Mounted): Promise<void> {
  await fire(
    on.container.querySelector('[aria-haspopup][aria-label="Settings"]'),
    new MouseEvent("click", { bubbles: true }),
  );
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

/** The open menu's choice whose text is text, else undefined: not a drop-down's button showing it. */
function choiceNamed(on: Mounted, text: string): HTMLElement | undefined {
  const choices = 'dialog .list-box [role="button"]:not(.route-chooser__button)';
  return [...on.container.querySelectorAll<HTMLElement>(choices)].find(
    (each) => each.textContent === text,
  );
}

describe("🔊's Sound timing (D537, D754 §3, D774 §8; R61)", () => {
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

  it("is in 🔊 and not ⚙, and 🔊 with nothing in it for anyone but an admin is not drawn (D774 §8, §12)", async () => {
    const admin = await menusDrawn(waysOfFile3(), true, { routes: {}, heard: [] });
    await settingsOpened(admin);
    expect(admin.container.querySelector('dialog[aria-label="Settings"]')).not.toBeNull();
    expect(admin.container.querySelector(".sound-menu__heading")).toBeNull();
    expect(buttonNamed(admin.container, "This file later")).toBeUndefined();
    admin.unmount();
    const opened = await soundOpened(
      await menusDrawn(waysOfFile3(), true, { routes: {}, heard: [] }),
    );
    expect(buttonNamed(opened.container, "This file later")).toBeDefined();
    opened.unmount();
    const anyone = await soundMenuOpen(waysOfFile3(), false, { routes: {}, heard: [] });
    expect(soundOpener(anyone)).toBeNull();
  });
});

/**
 * Draws the overlay's menus over a film's tracks held by the provider, the device's kept range
 * soundRangeMode, 🔊 open where it is drawn; onSoundRangeModeKept undefined where the page offers no range.
 */
async function rangeMenuOpen(
  soundRangeMode: SoundRangeMode,
  onSoundRangeModeKept: (() => void) | undefined,
  heard: Heard[],
): Promise<Mounted> {
  const decision = directDecision({ audioTracks: [tracks.audio.tracks[0]!] });
  mounted = await mount(
    withServices(
      <PlayerTracksProvider
        fileId={3}
        decision={{ ...decision, preferences: { ...decision.preferences, soundRangeMode } }}
        videoRef={createRef()}
        level={tracks.level}
        onAudioChosen={() => undefined}
        boost={{ isInitiallyOn: false, onSwitched: () => undefined, isOffered: false }}
        onSoundRangeModeKept={onSoundRangeModeKept}
      >
        <PlayerMenusContext value={waysOfFile3()}>
          <HereMenus
            videoRef={createRef()}
            shown={["more", "sound"]}
            onOpenChange={() => undefined}
          />
        </PlayerMenusContext>
      </PlayerTracksProvider>,
      servedBy({ "PUT /me/preferences": [204, undefined], "GET /files/3/waits": [200, {}] }, heard),
    ),
  );
  const on = await soundOpened(mounted);
  await soundRangesOpened(on.container);
  return on;
}

describe("🔊's dynamic range (D336 §2, §5, D774 §8; R61)", () => {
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
      body: { soundRangeMode: "night" },
    });
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("starts at the device's kept range", async () => {
    const on = await rangeMenuOpen("light", vi.fn(), []);
    expect(choiceNamed(on, "Light compression")?.getAttribute("aria-current")).toBe("true");
    expect(on.container.querySelectorAll('dialog [aria-current="true"]')).toHaveLength(1);
  });

  it("is a drop-down beside its name showing the range now, a choice closing its list and leaving 🔊 open (the owner, 2026-12-22)", async () => {
    const on = await rangeMenuOpen("full", vi.fn(), []);
    const opener = soundRangeOpener(on.container);
    expect(opener?.textContent).toBe("Full range");
    expect(on.container.querySelector(".route-chooser__field")?.textContent).toBe("Dynamic range");
    await fire(choiceNamed(on, "Night mode"), new MouseEvent("click", { bubbles: true }));
    expect(soundOpener(on)?.getAttribute("aria-expanded")).toBe("true");
    expect(soundRangeOpener(on.container)?.getAttribute("aria-expanded")).toBe("false");
    expect(soundRangeOpener(on.container)?.textContent).toBe("Night mode");
  });

  it("is not offered where the page asks for no film again at another range", async () => {
    const on = await rangeMenuOpen("full", undefined, []);
    expect(on.container.textContent).not.toContain("Dynamic range");
  });
});
