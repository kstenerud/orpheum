// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { SwitchesSound } from "@orpheum/player";
import type { PlaybackSound } from "@orpheum/sdk/playback-sound";
import { playerMovedItselfEvent } from "@orpheum/sdk/together-player-events";
import { describe, expect, it, vi } from "vitest";

import { ReceiverSoundPanel, type SoundDecision } from "./sound-panel.ts";

/** One of the ladder's sounds, as the core names it. */
type LadderSound = NonNullable<NonNullable<SoundDecision["tracks"]>["sounds"]>[number];

/** One of the ladder's sounds, as the core names it, its levelling measured. */
function ladderSound(fields: {
  readonly audioTrackIndex: number;
  readonly isBoosted?: boolean;
  readonly isOriginal?: boolean;
  readonly carriedGainDb?: number;
  readonly gainDb?: number;
}): LadderSound {
  return {
    audioTrackIndex: fields.audioTrackIndex,
    isBoosted: fields.isBoosted ?? false,
    isOriginal: fields.isOriginal ?? false,
    carriedGainDb: fields.carriedGainDb ?? 0,
    levelling: { isMeasured: true, gainDb: fields.gainDb ?? 6 },
  } as unknown as LadderSound;
}

/**
 * A film of two audio tracks, English (stream 2) and German (stream 3); its ladder: the original's
 * sound, English, English boosted, German; the person's boost as given.
 */
function twoTracks(preferences: { isDialogueBoostOn: boolean }): SoundDecision {
  return {
    audioTracks: [
      { audioTrackIndex: 0, streamId: 2, language: "en", kind: "plain" },
      { audioTrackIndex: 1, streamId: 3, language: "de", kind: "plain", containerTitle: "Dub" },
    ],
    startingAudioStreamId: 2,
    preferences,
    tracks: {
      sounds: [
        ladderSound({ audioTrackIndex: 0, isOriginal: true }),
        ladderSound({ audioTrackIndex: 0 }),
        ladderSound({ audioTrackIndex: 0, isBoosted: true, carriedGainDb: 6 }),
        ladderSound({ audioTrackIndex: 1, gainDb: 3 }),
      ],
    },
  } as unknown as SoundDecision;
}

/** A panel on a playing film, with what it asked of the player, the gain, the offset and the core. */
function panelOn(decision: SoundDecision) {
  const switched: string[] = [];
  const gains: number[] = [];
  const offsets: number[] = [];
  const video = document.createElement("video");
  const panel = new ReceiverSoundPanel(
    decision,
    { video, note: () => undefined },
    {
      gainOf: () => ({ setDb: (db) => gains.push(db) }),
      offsetOf: () => ({ setMs: (ms) => offsets.push(ms) }),
    },
  );
  const playback: SwitchesSound = {
    canSwitchSoundInPlace: true,
    setAudioRendition: (index, cause, how) => {
      switched.push(`${String(index)} ${cause}`);
      how?.onHeard?.();
    },
  };
  return { panel, playback, switched, gains, offsets, video };
}

