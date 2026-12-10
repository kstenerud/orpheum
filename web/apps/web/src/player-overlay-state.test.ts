// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  afterPictureTap,
  controlsShown,
  doubleTapSeekTo,
  doubleTapWaitMs,
  hideAfter,
  overlayAnswer,
  shownWith,
  tapAnswer,
  tapZoneOf,
  type ControlsContext,
  type OverlayState,
  type PressContext,
} from "./player-overlay-state.ts";

const hidden: OverlayState = { shown: "hidden", shownBy: "remote" };
const scrub: OverlayState = { shown: "scrub", shownBy: "remote" };
const full: OverlayState = { shown: "full", shownBy: "remote" };

/** A television's remote, the film playing, focus on the video. */
const onTv: PressContext = {
  isPaused: false,
  isTelevision: true,
  isOnScrub: false,
  isOnButtons: false,
  hasOffer: false,
  isOnOffer: false,
};

const onComputer: PressContext = { ...onTv, isTelevision: false };

describe("the overlay hidden (D407 §4)", () => {
  it("seeks by Left and Right and shows the scrub bar alone, taking the press", () => {
    expect(overlayAnswer(hidden, "left", onTv)).toEqual({
      state: scrub,
      isTaken: true,
      seekByMs: -10_000,
    });
    expect(overlayAnswer(hidden, "right", onTv)).toEqual({
      state: scrub,
      isTaken: true,
      seekByMs: 10_000,
    });
  });

  // The owner, 2026-11-28 (D574): a remote has its own play/pause button, and OK is the button a
  // person presses to see what they can do. Before, OK paused and showed the pause sign.
  it("shows all of it by OK on a playing film, focus to the scrub bar, pausing nothing", () => {
    expect(overlayAnswer(hidden, "select", onTv)).toEqual({
      state: full,
      isTaken: true,
      focus: "scrub",
    });
    expect(overlayAnswer({ ...hidden, shown: "scrub" }, "select", onTv)).toEqual({
      state: full,
      isTaken: true,
      focus: "scrub",
    });
  });

  // D655 (the owner's Fire TV, 2026-12-09): it showed a pause sign and the scrub bar alone, which
  // hid after 3 s, the buttons gone and the subtitles left under it.
  it("shows all of it as the remote's own play/pause button pauses, focus to the scrub bar, the press left to the player", () => {
    const opened = { state: full, isTaken: false, focus: "scrub" };
    expect(overlayAnswer(hidden, "playPause", onTv)).toEqual(opened);
    expect(overlayAnswer(scrub, "playPause", onTv)).toEqual(opened);
    expect(overlayAnswer(hidden, "playPause", { ...onTv, hasOffer: true })).toEqual(opened);
    expect(overlayAnswer(hidden, "playPause", onComputer).state).toEqual({
      shown: "full",
      shownBy: "pointer",
    });
  });

  // D652 (the owner's Fire TV, 2026-12-09): it played the film, and stayed hidden.
  it("shows all of it by OK on a paused film too, playing nothing", () => {
    expect(overlayAnswer(hidden, "select", { ...onTv, isPaused: true })).toEqual({
      state: { shown: "full", shownBy: "remote" },
      isTaken: true,
      focus: "scrub",
    });
  });

  it("shows all of it by Up or Down, focus to the scrub bar, shown by a remote on a television alone", () => {
    for (const command of ["up", "down"] as const) {
      expect(overlayAnswer(hidden, command, onTv)).toEqual({
        state: full,
        isTaken: true,
        focus: "scrub",
      });
      expect(overlayAnswer(hidden, command, onComputer).state).toEqual({
        shown: "full",
        shownBy: "pointer",
      });
    }
  });

  it("leaves Back to the page", () => {
    expect(overlayAnswer(hidden, "back", onTv)).toEqual({ state: hidden, isTaken: false });
  });
});

describe("the scrub bar alone", () => {
  it("seeks on by Left and Right", () => {
    expect(overlayAnswer(scrub, "left", onTv)).toEqual({
      state: scrub,
      isTaken: true,
      seekByMs: -10_000,
    });
  });

  it("hides by Back, taking it", () => {
    expect(overlayAnswer(scrub, "back", onTv)).toEqual({ state: hidden, isTaken: true });
  });

  it("shows all of it by Up, focus to the scrub bar", () => {
    expect(overlayAnswer(scrub, "up", onTv)).toEqual({
      state: full,
      isTaken: true,
      focus: "scrub",
    });
  });
});

