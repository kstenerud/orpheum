// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk";
import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlayerSource } from "./playback-target.ts";
import { PlayerControls, type SequenceMoves } from "./player-controls.tsx";
import { CommandRightsContext, useVideoTarget } from "./video-target.ts";
import { buttonNamed, click, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { feedSession } from "./together-state.ts";

/** A source standing at atMs of a ten-minute film, paused, its commands noted. */
function noted(atMs: number): { readonly source: PlayerSource; readonly heard: string[] } {
  const heard: string[] = [];
  return {
    heard,
    source: {
      atMs,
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
        <PlayerControls source={source} controls={["timeline", "fullScreen", "steps", "play"]} />,
      ),
    );
    expect(names(mounted.container)).toEqual(["Play", "Back 10 s", "Forward 10 s", "Full screen"]);
    const bar = mounted.container.querySelector(".player-controls");
    expect(bar?.lastElementChild?.classList.contains("timeline")).toBe(true);
  });

  it("plays and steps its source, never before the start nor past the end", async () => {
    const { source, heard } = noted(5000);
    mounted = await mount(
      withServices(<PlayerControls source={source} controls={["play", "steps"]} />),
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
        <PlayerControls source={{ ...source, isReady: false }} controls={["play", "timeline"]} />,
      ),
    );
    expect(buttonNamed(mounted.container, "Play")?.matches('[aria-disabled="true"]')).toBe(true);
    expect(mounted.container.querySelector("input")?.disabled).toBe(true);
  });

  // D740's slice 8 (plans/playback-2026-12-17.md, Guests): "Controls they may not use are greyed
  // and say whose they are, the seek knob is removed".
  it("greys a guest's play and steps their link does not give, saying whose they are, and draws the timeline without its knob", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 8, credential: "guest-credential" }),
    );
    const { source, heard } = noted(5000);
    try {
      mounted = await mount(
        withServices(
          <PlayerControls
            source={{ ...source, canPlayPause: false, canSeek: false }}
            controls={["play", "steps", "timeline"]}
          />,
        ),
      );
      // Until the session is heard, its host unnamed.
      expect(names(mounted.container)).toEqual([
        "Play (the host only)",
        "Back 10 s (the host only)",
        "Forward 10 s (the host only)",
      ]);
      const snapshot = {
        status: "connected",
        memberId: 2,
        isHost: false,
        roster: [
          { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] },
          { id: 2, name: "Dan", joinOrder: 1, isHost: false, devices: [] },
        ],
      } as unknown as TogetherSnapshot;
      const detach = feedSession("guest-credential", {
        subscribe: () => () => undefined,
        snapshot: () => snapshot,
      });
      try {
        await settleUntil(() => names(document.body).includes("Play (Ann only)"));
        expect(names(mounted.container)).toEqual([
          "Play (Ann only)",
          "Back 10 s (Ann only)",
          "Forward 10 s (Ann only)",
        ]);
        for (const button of mounted.container.querySelectorAll<HTMLElement>(
          ":is(button, [role=button])",
        )) {
          expect(button.getAttribute("aria-disabled")).toBe("true");
          await click(button);
        }
        expect(heard).toEqual([]);
        const range = mounted.container.querySelector(".timeline__range");
        expect(range?.classList.contains("timeline__range--knobless")).toBe(true);
      } finally {
        detach();
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("draws its own controls as the viewer's, the timeline with its knob, where the source takes them", async () => {
    const { source } = noted(0);
    mounted = await mount(
      withServices(<PlayerControls source={source} controls={["play", "steps", "timeline"]} />),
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
      return <PlayerControls source={useVideoTarget(videoRef)} controls={["play", "sound"]} />;
    }
    mounted = await mount(withServices(<Bar />));
    await click(buttonNamed(mounted.container, "Mute"));
    expect(video.muted).toBe(true);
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
        <CommandRightsContext value={{ canPlayPause: false, canSeek: false }}>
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
            controls={["previous", "steps", "play", "next"]}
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