describe("a Chromecast's sound, as its cast's remote works it", () => {
  it("says the track playing and the boost, as the Play page's menu", () => {
    const { panel, playback } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    panel.plays(playback);
    expect(panel.read()).toEqual<PlaybackSound>({
      isBoostOn: false,
      audioStreamId: 2,
      soundOffsetMs: 0,
    });
  });

  it("starts with the boosted mix where the person's boost is on", () => {
    const boosted = panelOn(twoTracks({ isDialogueBoostOn: true }));
    expect(boosted.panel.startingSound()).toEqual({ startAudioRenditionIndex: 2 });
    const plain = panelOn(twoTracks({ isDialogueBoostOn: false }));
    expect(plain.panel.startingSound()).toEqual({});
  });

  it("names its remote as who asked for a track it switches to, for the player's note (D903 §3)", () => {
    const { panel } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    const asked: (string | undefined)[] = [];
    panel.plays({
      canSwitchSoundInPlace: true,
      setAudioRendition: (_index, _cause, how) => {
        asked.push(how?.askedBy);
      },
    });
    panel.choose({ kind: "audioTrack", streamId: 3 });
    expect(asked).toEqual(["remote"]);
  });

  it("switches track and boost in place, offers no boost a track lacks, and keeps nothing itself", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));
    const { panel, playback, switched } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    panel.plays(playback);
    panel.choose({ kind: "boost", isOn: true });
    panel.choose({ kind: "audioTrack", streamId: 3 });
    expect(switched).toEqual(["2 boostOn", "3 trackChosen"]);
    expect(panel.read()?.audioStreamId).toBe(3);
    expect(panel.read()?.isBoostOn).toBeUndefined();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    // A guest receiver, refused the person's routes (D465 §2): its sender keeps the choices.
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  // A track with no boosted mix is no choice to turn the boost off (the owner, 2026-12-31).
  it("plays the boosted mix again on a switch back from a track that has none, the boost left on", () => {
    const { panel, playback, switched } = panelOn(twoTracks({ isDialogueBoostOn: true }));
    panel.plays(playback);
    panel.choose({ kind: "audioTrack", streamId: 3 });
    panel.choose({ kind: "audioTrack", streamId: 2 });
    expect(switched).toEqual(["3 trackChosen", "2 trackChosen"]);
    expect(panel.read()?.isBoostOn).toBe(true);
  });

  it("keeps the boost turned off across a track that has none", () => {
    const { panel, playback, switched } = panelOn(twoTracks({ isDialogueBoostOn: true }));
    panel.plays(playback);
    panel.choose({ kind: "boost", isOn: false });
    panel.choose({ kind: "audioTrack", streamId: 3 });
    panel.choose({ kind: "audioTrack", streamId: 2 });
    expect(switched).toEqual(["1 boostOff", "3 trackChosen", "1 trackChosen"]);
    expect(panel.read()?.isBoostOn).toBe(false);
  });

  // A Chromecast played the old track over the new after a switch (the owner, staging, 2026-12-31).
  it("seeks to where it plays as another track is heard, and not for the boost", () => {
    const { panel, playback, video } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    const moved: unknown[] = [];
    video.addEventListener(playerMovedItselfEvent, (event) => {
      moved.push((event as CustomEvent).detail);
    });
    panel.plays(playback);
    panel.choose({ kind: "boost", isOn: true });
    expect(moved).toEqual([]);
    panel.choose({ kind: "audioTrack", streamId: 3 });
    expect(moved).toEqual(["soundSwitch"]);
  });

  // Its remote sends every press, the track playing too (D905 §6): only it knows what it plays.
  it("switches nothing for a choice of the track it plays (D903 §3, D905 §6)", () => {
    const { panel, playback, switched } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    panel.plays(playback);
    panel.choose({ kind: "audioTrack", streamId: 2 });
    panel.choose({ kind: "audioTrack", streamId: 3 });
    panel.choose({ kind: "audioTrack", streamId: 3 });
    expect(switched).toEqual(["3 trackChosen"]);
  });

  it("levels the sound by a gain after the volume, less what its mix carries, made only once needed", () => {
    const { panel, playback, gains } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    panel.plays(playback);
    // Levelling is always on (D754 §2): the plain mix is raised by its 6 dB as it starts.
    expect(gains).toEqual([6]);
    // The boosted mix carries its 6 dB: levelling adds nothing more.
    panel.choose({ kind: "boost", isOn: true });
    expect(gains).toEqual([6, 0]);
  });

  it("moves its sound from the picture as the remote's timing says, told to the remote", () => {
    const { panel, playback, offsets } = panelOn(twoTracks({ isDialogueBoostOn: false }));
    panel.plays(playback);
    let told = 0;
    panel.subscribe(() => {
      told += 1;
    });
    panel.choose({ kind: "soundOffset", ms: 250 });
    expect(offsets).toEqual([250]);
    expect(panel.read()?.soundOffsetMs).toBe(250);
    expect(told).toBe(1);
  });

  it("says no sound for a film the ladder has none of, as from an older core", () => {
    expect(panelOn({}).panel.read()).toBeUndefined();
  });
});

describe("a Chromecast's dynamic range, as its cast's remote works it (D598 §3)", () => {
  /** A panel on the film at the range the core plays it at here, asking again by askAgainAtRange. */
  function atRange(askAgainAtRange: (() => void) | undefined): ReceiverSoundPanel {
    const plain = twoTracks({ isDialogueBoostOn: false });
    const decision = {
      ...plain,
      preferences: { ...plain.preferences, soundRangeMode: "light" },
    } as unknown as SoundDecision;
    return new ReceiverSoundPanel(decision, {
      video: document.createElement("video"),
      note: () => undefined,
      askAgainAtRange,
    });
  }

  it("says the range the film plays at, and asks for it again at another range chosen, the sender having kept it", () => {
    const askAgain = vi.fn();
    const panel = atRange(askAgain);
    expect(panel.read()?.soundRangeMode).toBe("light");
    panel.choose({ kind: "soundRangeMode", mode: "light" });
    expect(askAgain).not.toHaveBeenCalled();
    panel.choose({ kind: "soundRangeMode", mode: "night" });
    expect(askAgain).toHaveBeenCalledTimes(1);
  });

  it("says no range where it cannot ask for the film again", () => {
    expect(atRange(undefined).read()?.soundRangeMode).toBeUndefined();
  });
});
