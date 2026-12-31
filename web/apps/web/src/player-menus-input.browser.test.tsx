// SPDX-License-Identifier: MPL-2.0

// 🔊's Sound, 💬 Audio & subtitles and ⚙'s Quality driven as each device drives them (D538 §8, §10;
// R61; D774 §8; brief-common's browser tests): a mouse, a finger, the keyboard and a TV remote, on a phone upright and on its
// side, a computer's screen and a television's. Focus shows its ring and never lands on nothing.

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { tellOfferedRungs } from "@orpheum/player";
import type { RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { deviceDataCaps, limitedNetworkCapKbpsKey } from "./data-cap.ts";
import { startInput } from "./input-commands.ts";
import { PlayerMenusContext } from "./player-menus.tsx";
import type { PlayerMenusWays } from "./player-menus-hooks.ts";
import { forgetSoundOffsetSetInThisTab } from "./sound-delay.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { focusedName, isRingShown, tapOn } from "./test-parts.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";
import { IsAdminContext } from "./is-admin.ts";
import type { SoundRangeMode } from "./own-sound-keeping.ts";
import { HereMenus } from "./test-player-menus.tsx";

/** The screens the menus are driven on: a phone upright and on its side, a computer's, a television's. */
const screens = [
  { width: 360, height: 740 },
  { width: 740, height: 360 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
] as const;

/** What the menus' presses asked of the film: the audio tracks chosen, the boost's switch. */
interface Noted {
  readonly audio: number[];
  readonly boost: boolean[];
  /** The dynamic ranges chosen, where 🔊 offers them. */
  readonly ranges: SoundRangeMode[];
}

/** The page's ways: a file whose timing is in step, so 🔊 holds This file, an admin's. */
const ways: PlayerMenusWays = {
  fileId: 3,
  soundOffsetMs: 0,
  fileSoundOffsetMs: 0,
  onSubtitleFetched: () => undefined,
};

let mounted: Mounted | undefined;

beforeEach(() => {
  deviceDataCaps().choose(undefined); // no limit: Quality's list opens on Automatic
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.localStorage.removeItem(limitedNetworkCapKbpsKey);
});

/**
 * A film of two audio tracks and no subtitles, so 🔊 holds its Sound rows and ⚙ Quality; the device's
 * dynamic ranges too where hasRanges, at Full range.
 */
function tracksNoting(noted: Noted, hasRanges: boolean): PlayerTracks {
  const soundRangeMode = {
    current: "full",
    choose: (mode: SoundRangeMode) => {
      noted.ranges.push(mode);
    },
    problem: undefined,
  } as const;
  return {
    ...(hasRanges ? { soundRangeMode } : {}),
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
      tracks: [
        { streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" },
        { streamId: 81, audioTrackIndex: 1, language: "fr", kind: "plain" },
      ],
      chosenStreamId: 80,
      choose: (track) => {
        noted.audio.push(track.streamId);
      },
      problem: undefined,
    },
    level: { levelling: { isMeasured: true, gainDb: -2 }, carriedGainDb: 0 },
    boost: {
      isOn: false,
      switchTo: (isOn) => {
        noted.boost.push(isOn);
      },
      problem: undefined,
    },
  };
}

/** A video on the core's default rungs, told as hls.js tells them once it reads the master playlist. */
function videoOnTheLadder(): RefObject<HTMLVideoElement | null> {
  const video = document.createElement("video");
  const levels = [400, 700, 1200, 2000, 3000, 6000].map((kbps) => ({
    bitrate: kbps * 1500,
    averageBitrate: (kbps + 96) * 1000,
    uri: `q${String(kbps)}k/stream.m3u8`,
  }));
  let parsed: (() => void) | undefined = undefined;
  tellOfferedRungs({ levels, on: (_, listener) => (parsed = listener) }, video);
  (parsed as (() => void) | undefined)?.();
  return { current: video };
}

/** Draws 🔊, 💬 and ⚙ at the screen's bottom right, as the overlay's row ends there. */
async function drawnOn(screen: (typeof screens)[number], hasRanges = false): Promise<Noted> {
  await page.viewport(screen.width, screen.height);
  forgetSoundOffsetSetInThisTab();
  const noted: Noted = { audio: [], boost: [], ranges: [] };
  mounted = await mount(
    withInputLayer(
      <div style={{ position: "fixed", right: "16px", bottom: "16px", display: "flex" }}>
        <IsAdminContext value>
          <PlayerTracksContext value={tracksNoting(noted, hasRanges)}>
            <PlayerMenusContext value={ways}>
              <HereMenus
                videoRef={videoOnTheLadder()}
                shown={["sound", "audio", "more"]}
                onOpenChange={() => undefined}
              />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </IsAdminContext>
      </div>,
    ),
  );
  return noted;
}

/** The overlay's buttons that open a menu: 🔊, 💬 and ⚙. */
type Opener = "Sound" | "Audio & subtitles" | "Settings";

/** The overlay's button that opens the menu named name. */
function opener(name: Opener): HTMLElement {
  return page.getByRole("button", { name, exact: true }).element() as HTMLElement;
}

/** The open menu's row whose text starts with text: its button. */
function row(text: string): HTMLElement {
  const found = [
    ...document.querySelectorAll<HTMLElement>("dialog[open] [role='button'], dialog[open] button"),
  ].find((each) => each.checkVisibility() && each.textContent.startsWith(text));
  if (found === undefined) {
    throw new Error(`no row starting ${text} in the open menu`);
  }
  return found;
}

/** Data saver's pop-up, open (the owner, 2026-12-21). */
function dataSaver(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('dialog[open][aria-label="Data saver"]');
}

/** Data saver's choice whose words start with text: its row, whose press chooses it. */
function choice(text: string): HTMLElement {
  const found = [...(dataSaver()?.querySelectorAll<HTMLElement>("label") ?? [])].find((each) =>
    each.textContent.startsWith(text),
  );
  if (found === undefined) {
    throw new Error(`no choice ${text} in Data saver`);
  }
  return found;
}

/** The words of Data saver's choice that has focus, its radio's row's. */
function focusedChoice(): string | undefined {
  const focused = document.activeElement;
  return focused instanceof HTMLInputElement && focused.type === "radio"
    ? (focused.closest("label")?.textContent ?? undefined)
    : undefined;
}

/** Moves focus by move, within a few, until it is on one of Data saver's choices. */
async function focusChoice(move: () => Promise<void>): Promise<void> {
  for (let tries = 0; tries < 4 && focusedChoice() === undefined; tries += 1) {
    await move();
  }
}

/** Whether the open menu, the last opened, lies wholly on the screen. */
function isMenuOnScreen(): boolean {
  const box = [...document.querySelectorAll("dialog[open]")].at(-1)?.getBoundingClientRect();
  return (
    box !== undefined &&
    box.left >= 0 &&
    box.top >= 0 &&
    box.right <= window.innerWidth + 1 &&
    box.bottom <= window.innerHeight + 1
  );
}

/** The person's quality for limited networks this device keeps, in kb/s, none where no limit is (D769). */
function capsKept(): number[] {
  const kept = window.localStorage.getItem(limitedNetworkCapKbpsKey);
  return kept === null || kept === "none" ? [] : [Number(kept)];
}

/** Waits for the menu to close, and for focus to be back on its opener. */
async function closedOnto(name: Opener): Promise<void> {
  await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
  await expect.poll(() => document.activeElement).toBe(opener(name));
}

describe("🔊's Sound, ⚙'s Data saver and 💬, driven by each device (D538, R61, D774 §8, D782 §1)", () => {
  for (const screen of screens) {
    const at = `${String(screen.width)}×${String(screen.height)}`;

    it(`chooses a Data saver quality and an audio track by mouse at ${at}`, async () => {
      const noted = await drawnOn(screen);
      await userEvent.click(opener("Settings"));
      await userEvent.click(row("Data saver: Off"));
      await expect.poll(() => dataSaver()).not.toBeNull();
      await expect.poll(() => isMenuOnScreen()).toBe(true);
      await userEvent.click(choice("0.6 GB per hour"));
      await expect.poll(() => capsKept()).toEqual([1296]);
      await userEvent.click(row("Done"));
      await closedOnto("Settings");
      await userEvent.click(opener("Audio & subtitles"));
      expect(isMenuOnScreen()).toBe(true);
      await userEvent.click(row("Sound track: English"));
      await userEvent.click(row("French"));
      expect(noted.audio).toEqual([81]);
    });

    it(`chooses a Data saver quality and switches the boost by touch at ${at}`, async () => {
      const noted = await drawnOn(screen);
      tapOn(opener("Settings"));
      await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
      tapOn(row("Data saver: Off"));
      await expect.poll(() => dataSaver()).not.toBeNull();
      tapOn(choice("2.7 GB per hour"));
      await expect.poll(() => capsKept()).toEqual([6096]);
      tapOn(row("Done"));
      await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
      tapOn(opener("Sound"));
      await expect
        .poll(() => page.getByRole("switch", { name: /^Dialogue boost/u }).query())
        .not.toBeNull();
      expect(isMenuOnScreen()).toBe(true);
      const boost = page.getByRole("switch", { name: /^Dialogue boost/u }).element();
      tapOn(boost);
      expect(noted.boost).toEqual([true]);
    });

    it(`walks ⁝'s Data saver by the keyboard's Tab, Space, arrows and Escape at ${at}`, async () => {
      await drawnOn(screen);
      opener("Audio & subtitles").focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(opener("Settings"));
      expect(isRingShown()).toBe(true);
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => focusedName()).toBe("Data saver: Off");
      expect(isRingShown()).toBe(true);
      await userEvent.keyboard(" ");
      await expect.poll(() => dataSaver()?.contains(document.activeElement)).toBe(true);
      expect(isRingShown()).toBe(true);
      await focusChoice(() => userEvent.tab());
      expect(focusedChoice()).toBe("Automatic");
      await userEvent.keyboard("{ArrowDown}");
      expect(focusedChoice()).toBe("2.7 GB per hour");
      // An arrow moves focus among the choices, as among any controls; Space chooses.
      expect(capsKept()).toEqual([]);
      await userEvent.keyboard(" ");
      await expect.poll(() => capsKept()).toEqual([6096]);
      expect(isRingShown()).toBe(true);
      await userEvent.keyboard("{Escape}");
      await closedOnto("Settings");
      expect(isRingShown()).toBe(true);
    });

    it(`walks ⁝'s Data saver by a remote's arrows and OK at ${at}`, async () => {
      await drawnOn(screen);
      const input = startInput({ goBack: () => false });
      try {
        opener("Settings").focus();
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => focusedName()).toBe("Data saver: Off");
        expect(isRingShown()).toBe(true);
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => dataSaver()?.contains(document.activeElement)).toBe(true);
        expect(isRingShown()).toBe(true);
        await focusChoice(() => userEvent.keyboard("{ArrowDown}"));
        expect(focusedChoice()).toBe("Automatic");
        await userEvent.keyboard("{ArrowDown}");
        await userEvent.keyboard("{ArrowDown}");
        expect(focusedChoice()).toBe("1.4 GB per hour");
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => capsKept()).toEqual([3096]);
        expect(isRingShown()).toBe(true);
      } finally {
        input.stop();
      }
    });

    it(`walks 🔊 by a remote's arrows and OK, each row one stop, at ${at}`, async () => {
      const noted = await drawnOn(screen);
      const input = startInput({ goBack: () => false });
      try {
        opener("Sound").focus();
        await userEvent.keyboard("{Enter}");
        // OK opens 🔊 on its first row, the boost's, where it holds no volume (D774 §8, §12).
        await expect.poll(() => document.activeElement?.getAttribute("role")).toBe("switch");
        expect(isRingShown()).toBe(true);
        await userEvent.keyboard("{Enter}");
        expect(noted.boost).toEqual([true]);
        const boost = document.activeElement?.closest("li");
        // Down out of the boost's row to This file's, the row below it.
        await userEvent.keyboard("{ArrowDown}");
        const file = document.activeElement?.closest("li");
        expect(file?.textContent).toContain("This file");
        expect(file).not.toBe(boost);
        expect(isRingShown()).toBe(true);
        expect(isMenuOnScreen()).toBe(true);
      } finally {
        input.stop();
      }
    });

    it(`chooses a dynamic range from 🔊's drop-down by a remote, its list closing and 🔊 staying open, at ${at}`, async () => {
      const noted = await drawnOn(screen, true);
      const input = startInput({ goBack: () => false });
      try {
        opener("Sound").focus();
        await userEvent.keyboard("{Enter}");
        await expect.poll(() => document.activeElement?.getAttribute("role")).toBe("switch");
        await userEvent.keyboard("{ArrowDown}");
        expect(focusedName()).toBe("Full range");
        await userEvent.keyboard("{Enter}");
        // Its list opens over 🔊 on the range now (D408 §3).
        await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(2);
        await expect.poll(() => focusedName()).toBe("Full range");
        expect(isRingShown()).toBe(true);
        expect(isMenuOnScreen()).toBe(true);
        await userEvent.keyboard("{ArrowDown}");
        await userEvent.keyboard("{Enter}");
        expect(noted.ranges).toEqual(["light"]);
        await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(1);
        await expect
          .poll(() => document.activeElement?.getAttribute("aria-haspopup"))
          .toBe("dialog");
        expect(document.activeElement?.closest("dialog")).not.toBeNull();
        await userEvent.keyboard("{Escape}");
        await closedOnto("Sound");
      } finally {
        input.stop();
      }
    });

    it(`chooses a dynamic range from 🔊's drop-down by touch, 🔊 staying open, at ${at}`, async () => {
      const noted = await drawnOn(screen, true);
      tapOn(opener("Sound"));
      await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
      tapOn(row("Full range"));
      await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(2);
      expect(isMenuOnScreen()).toBe(true);
      tapOn(row("Night mode"));
      expect(noted.ranges).toEqual(["night"]);
      await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(1);
    });
  }
});
