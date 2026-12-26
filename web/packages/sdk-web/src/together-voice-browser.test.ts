// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  browserVoiceDevices,
  microphoneConstraints,
  playWaitingAtTaps,
  resumeAtTaps,
} from "./together-voice-browser.ts";
import { playbackOf, playVoice, routeOf, TapWaiting } from "./voice-played.ts";

describe("the microphone voice asks the browser for", () => {
  it("levels it without cancelling echo, which on Android would make a call of it", () => {
    expect(microphoneConstraints({ shouldCancelEcho: false, shouldLevel: true })).toEqual({
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  });

  it("cancels echo apart from levelling, as the tuning says", () => {
    expect(microphoneConstraints({ shouldCancelEcho: true, shouldLevel: false })).toEqual({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
  });
});

describe("a partner's voice as it plays", () => {
  it("plays through Web Audio at its gain while that runs, and through its element otherwise", () => {
    expect(routeOf("webAudio", 2)).toEqual({
      isElementMuted: true,
      elementVolume: 1,
      webAudioGain: 2,
    });
    // iOS, as the microphone opened: Web Audio stopped, the element plays, never both.
    expect(routeOf("elementInterrupted", 2)).toEqual({
      isElementMuted: false,
      elementVolume: 1,
      webAudioGain: 0,
    });
    expect(routeOf("elementSuspended", 0.5).elementVolume).toBe(0.5);
  });

  it("says how it plays from Web Audio's state", () => {
    expect(playbackOf({ state: "running" })).toBe("webAudio");
    expect(playbackOf({ state: "suspended" })).toBe("elementSuspended");
    expect(playbackOf(undefined)).toBe("element");
  });

  it("says whether its element is paused, which a voice not refused may be (the owner, 2026-12-20)", () => {
    let isPaused = true;
    class FakeAudio {
      srcObject: unknown = null;
      // eslint-disable-next-line @typescript-eslint/naming-convention -- HTMLMediaElement's own name, which this stands in for
      muted = false;
      volume = 1;
      // eslint-disable-next-line @typescript-eslint/naming-convention -- HTMLMediaElement's own name, which this stands in for
      get paused(): boolean {
        return isPaused;
      }
      play(): Promise<void> {
        return Promise.resolve();
      }
    }
    vi.stubGlobal("Audio", FakeAudio);
    try {
      const played = playVoice({} as MediaStream, undefined, new TapWaiting(() => undefined));
      expect(played.isElementPaused()).toBe(true);
      isPaused = false;
      expect(played.isElementPaused()).toBe(false);
      played.stop();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Web Audio stopped by the browser", () => {
  it("is resumed at the person's next tap anywhere, until it runs", () => {
    const changes: (() => void)[] = [];
    const context = {
      state: "interrupted",
      resumed: 0,
      resume: async (): Promise<void> => {
        context.resumed += 1;
        await Promise.resolve();
      },
      addEventListener: (_type: "statechange", listener: () => void) => {
        changes.push(listener);
      },
    };
    const taps = new Set<() => void>();
    resumeAtTaps(context, {
      addEventListener: (_type, listener) => {
        taps.add(listener);
      },
      removeEventListener: (_type, listener) => {
        taps.delete(listener);
      },
    });
    for (const tap of taps) {
      tap();
    }
    expect(context.resumed).toBe(1);
    context.state = "running";
    for (const change of changes) {
      change();
    }
    expect(taps.size).toBe(0);
  });

  it("is resumed as a finger lifts and at a key, not only as a touch starts (the owner, 2026-12-21)", () => {
    const context = {
      state: "suspended",
      resumed: 0,
      resume: async (): Promise<void> => {
        context.resumed += 1;
        await Promise.resolve();
      },
      addEventListener: (): void => undefined,
    };
    const listening = new Map<string, () => void>();
    resumeAtTaps(context, {
      addEventListener: (type, listener) => {
        listening.set(type, listener);
      },
      removeEventListener: (type) => {
        listening.delete(type);
      },
    });
    // Firefox for Android refuses a resume at a finger's pointerdown; the tap activates the page at
    // its pointerup, and a remote's key at its keydown.
    listening.get("pointerup")?.();
    listening.get("keydown")?.();
    expect(context.resumed).toBe(2);
  });
});

describe("one tap for the film's sound and the voices (the owner, 2026-10-13)", () => {
  it("at every click readies voice to be heard and plays the voices refused, until stopped", () => {
    let isWaiting = true;
    let readied = 0;
    let played = 0;
    const clicks = new Set<() => void>();
    const stop = playWaitingAtTaps(
      {
        prepareToHear: () => {
          readied += 1;
        },
        isWaiting: () => isWaiting,
        hasRefused: () => false,
        playNow: () => {
          played += 1;
        },
      },
      {
        addEventListener: (_type, listener, isCapture) => {
          expect(isCapture).toBe(true);
          clicks.add(listener);
        },
        removeEventListener: (_type, listener) => {
          clicks.delete(listener);
        },
      },
    );
    const clickAll = (): void => {
      for (const click of clicks) {
        click();
      }
    };
    clickAll(); // the film's "Tap for sound", before anyone has spoken
    expect([readied, played]).toEqual([1, 1]);
    isWaiting = false;
    clickAll();
    expect([readied, played]).toEqual([2, 1]);
    stop();
    clickAll();
    expect(readied).toBe(2);
  });

  it("plays a voice refused though the tap's touch resumed Web Audio before its click", () => {
    // A phone's tap: the touch's start resumes Web Audio (resumeAtTaps), and its click comes after,
    // Web Audio running by then. Chrome feeds Web Audio a remote stream only while an element plays
    // it, and an Android guest whose refused element was never played again heard no one (the
    // owner's test, 2026-12-15).
    let state: AudioContextState = "suspended";
    const waiting = new TapWaiting(() => ({ state, resume: () => Promise.resolve() }));
    let retried = 0;
    waiting.refused({} as HTMLMediaElement, () => {
      retried += 1;
    });
    const clicks = new Set<() => void>();
    playWaitingAtTaps(
      {
        prepareToHear: () => undefined,
        isWaiting: waiting.isWaiting,
        hasRefused: waiting.hasRefused,
        playNow: waiting.playNow,
      },
      {
        addEventListener: (_type, listener) => {
          clicks.add(listener);
        },
        removeEventListener: (_type, listener) => {
          clicks.delete(listener);
        },
      },
    );
    state = "running"; // resumed at the touch's start
    waiting.changed();
    for (const click of clicks) {
      click();
    }
    expect(retried).toBe(1);
  });
});

describe("an iPhone's audio session as voice is first heard (D281)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is told it plays, so the silent switch mutes neither voice nor the film", () => {
    const session = { type: "auto" };
    class FakeContext {
      readonly state = "running";
      addEventListener(): void {
        // a state change is not looked at here
      }
      resume(): Promise<void> {
        return Promise.resolve();
      }
    }
    vi.stubGlobal("navigator", { audioSession: session });
    // eslint-disable-next-line @typescript-eslint/naming-convention -- the browser's own name
    vi.stubGlobal("window", { AudioContext: FakeContext });
    vi.stubGlobal("AudioContext", FakeContext);
    vi.stubGlobal("document", {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    browserVoiceDevices().prepareToHear();
    expect(session.type).toBe("playback");
  });
});

// The owner's test, 2026-12-20: a signed-in guest's Join readied one voice's context, the Play page's
// voice made its own after the tap, and Firefox for Android kept that one suspended: nothing heard.
describe("the page's one audio context for voice", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is the one a tap readied for an earlier voice, kept as that voice closes", async () => {
    const made: FakeContext[] = [];
    class FakeContext {
      state: AudioContextState = "suspended";
      closed = 0;
      constructor() {
        made.push(this);
      }
      addEventListener(): void {
        // a state change is not looked at here
      }
      removeEventListener(): void {
        // nor its end
      }
      resume(): Promise<void> {
        this.state = "running";
        return Promise.resolve();
      }
      close(): Promise<void> {
        this.closed += 1;
        return Promise.resolve();
      }
    }
    vi.stubGlobal("navigator", {});
    // eslint-disable-next-line @typescript-eslint/naming-convention -- the browser's own name
    vi.stubGlobal("window", { AudioContext: FakeContext });
    vi.stubGlobal("AudioContext", FakeContext);
    vi.stubGlobal("document", {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.resetModules();
    const fresh = await import("./together-voice-browser.ts");
    const joined = fresh.browserVoiceDevices();
    joined.prepareToHear(); // the Join's tap
    joined.close();
    const played = fresh.browserVoiceDevices();
    played.prepareToHear(); // the Play page's voice, after the tap
    expect(made).toHaveLength(1);
    expect(made[0]?.closed).toBe(0);
    expect(played.isWaitingForATap()).toBe(false);
    played.close();
  });
});

describe("TapWaiting", () => {
  const context = (state: AudioContextState) => ({
    state,
    resume: () => Promise.resolve(),
  });

  it("waits for a tap once Web Audio that ran stops, as a phone call stops it, and not after it closes", () => {
    let audio = context("suspended");
    const waiting = new TapWaiting(() => audio);
    waiting.changed();
    expect(waiting.isWaiting()).toBe(false);
    audio = context("running");
    waiting.changed();
    expect(waiting.isWaiting()).toBe(false);
    audio = context("interrupted");
    waiting.changed();
    expect(waiting.isWaiting()).toBe(true);
    audio = context("running");
    waiting.changed();
    expect(waiting.isWaiting()).toBe(false);
    audio = context("closed");
    waiting.changed();
    expect(waiting.isWaiting()).toBe(false);
  });
});
