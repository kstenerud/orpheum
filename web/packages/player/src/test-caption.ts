// SPDX-License-Identifier: MPL-2.0

/**
 * A video on the page, its box and picture 1000 by 500, whose time, pause, rate and readiness the test
 * sets, as playing moves them; it plays with data enough to go on until told otherwise.
 */
export function playingVideoOnPage(): HTMLVideoElement & {
  at: (seconds: number) => void;
  setPaused: (isPaused: boolean) => void;
  setReadyState: (readyState: number) => void;
} {
  const video = document.createElement("video");
  document.body.append(video);
  let currentTime = 0;
  let isPaused = false;
  let rate = 1;
  let ready = 4;
  Object.defineProperties(video, {
    currentTime: { get: () => currentTime },
    paused: { get: () => isPaused },
    playbackRate: {
      get: () => rate,
      set: (value: number) => {
        rate = value;
      },
    },
    readyState: { get: () => ready },
    clientWidth: { value: 1000 },
    clientHeight: { value: 500 },
    videoWidth: { value: 1000 },
    videoHeight: { value: 500 },
  });
  return Object.assign(video, {
    at: (seconds: number) => {
      currentTime = seconds;
    },
    setPaused: (is: boolean) => {
      isPaused = is;
    },
    setReadyState: (readyState: number) => {
      ready = readyState;
    },
  });
}

/** A text track whose active cues a test sets, its list of cues those. */
type CuesTrack = EventTarget & {
  activeCues: object[] | null;
  cues: object[] | null;
  set: (cues: object[]) => void;
};

/**
 * A hidden text track whose active cues the test sets, telling each change as the browser does; its
 * list of cues list, or else the cues set last.
 */
export function trackOf(list?: object[]): CuesTrack {
  const track: CuesTrack = Object.assign(new EventTarget(), {
    activeCues: null,
    cues: list ?? null,
    set: (cues: object[]) => {
      track.activeCues = cues;
      track.cues = list ?? cues;
      track.dispatchEvent(new Event("cuechange"));
    },
  });
  return track;
}

/** A cue 4 s long from 10 s, as a <track> loads it. */
export function cueOf(text: string): object {
  return {
    getCueAsHTML: () => {
      const parts = document.createDocumentFragment();
      parts.append(text);
      return parts;
    },
    text,
    startTime: 10,
    endTime: 14,
  };
}

/** An animation the browser was given, as the fake records it. */
export interface FakeAnimation {
  readonly element: Element;
  readonly keyframes: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  currentTime: number | null;
  playbackRate: number;
  /** "running", "paused", or "idle" once cancelled. */
  playState: string;
  readonly pause: () => void;
  readonly play: () => void;
  readonly cancel: () => void;
}

/**
 * Gives every element on the page a fake `animate`, recording each animation it starts, as the
 * browser's Web Animations interface would run it; the returned function puts the page's own back.
 */
export function recordAnimations(): {
  readonly started: FakeAnimation[];
  readonly restore: () => void;
} {
  const started: FakeAnimation[] = [];
  function animate(
    this: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ): FakeAnimation {
    const animation: FakeAnimation = {
      element: this,
      keyframes,
      options,
      currentTime: 0,
      playbackRate: 1,
      playState: "running",
      pause: () => {
        animation.playState = "paused";
      },
      play: () => {
        animation.playState = "running";
      },
      cancel: () => {
        animation.playState = "idle";
      },
    };
    started.push(animation);
    return animation;
  }
  Object.defineProperty(HTMLElement.prototype, "animate", {
    value: animate,
    configurable: true,
    writable: true,
  });
  return { started, restore: unsetAnimate };
}

/** Takes `animate` from every element on the page, as a browser without the interface has none. */
export function withoutAnimate(): () => void {
  Object.defineProperty(HTMLElement.prototype, "animate", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  return unsetAnimate;
}

/** Puts the page's own `animate` back. */
function unsetAnimate(): void {
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
}

/**
 * What a test of a caption fakes with `vi.useFakeTimers`: the timers and the page's clock,
 * `performance.now`, which a caption's steady time counts by (D708 §1), so it never reads the real
 * clock.
 */
export const fakeClock: { toFake: ("setTimeout" | "clearTimeout" | "Date" | "performance")[] } = {
  toFake: ["setTimeout", "clearTimeout", "Date", "performance"],
};
