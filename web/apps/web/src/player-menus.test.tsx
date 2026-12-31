// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef, type RefObject } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { PlayerSound } from "./playback-target.ts";
import { PlayerDebugTools, PlayerMenus, PlayerMenusContext } from "./player-menus.tsx";
import { DebugToolsContext } from "./debug-tools-hooks.ts";
import { ForTestersContext } from "./for-testers.tsx";
import { IsGuestContext } from "./play-guest.ts";
import {
  debugPanelIf,
  bodyField,
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";

import { withServices } from "./test-services.tsx";
import {
  type Chosen,
  tracksNoting,
  ways,
  everyMenu,
  drawnMenus,
  opened,
  places,
  openedSubmenu,
  choosing,
} from "./test-player-menus.tsx";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The overlay's menus over tracks, the drawing this file's afterEach unmounts. */
async function drawn(tracks: PlayerTracks, told: boolean[] = []): Promise<Mounted> {
  mounted = await drawnMenus(tracks, told);
  return mounted;
}

describe("the overlay's menus (D407 §8)", () => {
  it("reports a problem from ⁝ with where the film stands, taken as it was chosen (D524 §2)", async () => {
    const heard: Heard[] = [];
    const video = document.createElement("video");
    video.currentTime = 42;
    const videoRef: RefObject<HTMLVideoElement | null> = { current: video };
    mounted = await mount(
      withServices(
        <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
          <PlayerMenusContext value={ways}>
            <PlayerMenus videoRef={videoRef} shown={everyMenu} onOpenChange={() => undefined} />
          </PlayerMenusContext>
        </PlayerTracksContext>,
        servedBy({ "POST /problem-reports": [201, { id: 1 }] }, heard),
      ),
    );
    await opened(mounted, "Settings");
    await choosing(mounted, "Report a problem");
    video.currentTime = 50;
    const dialog = mounted.container.querySelector('dialog[aria-label="Report a problem"]');
    await enter(dialog?.querySelector("textarea"), "the picture froze");
    await click(buttonWithText(mounted.container, "Send"));
    const sent = heard.find((each) => each.methodAndPath === "POST /problem-reports");
    expect(bodyField(sent!, "playback")).toEqual({
      fileId: 3,
      positionMs: 42_000,
      quality: "",
      state: "paused",
    });
  });

  // The menu spec of D538 (the owner, 2026-11-23): the tracks a submenu named by the one current,
  // Find subtitles last; R61: the audio tracks first, the timing only while a subtitle is on.
  it("lists Sound track, then Off and the subtitle tracks in Subtitles' submenu, then Find subtitles, no timing while none is on, and chooses one (R61)", async () => {
    const chosen: Chosen = { subtitles: [], audio: [] };
    const on = await drawn(tracksNoting(chosen));
    await opened(on, "Audio & subtitles");
    expect(places(on)).toEqual(["Sound track: English›", "Subtitles: Off›", "Find subtitles…"]);
    expect(on.container.querySelector("dialog .stepper")).toBeNull();
    await openedSubmenu(on, "Subtitles: Off");
    expect(places(on)).toEqual(["‹Subtitles", "Off", "English", "French"]);
    await choosing(on, "French");
    expect(chosen.subtitles).toEqual(["s7"]);
    expect(on.container.querySelector("dialog")).toBeNull();
  });

  it("lists the audio tracks in 💬's Sound track, and chooses one (D538 §8, R61)", async () => {
    const chosen: Chosen = { subtitles: [], audio: [] };
    const on = await drawn(tracksNoting(chosen));
    await opened(on, "Audio & subtitles");
    await openedSubmenu(on, "Sound track");
    expect(places(on)).toEqual(["‹Sound track", "English", "French"]);
    await choosing(on, "French");
    expect(chosen.audio).toEqual([81]);
  });

  it("holds the sound in 🔊, not ⚙: the boost, no levelling, always on, and no device timing, This device's (R61, R62, D754 §2, D774 §8)", async () => {
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    const boost = { isOn: true, switchTo: () => undefined, problem: undefined };
    const on = await drawn({ ...tracks, boost });
    await opened(on, "Settings");
    expect(places(on).join(" ")).not.toContain("Sound");
    on.unmount();
    const again = await drawn({ ...tracks, boost });
    await opened(again, "Sound");
    const shown = places(again);
    expect(shown).toEqual(["Dialogue boost"]);
    expect(shown.join(" ")).not.toContain("This device");
    expect(shown.join(" ")).not.toContain("Level");
  });

  // The owner, 2026-11-23: the subtitles' timing moved from ⚙ to Subtitles.
  it("holds the rest under ⚙: For testers, then Report a problem last, no Start over nor any sound or subtitle setting (D754 §7)", async () => {
    mounted = await mount(
      withServices(
        <ForTestersContext value={document.createElement("div")}>
          <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
            <PlayerMenusContext value={ways}>
              <PlayerMenus
                videoRef={createRef()}
                shown={everyMenu}
                onOpenChange={() => undefined}
              />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </ForTestersContext>,
      ),
    );
    const on = mounted;
    await opened(on, "Settings");
    expect(places(on)).toEqual(["For testers", "Report a problem"]);
    const shown = places(on).join(" | ");
    expect(shown).not.toContain("Start over");
    expect(shown).not.toContain("Subtitle timing");
    expect(on.container.querySelector("dialog .stepper")).toBeNull();
    expect(shown).not.toContain("Level");
    expect(shown).not.toContain("This device");
  });

  it("shows a guest ⚙ too (D754 §6)", async () => {
    mounted = await mount(
      withServices(
        <IsGuestContext value>
          <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
            <PlayerMenusContext value={ways}>
              <PlayerMenus
                videoRef={createRef()}
                shown={everyMenu}
                onOpenChange={() => undefined}
              />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </IsGuestContext>,
      ),
    );
    await opened(mounted, "Settings");
    expect(places(mounted).at(-1)).toBe("Report a problem");
  });

  it("says in the Debug drawer, not ⁝, how the film plays here, read-only: as it is or converted, quality and link (D444, R72)", async () => {
    const panel = debugPanelIf(true);
    mounted = await mount(
      withServices(
        <DebugToolsContext value={panel}>
          <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
            <PlayerMenusContext
              value={{ ...ways, playback: { delivery: "converted", qualityKbps: 4200 } }}
            >
              <PlayerMenus
                videoRef={createRef()}
                shown={everyMenu}
                onOpenChange={() => undefined}
              />
              <PlayerDebugTools />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </DebugToolsContext>,
      ),
    );
    expect(panel?.textContent).toContain("Converted 4.2 Mb/s");
    await opened(mounted, "Settings");
    expect(places(mounted).join(" ")).not.toContain("Converted 4.2 Mb/s");
  });

  it("tells the overlay a menu is open, and Find subtitles' dialog after it, until it closes", async () => {
    const told: boolean[] = [];
    const on = await drawn(tracksNoting({ subtitles: [], audio: [] }), told);
    await opened(on, "Audio & subtitles");
    await choosing(on, "Find subtitles…");
    expect(on.container.querySelector("dialog .subtitle-search")).not.toBeNull();
    expect(told.at(-1)).toBe(true);
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(on.container.querySelector("dialog")).toBeNull();
    expect(told).toEqual([false, true, false]);
  });

  it("names Sound track by the first audio track where none is chosen, as the playback plays it", async () => {
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    const on = await drawn({ ...tracks, audio: { ...tracks.audio, chosenStreamId: undefined } });
    await opened(on, "Audio & subtitles");
    expect(places(on)[0]).toBe("Sound track: English›");
  });

  // R61: Sound track and Subtitles are one menu, 💬 Audio & subtitles, each choice named in it.
  it("names 💬 Audio & subtitles, its choices named in its menu, no Sound menu apart (R61)", async () => {
    const on = await drawn(tracksNoting({ subtitles: [], audio: [] }));
    const names = [...document.querySelectorAll("[aria-haspopup]")].map((button) =>
      button.getAttribute("aria-label"),
    );
    expect(names).toEqual(["Audio & subtitles", "Settings"]);
    await opened(on, "Audio & subtitles");
    expect(places(on).slice(0, 2)).toEqual(["Sound track: English›", "Subtitles: Off›"]);
  });

  // The owner, 2026-11-04: each opens on its current value.
  it("opens 💬's Subtitles and Sound track each on its current choice", async () => {
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    const chosen = {
      ...tracks,
      subtitles: { ...tracks.subtitles, chosenTrackKey: "s5" },
      audio: { ...tracks.audio, chosenStreamId: 81 },
    };
    const subtitles = await drawn(chosen);
    await opened(subtitles, "Audio & subtitles");
    await openedSubmenu(subtitles, "Subtitles: English");
    expect(document.activeElement?.textContent).toBe("English");
    expect(document.activeElement?.getAttribute("aria-current")).toBe("true");
    subtitles.unmount();
    const audio = await drawn(chosen);
    await opened(audio, "Audio & subtitles");
    await openedSubmenu(audio, "Sound track");
    expect(document.activeElement?.textContent).toBe("French");
    expect(document.activeElement?.getAttribute("aria-current")).toBe("true");
  });

  // The owner, 2026-11-23: the subtitles' timing is Subtitles', a stepper that keeps the menu open;
  // R61: 0.1 s steps, and Reset.
  it("steps the subtitles' timing in 💬 while a subtitle is on, by 0.1 s, the menu open for the next step, and Reset puts it in step (R61)", async () => {
    const steps: number[] = [];
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    const on = await drawn({
      ...tracks,
      subtitles: {
        ...tracks.subtitles,
        chosenTrackKey: "s5",
        offsetMs: 300,
        shiftOffset: (stepMs) => {
          steps.push(stepMs);
        },
      },
    });
    await opened(on, "Audio & subtitles");
    const later = on.container.querySelector<HTMLElement>(
      'dialog .stepper :is(button, [role=button])[aria-label="Subtitles later"]',
    );
    await fire(later, new MouseEvent("click", { bubbles: true }));
    await fire(later, new MouseEvent("click", { bubbles: true }));
    expect(steps).toEqual([100, 100]);
    expect(on.container.querySelector("dialog")).not.toBeNull();
    await click(buttonWithText(on.container, "Reset subtitle timing"));
    expect(steps).toEqual([100, 100, -300]);
    expect(on.container.querySelector("dialog")).not.toBeNull();
  });

  // The owner, 2026-11-23: "Any button that would have nothing in its submenu should not display at
  // all": with one sound track, no subtitle track and no Find, 💬 holds nothing to choose.
  it("draws no 💬 with one sound track, no subtitle track and no Find subtitles, and draws it with a second sound track", async () => {
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    const noSubtitles = { ...tracks.subtitles, tracks: [] };
    const oneSound = { ...tracks.audio, tracks: tracks.audio.tracks.slice(0, 1) };
    mounted = await mount(
      withServices(
        <PlayerTracksContext value={{ ...tracks, subtitles: noSubtitles, audio: oneSound }}>
          <PlayerMenus videoRef={createRef()} shown={everyMenu} onOpenChange={() => undefined} />
        </PlayerTracksContext>,
      ),
    );
    expect(openerNamed("Audio & subtitles")).toBeUndefined();
    mounted.unmount();
    mounted = await mount(
      withServices(
        <PlayerTracksContext value={{ ...tracks, subtitles: noSubtitles }}>
          <PlayerMenus videoRef={createRef()} shown={everyMenu} onOpenChange={() => undefined} />
        </PlayerTracksContext>,
      ),
    );
    expect(openerNamed("Audio & subtitles")).toBeDefined();
  });

  it("lists no subtitle track with no key in 💬's Subtitles, nor draws 💬 for one alone, as a remote's list leaves it out (D903 §2)", async () => {
    const chosen: Chosen = { subtitles: [], audio: [] };
    const tracks = tracksNoting(chosen);
    const [english] = tracks.subtitles.tracks;
    const keyless = { ...english!, streamId: 0, language: "de" };
    const on = await drawn({
      ...tracks,
      subtitles: { ...tracks.subtitles, tracks: [...tracks.subtitles.tracks, keyless] },
    });
    await opened(on, "Audio & subtitles");
    await openedSubmenu(on, "Subtitles: Off");
    expect(places(on)).toEqual(["‹Subtitles", "Off", "English", "French"]);
    on.unmount();
    const oneSound = { ...tracks.audio, tracks: tracks.audio.tracks.slice(0, 1) };
    mounted = await mount(
      withServices(
        <PlayerTracksContext
          value={{
            ...tracks,
            subtitles: { ...tracks.subtitles, tracks: [keyless] },
            audio: oneSound,
          }}
        >
          <PlayerMenus videoRef={createRef()} shown={everyMenu} onOpenChange={() => undefined} />
        </PlayerTracksContext>,
      ),
    );
    expect(openerNamed("Audio & subtitles")).toBeUndefined();
  });

  it("draws nothing without the film's tracks", async () => {
    mounted = await mount(
      withServices(
        <PlayerMenus videoRef={createRef()} shown={everyMenu} onOpenChange={() => undefined} />,
      ),
    );
    expect(mounted.container.querySelector("button")).toBeNull();
  });
});

/** The film's sound as a test holds it: volume and mute, each setting noted in set. */
function soundNoting(set: (number | boolean)[]): PlayerSound {
  return {
    volume: 0.4,
    isMuted: false,
    canSetVolume: true,
    setVolume: (volume) => {
      set.push(volume);
    },
    setMuted: (isMuted) => {
      set.push(isMuted);
    },
  };
}

/** The menu opener whose name starts with name, if one is drawn. */
function openerNamed(name: string): Element | undefined {
  return [...(mounted?.container.querySelectorAll("[aria-haspopup]") ?? [])].find(
    (button) => button.getAttribute("aria-label")?.startsWith(name) === true,
  );
}

describe("🔊 (D407 §10, Q11, D774 §8, §12)", () => {
  it("opens the volume across and mute, first of the menus, without the film's tracks too", async () => {
    const set: (number | boolean)[] = [];
    const told: boolean[] = [];
    const on = await mount(
      withServices(
        <PlayerMenus
          videoRef={createRef()}
          shown={["volume", ...everyMenu]}
          sound={soundNoting(set)}
          onOpenChange={(isOpen) => told.push(isOpen)}
        />,
      ),
    );
    mounted = on;
    expect(on.container.querySelectorAll("[aria-haspopup]")).toHaveLength(1);
    await opened(on, "Sound");
    const range = on.container.querySelector<HTMLInputElement>("dialog input[type=range]");
    expect(range?.value).toBe("40");
    expect(
      on.container.querySelector("dialog :is(button, [role=button])[aria-label='Mute']"),
    ).not.toBeNull();
    expect(told.at(-1)).toBe(true);
  });

  it("opens on a press alone, never on a hover, its slider a stop of its own", async () => {
    const told: boolean[] = [];
    const on = await mount(
      withServices(
        <PlayerMenus
          videoRef={createRef()}
          shown={["volume"]}
          sound={soundNoting([])}
          onOpenChange={(isOpen) => told.push(isOpen)}
        />,
      ),
    );
    mounted = on;
    const opener = openerNamed("Sound");
    for (const type of ["pointerenter", "pointerover", "mouseover", "mouseenter"]) {
      await fire(opener, new MouseEvent(type, { bubbles: true }));
    }
    expect(on.container.querySelector("dialog[open]")).toBeNull();
    expect(told).not.toContain(true);
    await opened(on, "Sound");
    expect(on.container.querySelector("dialog[open]")).not.toBeNull();
    expect(on.container.querySelector<HTMLInputElement>("dialog input[type=range]")?.tabIndex).toBe(
      0,
    );
  });

  it("draws 🔊 before 💬 where the overlay shows the volume, and not where nothing in it applies", async () => {
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    mounted = await mount(
      withServices(
        <PlayerTracksContext value={tracks}>
          <PlayerMenus
            videoRef={createRef()}
            shown={["volume", ...everyMenu]}
            sound={soundNoting([])}
            onOpenChange={() => undefined}
          />
        </PlayerTracksContext>,
      ),
    );
    const names = [...mounted.container.querySelectorAll("[aria-haspopup]")].map((button) =>
      button.getAttribute("aria-label"),
    );
    expect(names[0]).toBe("Sound");
    expect(names[1]).toMatch(/^Audio/u);
    mounted.unmount();
    await drawn(tracks);
    expect(openerNamed("Sound")).toBeUndefined();
  });

  it("holds the Sound rows alone where the overlay shows no volume, as on a television or a touch screen", async () => {
    const tracks = tracksNoting({ subtitles: [], audio: [] });
    const boost = { isOn: false, switchTo: () => undefined, problem: undefined };
    const on = await drawn({ ...tracks, boost });
    await opened(on, "Sound");
    expect(on.container.querySelector("dialog input[type=range]")).toBeNull();
    expect(places(on)).toEqual(["Dialogue boost"]);
  });
});
