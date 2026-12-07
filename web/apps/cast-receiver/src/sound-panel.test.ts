// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import type { SwitchesSound } from "@orpheum/player";
import type { PlaybackSound } from "@orpheum/sdk";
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
 * sound, English, English boosted, German; the person's boost and levelling as given.
 */
function twoTracks(preferences: {
  isDialogueBoostOn: boolean;
  isLevellingOn: boolean;
}): SoundDecision {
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
  const panel = new ReceiverSoundPanel(
    decision,
    { video: document.createElement("video"), note: () => undefined },
    {
      gainOf: () => ({ setDb: (db) => gains.push(db) }),
      offsetOf: () => ({ setMs: (ms) => offsets.push(ms) }),
    },
  );
  const playback: SwitchesSound = {
    canSwitchSoundInPlace: true,
    setAudioRendition: (index, cause, onHeard) => {
      switched.push(`${String(index)} ${cause}`);
      onHeard?.();
    },
  };
  return { panel, playback, switched, gains, offsets };
}

describe("a Chromecast's sound, as its cast's remote works it", () => {
  it("offers the file's tracks its ladder has, the boost and levelling, as the Play page's menu", () => {
    const { panel, playback } = panelOn(
      twoTracks({ isDialogueBoostOn: false, isLevellingOn: true }),
    );
    panel.plays(playback);
    expect(panel.read()).toEqual<PlaybackSound>({
      isBoostOn: false,
      isLevellingOn: true,
      audioStreamId: 2,
      audioTracks: [
        { streamId: 2, language: "en", kind: "plain" },
        { streamId: 3, language: "de", kind: "plain", containerTitle: "Dub" },
      ],
      soundOffsetMs: 0,
    });
  });

  it("starts with the boosted mix where the person's boost is on", () => {
    const boosted = panelOn(twoTracks({ isDialogueBoostOn: true, isLevellingOn: false }));
    expect(boosted.panel.startingSound()).toEqual({ startAudioRenditionIndex: 2 });
    const plain = panelOn(twoTracks({ isDialogueBoostOn: false, isLevellingOn: false }));
    expect(plain.panel.startingSound()).toEqual({});
  });

  it("switches track and boost in place, offers no boost a track lacks, and keeps nothing itself", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));
    const { panel, playback, switched } = panelOn(
      twoTracks({ isDialogueBoostOn: false, isLevellingOn: false }),
    );
    panel.plays(playback);
    panel.choose({ kind: "boost", isOn: true });
    panel.choose({ kind: "audioTrack", streamId: 3 });
    expect(switched).toEqual(["2 boostOn", "3 trackChosen"]);
    expect(panel.read()?.audioStreamId).toBe(3);
    expect(panel.read()?.isBoostOn).toBeUndefined();
    panel.choose({ kind: "levelling", isOn: true });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    // A guest receiver, refused the person's routes (D465 §2): its sender keeps the choices.
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it("levels the sound by a gain after the volume, less what its mix carries, made only once needed", () => {
    const { panel, playback, gains } = panelOn(
      twoTracks({ isDialogueBoostOn: false, isLevellingOn: false }),
    );
    panel.plays(playback);
    expect(gains).toEqual([]);
    panel.choose({ kind: "levelling", isOn: true });
    expect(gains).toEqual([6]);
    // The boosted mix carries its 6 dB: levelling on adds nothing more, off takes it back out.
    panel.choose({ kind: "boost", isOn: true });
    panel.choose({ kind: "levelling", isOn: false });
    expect(gains).toEqual([6, 0, -6]);
  });

  it("moves its sound from the picture as the remote's timing says, told to the remote", () => {
    const { panel, playback, offsets } = panelOn(
      twoTracks({ isDialogueBoostOn: false, isLevellingOn: false }),
    );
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
    const plain = twoTracks({ isDialogueBoostOn: false, isLevellingOn: false });
    const decision = {
      ...plain,
      preferences: { ...plain.preferences, soundRange: "light" },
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
    expect(panel.read()?.soundRange).toBe("light");
    panel.choose({ kind: "soundRange", range: "light" });
    expect(askAgain).not.toHaveBeenCalled();
    panel.choose({ kind: "soundRange", range: "night" });
    expect(askAgain).toHaveBeenCalledTimes(1);
  });

  it("says no range where it cannot ask for the film again", () => {
    expect(atRange(undefined).read()?.soundRange).toBeUndefined();
  });
});