describe("an offer alone, focus on it (D407 §4, Q3)", () => {
  const onOffer: PressContext = { ...onTv, hasOffer: true, isOnOffer: true };

  it("leaves OK and Back to the offer", () => {
    expect(overlayAnswer(hidden, "select", onOffer)).toEqual({ state: hidden, isTaken: false });
    expect(overlayAnswer(hidden, "back", onOffer)).toEqual({ state: hidden, isTaken: false });
  });

  it("shows the convenience area alone while hidden, and only then (D407 §3)", () => {
    expect(shownWith("hidden", true)).toBe("convenience");
    expect(shownWith("hidden", false)).toBe("hidden");
    expect(shownWith("full", true)).toBe("full");
    expect(shownWith("scrub", true)).toBe("scrub");
  });

  it("presses the offer by OK with no guard, focus elsewhere, the scrub bar showing or not (D407 §3)", () => {
    const offerElsewhere: PressContext = { ...onTv, hasOffer: true };
    for (const state of [hidden, scrub]) {
      expect(overlayAnswer(state, "select", offerElsewhere)).toEqual({
        state,
        isTaken: true,
        isOfferPressed: true,
      });
    }
  });

  it("leaves Back to the offer through the scrub bar, which dismisses it", () => {
    expect(overlayAnswer(scrub, "back", onOffer)).toEqual({ state: hidden, isTaken: false });
  });

  it("still seeks by Left and Right, showing the scrub bar, the offer staying", () => {
    expect(overlayAnswer(hidden, "right", onOffer)).toEqual({
      state: scrub,
      isTaken: true,
      seekByMs: 10_000,
    });
  });

  it("shows all of the overlay by Up or Down", () => {
    expect(overlayAnswer(hidden, "down", onOffer)).toEqual({
      state: full,
      isTaken: true,
      focus: "scrub",
    });
  });
});

// D655: a paused film has one overlay, all of it, as OK or play/pause leaves it on the scrub bar.
describe("all of the overlay over a paused film, focus on the scrub bar (D655)", () => {
  const isPaused: PressContext = { ...onTv, isPaused: true, isOnScrub: true };

  it("plays by OK on the scrub bar and hides", () => {
    expect(overlayAnswer(full, "select", isPaused)).toEqual({
      state: hidden,
      isTaken: true,
      isPlayPause: true,
    });
  });

  it("seeks by Left and Right on the scrub bar, all of it staying", () => {
    expect(overlayAnswer(full, "left", isPaused)).toEqual({
      state: full,
      isTaken: true,
      seekByMs: -10_000,
    });
  });

  it("leaves Up and Down to focus, all of it staying", () => {
    expect(overlayAnswer(full, "up", isPaused)).toEqual({ state: full, isTaken: false });
  });

  it("hides by Back, the film still paused", () => {
    expect(overlayAnswer(full, "back", isPaused)).toEqual({ state: hidden, isTaken: true });
  });
});

