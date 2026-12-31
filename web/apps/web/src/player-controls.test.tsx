// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { SequenceMoves } from "./player-control.ts";
import "./i18n.ts";

import { act, createRef } from "react";
import { soundChangeCauseOf } from "@orpheum/sdk/sound-change-cause";
import { afterEach, describe, expect, it, vi } from "vitest";

import { controlSet, placeOf, rightsOf } from "./control-set.ts";
import type { PlayerSource } from "./playback-target.ts";
import { PlayerControls } from "./player-controls.tsx";
import { CommandRightsContext, useVideoTarget } from "./video-target.ts";
import { buttonNamed, click, mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** A source standing at positionMs of a ten-minute film, paused, its commands noted. */
function noted(positionMs: number): { readonly source: PlayerSource; readonly heard: string[] } {
  const heard: string[] = [];
  return {
    heard,
    source: {
      positionMs,
      durationMs: 600_000,
      isPaused: true,
      isReady: true,
      playOrPause: () => heard.push("playOrPause"),
      seekTo: (ms) => heard.push(`seekTo ${String(ms)}`),
    },
  };
}

/** The accessible names of the buttons in container, in order. */
function names(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll(":is(button, [role=button])")].map((each) =>
    each.getAttribute("aria-label"),
  );
}

describe("the player's bar (D369 §1)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("draws the controls it is given, in the bar's order, the timeline last", async () => {
    const { source } = noted(0);
    mounted = await mount(
      withServices(
        <PlayerControls
          source={source}
          controls={["fullScreen", "seekBack", "seekForward", "play"]}
          hasTimeline
        />,
      ),
    );
    expect(names(mounted.container)).toEqual(["Play", "Back 10 s", "Forward 10 s", "Full screen"]);
    const bar = mounted.container.querySelector(".player-controls");
    expect(bar?.lastElementChild?.classList.contains("timeline")).toBe(true);
  });

  it("plays and steps its source, never before the start nor past the end", async () => {
    const { source, heard } = noted(5000);
    mounted = await mount(
      withServices(
        <PlayerControls source={source} controls={["play", "seekBack", "seekForward"]} />,
      ),
    );
    await click(buttonNamed(mounted.container, "Play"));
    await click(buttonNamed(mounted.container, "Back 10 s"));
    await click(buttonNamed(mounted.container, "Forward 10 s"));
    expect(heard).toEqual(["playOrPause", "seekTo 0", "seekTo 15000"]);
  });

  it("holds its controls while its source is not ready, as a remote before it knows where the film is", async () => {
    const { source } = noted(0);
    mounted = await mount(
      withServices(
        <PlayerControls source={{ ...source, isReady: false }} controls={["play"]} hasTimeline />,
      ),
    );
    expect(buttonNamed(mounted.container, "Play")?.matches('[aria-disabled="true"]')).toBe(true);
    expect(mounted.container.querySelector("input")?.disabled).toBe(true);
  });

  // A guest's controls their link does not give are not drawn at all, the seek knob removed (R24,
  // R45; D756 §1 replaces D740's slice 8's greyed buttons).
  it("draws no play and no steps a guest's link does not give, and the timeline without its knob", async () => {
    const { source, heard } = noted(5000);
    const guests = { ...source, canPlayPause: false, canSeek: false };
    mounted = await mount(
      withServices(
        <PlayerControls
          source={guests}
          controls={controlSet({
            ...placeOf(undefined),
            rights: rightsOf(guests),
            form: "desktopBar",
            hasLevel: false,
          })}
          hasTimeline
        />,
      ),
    );
    expect(names(mounted.container)).toEqual([]);
    expect(heard).toEqual([]);
    const range = mounted.container.querySelector(".timeline__range");
    expect(range?.classList.contains("timeline__range--knobless")).toBe(true);
  });

  it("draws its own controls as the viewer's, the timeline with its knob, where the source takes them", async () => {
    const { source } = noted(0);
    mounted = await mount(
      withServices(
        <PlayerControls
          source={source}
          controls={["play", "seekBack", "seekForward"]}
          hasTimeline
        />,
      ),
    );
    expect(buttonNamed(mounted.container, "Play")?.getAttribute("aria-disabled")).toBeNull();
    const range = mounted.container.querySelector(".timeline__range");
    expect(range?.classList.contains("timeline__range--knobless")).toBe(false);
  });

  it("mutes and sets the volume of a video on this page, and turns its sound on again", async () => {
    const video = document.createElement("video");
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    function Bar(): React.JSX.Element {
      return (
        <PlayerControls source={useVideoTarget(videoRef)} controls={["play"]} hasMuteAndVolume />
      );
    }
    mounted = await mount(withServices(<Bar />));
    await click(buttonNamed(mounted.container, "Mute"));
    expect(video.muted).toBe(true);
    // The play report names the viewer's control as what muted it (D898 §3).
    expect(soundChangeCauseOf(video)).toBe("control");
    act(() => {
      video.dispatchEvent(new Event("volumechange"));
    });
    await click(buttonNamed(mounted.container, "Sound on"));
    expect(video.muted).toBe(false);
    expect(mounted.container.querySelector('input[aria-label="Volume"]')).not.toBeNull();
  });

  it("plays and pauses a video on this page, its button saying which it will do", async () => {
    const video = document.createElement("video");
    const play = vi.spyOn(video, "play").mockResolvedValue();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    function Bar(): React.JSX.Element {
      return <PlayerControls source={useVideoTarget(videoRef)} controls={["play"]} />;
    }
    mounted = await mount(withServices(<Bar />));
    await click(buttonNamed(mounted.container, "Play"));
    expect(play).toHaveBeenCalledOnce();
    Object.defineProperty(video, "paused", { get: () => false });
    act(() => {
      video.dispatchEvent(new Event("play"));
    });
    expect(names(mounted.container)).toEqual(["Pause"]);
  });

  it("neither plays nor seeks a video its rights do not let it command, and says so (D271 §4, D555 §10)", async () => {
    const video = document.createElement("video");
    const play = vi.spyOn(video, "play").mockResolvedValue();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    let seen: PlayerSource | undefined;
    function Target(): null {
      seen = useVideoTarget(videoRef);
      return null;
    }
    mounted = await mount(
      withServices(
        <CommandRightsContext value={{ canPlayPause: false, canSeek: false, canNext: false }}>
          <Target />
        </CommandRightsContext>,
      ),
    );
    video.currentTime = 5;
    act(() => {
      seen?.playOrPause();
      seen?.seekTo(60_000);
    });
    expect(play).not.toHaveBeenCalled();
    expect(video.currentTime).toBe(5);
    expect(seen?.canPlayPause).toBe(false);
    expect(seen?.canSeek).toBe(false);
  });

  // "The center buttons should always behave in placement as if all 5 were always available" (the
  // owner, 2026-11-23): in the overlay's row a move there is none of keeps its place.
  it("keeps the overlay row's place of ⏮ or ⏭ where there is none, so the steps and play never shift", async () => {
    const { source } = noted(0);
    /** What the row's leading group holds: a button's label, the centre, or a kept place. */
    const leading = (): (string | null)[] =>
      [...(mounted?.container.querySelector(".player-controls__leading")?.children ?? [])].map(
        (each) => {
          if (each.classList.contains("player-controls__move-place")) {
            return "place";
          }
          return each.matches(":is(button, [role=button])")
            ? each.getAttribute("aria-label")
            : "centre";
        },
      );
    const drawn = async (moves: SequenceMoves): Promise<void> => {
      mounted?.unmount();
      mounted = await mount(
        withServices(
          <PlayerControls
            source={source}
            controls={["previous", "seekBack", "play", "seekForward", "next"]}
            isOverlayRow
            moves={moves}
          />,
        ),
      );
    };
    await drawn({ next: () => undefined });
    expect(leading()).toEqual(["place", "centre", "Next episode"]);
    await drawn({ previous: () => undefined });
    expect(leading()).toEqual(["Previous episode", "centre", "place"]);
    await drawn({});
    expect(leading()).toEqual(["place", "centre", "place"]);
  });
});
