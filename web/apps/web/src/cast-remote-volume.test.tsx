// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, heldUpright, receiverSays, soundOpened } from "./test-castee.tsx";
import { buttonNamed, click, enter, settleAnswers, type Mounted } from "./test-dom.tsx";

/** The film's level and mute the castee is sent, as a sound message says them. */
function channel(level: number, isMuted: boolean): Record<string, unknown> {
  return { type: "sound", sound: { kind: "channel", channel: "film", level, isMuted } };
}

/** Presses key on what has focus, or on the page where nothing has, as a keyboard does. */
function press(key: string): void {
  const target = document.activeElement ?? document.body;
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  });
}

// The owner, after the revamp's retest (2026-12-23): "When casting from a browser, there's no way
// to control volume on the casted-to device." 🔊 held the film's level only beside others' voices.
describe("the cast remote's 🔊 over the film's level on the receiver (D820)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  async function casting(): Promise<Awaited<ReturnType<typeof castingRemote>>> {
    const drawn = await castingRemote({}, [], { remote: CasteePlay, onPlayHere: vi.fn() });
    mounted = drawn.mounted;
    return drawn;
  }

  /** The receiver's film channel at level, as a Chromecast says its device's own volume (D563). */
  function filmAt(level: number): Readonly<Record<string, unknown>> {
    return {
      delivery: "direct",
      sound: { audioTracks: [], channels: [{ channel: "film", level }] },
    };
  }

  /** 🔊's film slider, open, where it holds one. */
  function filmSlider(): HTMLInputElement | null {
    return document.querySelector<HTMLInputElement>('dialog input[aria-label="Volume"]');
  }

  /** What the receiver was sent of its sound, in order. */
  function soundsSent(server: { readonly heard: readonly Readonly<Record<string, unknown>>[] }) {
    return server.heard.filter((each) => each["type"] === "sound");
  }

  it("holds the film's slider alone on a computer with no one's voices, its moves and mute sent to the receiver's channel (§1)", async () => {
    const { sockets } = await casting();
    const server = sockets.session;
    const page = mounted!.container;
    await receiverSays(server, filmAt(0.6));
    await soundOpened(page);

    expect(filmSlider()?.value).toBe("60");
    expect(document.querySelector('input[aria-label="Voices ↔ Film"]')).toBeNull();
    await enter(filmSlider(), "40");
    expect(soundsSent(server).at(-1)).toEqual(channel(0.4, false));
    const dialog = document.querySelector<HTMLElement>("dialog");
    await click(dialog === null ? undefined : buttonNamed(dialog, "Mute"));
    expect(soundsSent(server).at(-1)).toEqual(channel(0.4, true));
  });

  it("holds the film's slider on a phone too, beside the pad's volume, both working the one channel (§2)", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    const { sockets } = await casting();
    const server = sockets.session;
    const page = mounted!.container;
    await receiverSays(server, filmAt(0.5));
    await click(buttonNamed(page, "Volume down"));
    expect(soundsSent(server).at(-1)).toEqual(channel(0.45, false));
    await soundOpened(page);

    await enter(filmSlider(), "70");
    expect(soundsSent(server).at(-1)).toEqual(channel(0.7, false));
  });

  it("holds no film slider where the receiver says no film channel", async () => {
    const { sockets } = await casting();
    const page = mounted!.container;
    await receiverSays(sockets.session, {
      delivery: "direct",
      sound: { audioTracks: [], isBoostOn: false },
    });
    await soundOpened(page);

    expect(document.querySelector("dialog")).not.toBeNull();
    expect(filmSlider()).toBeNull();
  });

  it("steps the receiver's level by a computer's + and −, out of a mute too, as the pad's Volume down and up do (§3)", async () => {
    const { sockets } = await casting();
    const server = sockets.session;
    await receiverSays(server, filmAt(0.6));
    await settleAnswers();

    press("+");
    expect(soundsSent(server).at(-1)).toEqual(channel(0.65, false));
    press("-");
    expect(soundsSent(server).at(-1)).toEqual(channel(0.6, false));
    press("m");
    expect(soundsSent(server).at(-1)).toEqual(channel(0.6, true));
    // A step from muted turns the sound on first, as the pad's does (stepSound, D819 §2).
    press("+");
    expect(soundsSent(server).at(-1)).toEqual(channel(0.65, false));
  });
});