describe("all of the overlay (D407 §5)", () => {
  it("hides by the first Back", () => {
    expect(overlayAnswer(full, "back", onTv)).toEqual({ state: hidden, isTaken: true });
  });

  it("leaves every press to an open menu, Back closing it first (D407 §8)", () => {
    const inMenu = { ...onTv, isOnButtons: true, isMenuOpen: true };
    for (const command of ["back", "left", "up", "down", "select", "playPause"] as const) {
      expect(overlayAnswer(full, command, inMenu)).toEqual({ state: full, isTaken: false });
    }
  });

  it("seeks by Left and Right on the scrub bar", () => {
    expect(overlayAnswer(full, "left", { ...onTv, isOnScrub: true })).toEqual({
      state: full,
      isTaken: true,
      seekByMs: -10_000,
    });
  });

  // Plan item 17 (2026-11-02): Right meant for Full screen sought the film once the bar had hidden.
  it("walks a row by Left and Right anywhere else, never seeking", () => {
    for (const command of ["left", "right"] as const) {
      expect(overlayAnswer(full, command, { ...onTv, isOnButtons: true })).toEqual({
        state: full,
        isTaken: false,
      });
    }
  });

  it("leaves Up, Down and OK to focus and the focused control on a television", () => {
    for (const command of ["up", "down", "select"] as const) {
      expect(overlayAnswer(full, command, { ...onTv, isOnButtons: true })).toEqual({
        state: full,
        isTaken: false,
      });
    }
  });

  it("puts focus on the video by Down from the buttons on a computer (Q14)", () => {
    expect(overlayAnswer(full, "down", { ...onComputer, isOnButtons: true })).toEqual({
      state: full,
      isTaken: true,
      focus: "video",
    });
    expect(overlayAnswer(full, "down", onComputer)).toEqual({ state: full, isTaken: false });
  });

  // D655 (the owner's Fire TV, 2026-12-09): pausing here left the pause sign and the scrub bar alone.
  it("plays by OK on the scrub bar, hiding, or pauses, all of it staying (D410, D655)", () => {
    const onScrub = { ...onComputer, isOnScrub: true };
    expect(overlayAnswer(full, "select", onScrub)).toEqual({
      state: full,
      isTaken: true,
      isPlayPause: true,
    });
    expect(overlayAnswer(full, "select", { ...onScrub, isPaused: true })).toEqual({
      state: hidden,
      isTaken: true,
      isPlayPause: true,
    });
  });

  // The owner, 2026-11-03, in Firefox: full screen by a double-click or ⤢, the mouse having shown
  // the overlay, Down left focus where no row could be reached by Up or Down.
  it("moves on from the scrub bar by Up or Down, focus outside it on the video or the page, as if it were there (D411)", () => {
    const byPointer: OverlayState = { shown: "full", shownBy: "pointer" };
    for (const command of ["up", "down"] as const) {
      for (const context of [onComputer, onTv]) {
        expect(overlayAnswer(byPointer, command, { ...context, isFocusOutside: true })).toEqual({
          state: byPointer,
          isTaken: false,
          focus: "fromScrub",
        });
      }
    }
  });
});

describe("play, pause and the seeking keys, the player's in every state", () => {
  it("pauses showing all of it, or plays hidden, while not all of it shows (D655)", () => {
    expect(overlayAnswer(hidden, "playPause", onTv)).toEqual({
      state: full,
      isTaken: false,
      focus: "scrub",
    });
    expect(overlayAnswer(scrub, "playPause", { ...onTv, isPaused: true })).toEqual({
      state: hidden,
      isTaken: false,
    });
  });

  it("shows the scrub bar for a seek while not all of it shows, and leaves all of it as it is", () => {
    expect(overlayAnswer(hidden, "seekForward", onTv)).toEqual({
      state: scrub,
      isTaken: false,
      isPlayersSeek: true,
    });
    expect(overlayAnswer(full, "seekBack", onTv)).toEqual({
      state: full,
      isTaken: false,
      isPlayersSeek: true,
    });
    expect(overlayAnswer(full, "playPause", onTv)).toEqual({ state: full, isTaken: false });
  });

  // D407 §10: + and − are the player's; the overlay shows the volume they leave, nothing else moving.
  it("leaves + and − to the player in every state, a menu open too, and shows the volume", () => {
    for (const state of [hidden, scrub, full]) {
      for (const command of ["volumeUp", "volumeDown"] as const) {
        expect(overlayAnswer(state, command, onComputer)).toEqual({
          state,
          isTaken: false,
          isVolumeShown: true,
        });
      }
    }
    expect(overlayAnswer(full, "volumeUp", { ...onComputer, isMenuOpen: true })).toEqual({
      state: full,
      isTaken: false,
      isVolumeShown: true,
    });
    expect(overlayAnswer(hidden, "volumeDown", { ...onComputer, hasOffer: true })).toEqual({
      state: hidden,
      isTaken: false,
      isVolumeShown: true,
    });
  });
});

describe("when the overlay hides (D407 §6)", () => {
  const playing = { isPaused: false, isMenuOpen: false, isScrubHeld: false };
  const byPointer: OverlayState = { shown: "full", shownBy: "pointer" };

  it("hides all of it 3 s after the last press while playing, however it was shown (D411)", () => {
    expect(hideAfter(full, playing)).toBe(3000);
    expect(hideAfter(byPointer, playing)).toBe(3000);
  });

  it("never hides all of it while the film is paused", () => {
    expect(hideAfter(full, { ...playing, isPaused: true })).toBeUndefined();
  });

  it("holds all of it shown by a pointer only while paused or a menu is open, as one shown by a remote (D411)", () => {
    expect(hideAfter(byPointer, { ...playing, isPaused: true })).toBeUndefined();
    expect(hideAfter(byPointer, { ...playing, isMenuOpen: true })).toBeUndefined();
  });

  it("holds all of it while a menu is open", () => {
    expect(hideAfter(full, { ...playing, isMenuOpen: true })).toBeUndefined();
  });

  // The owner, 2026-11-15: "The hide timer should not be running while I'm holding the scrubber bar".
  it("holds whatever shows the scrub bar while it is held down, playing or paused", () => {
    const held = { ...playing, isScrubHeld: true };
    expect(hideAfter(full, held)).toBeUndefined();
    expect(hideAfter(byPointer, held)).toBeUndefined();
    expect(hideAfter(scrub, held)).toBeUndefined();
    expect(hideAfter(scrub, { ...held, isPaused: true })).toBeUndefined();
  });

  it("hides the scrub bar after 1.5 s, the film playing or paused, and nothing hidden", () => {
    expect(hideAfter(scrub, playing)).toBe(1500);
    expect(hideAfter(scrub, { ...playing, isPaused: true })).toBe(1500);
    expect(hideAfter(hidden, playing)).toBeUndefined();
  });
});

describe("which controls show (D407 §2)", () => {
  const computer: ControlsContext = {
    isTelevision: false,
    isTouch: false,
    isVolumeSettable: true,
    hasVoicesToMix: false,
    hasPrevious: false,
    hasNext: false,
    isReceiver: false,
  };

  it("shows a computer's every control but previous and next, the Sound menu for a lone audio track too", () => {
    expect(controlsShown(computer)).toEqual([
      "up",
      "seekBack",
      "play",
      "seekForward",
      "sound",
      "subtitles",
      "audio",
      "more",
      "fullScreen",
    ]);
  });

  it("shows no sound on a television, a touch screen or where the page cannot set the volume, alone", () => {
    for (const context of [
      { ...computer, isTelevision: true },
      { ...computer, isTouch: true },
      { ...computer, isVolumeSettable: false },
    ]) {
      expect(controlsShown(context)).not.toContain("sound");
      expect(controlsShown(context)).toContain("fullScreen");
    }
  });

  it("shows the sound everywhere while a session's voices mix with the film (the owner, 2026-11-07)", () => {
    for (const context of [
      { ...computer, isTelevision: true },
      { ...computer, isTouch: true },
      { ...computer, isVolumeSettable: false },
    ]) {
      expect(controlsShown({ ...context, hasVoicesToMix: true })).toContain("sound");
    }
  });

  it("shows a cast's receiver's sound on a computer alone, its remote holding it elsewhere", () => {
    const receiver = { ...computer, isReceiver: true, hasVoicesToMix: true };
    expect(controlsShown(receiver)).toContain("sound");
    expect(controlsShown({ ...receiver, isTelevision: true })).not.toContain("sound");
    expect(controlsShown({ ...receiver, isTouch: true })).not.toContain("sound");
  });

  it("shows previous and next within a sequence", () => {
    const shown = controlsShown({ ...computer, hasPrevious: true, hasNext: true });
    expect(shown).toContain("previous");
    expect(shown).toContain("next");
  });

  it("shows no way up on a cast's receiver", () => {
    expect(controlsShown({ ...computer, isReceiver: true })).not.toContain("up");
  });

  it("shows no menus on a cast's receiver (D407 §12)", () => {
    const shown = controlsShown({ ...computer, isReceiver: true });
    expect(shown).not.toContain("subtitles");
    expect(shown).not.toContain("audio");
    expect(shown).not.toContain("more");
  });

  it("shows play only where it may play and pause, and the steps only where it may seek (D555 §10)", () => {
    const watching = controlsShown({ ...computer, canPlayPause: false, canSeek: false });
    expect(watching).not.toContain("play");
    expect(watching).not.toContain("seekBack");
    expect(watching).not.toContain("seekForward");
    expect(watching).toContain("fullScreen");
    const pausing = controlsShown({ ...computer, canPlayPause: true, canSeek: false });
    expect(pausing).toContain("play");
    expect(pausing).not.toContain("seekBack");
    const seeking = controlsShown({ ...computer, canPlayPause: false, canSeek: true });
    expect(seeking).not.toContain("play");
    expect(seeking).toContain("seekBack");
    expect(seeking).toContain("seekForward");
  });
});

// The owner, 2026-11-04: "For the tap thing: agreed" (D415).
describe("a tap on the picture (D415)", () => {
  it("hides the overlay where it is up, paused or playing, and shows it where hidden", () => {
    expect(afterPictureTap(full).shown).toBe("hidden");
    expect(afterPictureTap(scrub).shown).toBe("hidden");
    expect(afterPictureTap({ ...full, shownBy: "pointer" }).shown).toBe("hidden");
    expect(afterPictureTap(hidden)).toEqual({ shown: "full", shownBy: "pointer" });
    expect(afterPictureTap({ shown: "convenience", shownBy: "remote" }).shown).toBe("full");
  });

  it("leaves a hide that a later show does not read as playing: a paused film's shown overlay stays", () => {
    const hiddenByTap = afterPictureTap(full);
    const shownAgain = afterPictureTap(hiddenByTap);
    expect(
      hideAfter(shownAgain, { isPaused: true, isMenuOpen: false, isScrubHeld: false }),
    ).toBeUndefined();
    expect(
      hideAfter(shownAgain, { isPaused: false, isMenuOpen: false, isScrubHeld: false }),
    ).toBeDefined();
  });

  it("tells the thirds of the picture", () => {
    expect(tapZoneOf(0, 300)).toBe("left");
    expect(tapZoneOf(99, 300)).toBe("left");
    expect(tapZoneOf(100, 300)).toBe("middle");
    expect(tapZoneOf(199, 300)).toBe("middle");
    expect(tapZoneOf(200, 300)).toBe("right");
  });

  it("waits on a side for a second tap, and toggles at once in the middle", () => {
    expect(tapAnswer(undefined, { zone: "left", atMs: 0 }).action).toBe("wait");
    expect(tapAnswer(undefined, { zone: "right", atMs: 0 }).action).toBe("wait");
    expect(tapAnswer(undefined, { zone: "middle", atMs: 0 })).toEqual({
      action: "toggle",
      run: undefined,
    });
  });

  it("seeks on a second tap on the same side within the wait, and stacks further taps", () => {
    const first = tapAnswer(undefined, { zone: "right", atMs: 1000 });
    const second = tapAnswer(first.run, { zone: "right", atMs: 1000 + doubleTapWaitMs });
    expect(second).toMatchObject({ action: "seek", direction: 1 });
    const third = tapAnswer(second.run, { zone: "right", atMs: 1000 + 2 * doubleTapWaitMs });
    expect(third).toMatchObject({ action: "seek", direction: 1 });
    expect(third.run?.count).toBe(3);
    const back = tapAnswer(tapAnswer(undefined, { zone: "left", atMs: 0 }).run, {
      zone: "left",
      atMs: 50,
    });
    expect(back).toMatchObject({ action: "seek", direction: -1 });
  });

  it("starts a new run after the wait, or on the other side, and has no double tap in the middle", () => {
    const first = tapAnswer(undefined, { zone: "right", atMs: 0 });
    expect(tapAnswer(first.run, { zone: "right", atMs: doubleTapWaitMs + 1 }).action).toBe("wait");
    expect(tapAnswer(first.run, { zone: "left", atMs: 10 }).action).toBe("wait");
    const middle = tapAnswer(undefined, { zone: "middle", atMs: 0 });
    expect(tapAnswer(middle.run, { zone: "middle", atMs: 10 }).action).toBe("toggle");
  });

  it("seeks 10 s and stays inside the film", () => {
    expect(doubleTapSeekTo(100, 600, 1)).toBe(110);
    expect(doubleTapSeekTo(100, 600, -1)).toBe(90);
    expect(doubleTapSeekTo(5, 600, -1)).toBe(0);
    expect(doubleTapSeekTo(595, 600, 1)).toBe(600);
    expect(doubleTapSeekTo(5, Number.NaN, 1)).toBe(15);
  });
});
