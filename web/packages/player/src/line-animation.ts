// SPDX-License-Identifier: MPL-2.0

import { movedAt, type LineMove } from "./line-move.ts";
import { ranAt, type LineInRun } from "./line-run.ts";
import { cssRotationOf, degreesAt, isTurning, turnTimesOf, type LineTurn } from "./line-turn.ts";

/** A placed line's place, as shares of the picture, and how it moves, if it does (D690). */
interface PlacedLine {
  readonly x: number;
  readonly y: number;
  readonly move?: LineMove | undefined;
  readonly run?: LineInRun | undefined;
}

/**
 * A change in a line given to the browser whole, to animate itself (D699 §1): the CSS property it
 * changes, `opacity` or `transform`, which a browser animates without laying the page out again, or
 * a colour, `color` or the `textShadow` its edge is drawn by, which it paints again without laying it
 * out (D707 §2); its keyframes along the line's time, from its start; and its length, in ms of the
 * video's time.
 */
export interface LineChange {
  readonly property: "opacity" | "transform" | "color" | "textShadow";
  readonly keyframes: Keyframe[];
  readonly durationMs: number;
}

/**
 * How far a line of an alignment is moved from its point, as shares of its own width and height:
 * `\an`'s numbering, a numeric keypad's.
 */
export function movedFromPoint(alignment: number): {
  readonly across: number;
  readonly down: number;
} {
  const column = (alignment - 1) % 3; // 0 left, 1 centre, 2 right
  const row = Math.floor((alignment - 1) / 3); // 0 bottom, 1 middle, 2 top
  return { across: [0, -0.5, -1][column] ?? -0.5, down: [-1, -0.5, 0][row] ?? -1 };
}

/**
 * How far before a time, in seconds, a change is looked at to see whether it jumps there: far less
 * than a frame, more than a number's rounding. A justified constant.
 */
const justBeforeSeconds = 1e-7;

/** How much a value may differ just before a time and at it and still be the same. */
const sameWithin = 1e-3;

/**
 * A change of property along a line's time: valueAt gives its values seconds from the line's start,
 * going evenly between the times given and jumping nowhere else, and valueOf the property's value
 * from them. A keyframe at the start and at each time, and one just before a time it jumps at, at the
 * same offset; undefined when it changes at no time after the start.
 */
export function changeAlong(
  property: LineChange["property"],
  times: readonly number[],
  values: {
    readonly at: (seconds: number) => readonly number[];
    readonly valueOf: (values: readonly number[]) => string | number;
  },
): LineChange | undefined {
  const keyTimes = [...new Set([0, ...times.filter((time) => time > 0 && Number.isFinite(time))])];
  keyTimes.sort((one, other) => one - other);
  const end = keyTimes.at(-1) ?? 0;
  if (end <= 0) {
    return undefined;
  }
  const keyframes: Keyframe[] = [];
  for (const seconds of keyTimes) {
    const offset = seconds / end;
    const now = values.at(seconds);
    const before = values.at(seconds - justBeforeSeconds);
    if (
      seconds > 0 &&
      before.some((value, index) => Math.abs(value - (now[index] ?? 0)) > sameWithin)
    ) {
      keyframes.push({ offset, [property]: values.valueOf(before) });
    }
    keyframes.push({ offset, [property]: values.valueOf(now) });
  }
  return { property, keyframes, durationMs: end * 1000 };
}

/** A length in CSS px, to a hundredth. */
function px(length: number): string {
  return `${String(Math.round(length * 100) / 100)}px`;
}

/**
 * A placed line's move and turn as one `transform` the browser animates (D699 §1), from its start,
 * the line drawn at its place seconds in (drawn.seconds), the picture shown drawn.picture: a
 * `translate()` by how far its point has gone from there, its turn's `rotate()`, and drawn.anchor,
 * which stands its alignment's point at the element's top left corner, as `placedLineIn` composes it.
 * A line turning about its own point is moved first, its turn about that point, its transform's
 * origin; one turning about its `\org` turns about that point, fixed on the screen, the move inside the
 * turn. Undefined for a line that neither moves nor turns over its time.
 */
export function placedChangeOf(
  line: { readonly at: PlacedLine; readonly turn: LineTurn | undefined },
  drawn: {
    readonly seconds: number;
    readonly picture: { readonly width: number; readonly height: number };
    readonly anchor: string;
  },
): LineChange | undefined {
  const { at, turn } = line;
  const { move, run } = at;
  if (move === undefined && run === undefined && !isTurning(turn)) {
    return undefined;
  }
  const placeAt = (seconds: number): PlacedLine => {
    const ran = run === undefined ? at : ranAt(at, run.points, seconds);
    return move === undefined ? ran : movedAt(ran, move, seconds);
  };
  const from = placeAt(drawn.seconds);
  const isAboutOwnPoint = turn?.pivot === undefined;
  const times = [
    ...(move === undefined ? [] : [move.from, move.until]),
    ...(run === undefined ? [] : run.points.map((point) => point.seconds)),
    ...(turn === undefined ? [] : turnTimesOf(turn)),
  ];
  return changeAlong("transform", times, {
    at: (seconds) => {
      const place = placeAt(seconds);
      return [
        (place.x - from.x) * drawn.picture.width,
        (place.y - from.y) * drawn.picture.height,
        turn === undefined ? 0 : degreesAt(turn, seconds),
      ];
    },
    valueOf: ([across = 0, down = 0, degrees = 0]) => {
      const moved = `translate(${px(across)}, ${px(down)})`;
      const turned = cssRotationOf(Math.round(degrees * 1000) / 1000);
      return isAboutOwnPoint
        ? `${moved} ${turned} ${drawn.anchor}`
        : `${turned} ${moved} ${drawn.anchor}`;
    },
  });
}

/**
 * A line at the foot's turn over its time as a `transform` the browser animates (D699 §1), about its
 * bottom's middle; undefined for a turn that stays.
 */
export function footTurnChangeOf(turn: LineTurn): LineChange | undefined {
  return changeAlong("transform", turnTimesOf(turn), {
    at: (seconds) => [degreesAt(turn, seconds)],
    valueOf: ([degrees = 0]) => cssRotationOf(Math.round(degrees * 1000) / 1000),
  });
}

/**
 * Whether the browser can animate element through the Web Animations interface (D699 §6). Where it
 * cannot, a line is drawn as it stands at the video's time whenever the caption is drawn, still
 * between.
 */
export function canAnimate(element: Element): boolean {
  return typeof Reflect.get(element, "animate") === "function";
}

/** A line's change the browser is animating, and the line's start in the video's time. */
interface RunningChange {
  readonly element: Element;
  readonly property: LineChange["property"];
  readonly animation: Animation;
  readonly startTime: number;
}

/**
 * HTMLMediaElement's HAVE_FUTURE_DATA: a video ready below it has not the data to play on, and its
 * time stands though it is not paused.
 */
const hasFutureData = 3;

/** Whether video's time stands: paused, or playing but waiting for data. */
function isStanding(video: HTMLVideoElement): boolean {
  return video.paused || video.readyState < hasFutureData;
}

/** The changes of a caption's lines the browser animates, kept to its video's time. */
export interface LineAnimations {
  /**
   * Gives element, a line started at startTime of the video, its change to animate, in place of its
   * change of the same property before, set to the video's time at once; nothing where the browser
   * cannot animate it.
   */
  readonly start: (element: Element, startTime: number, change: LineChange) => void;
  /**
   * Sets every change to the video's time, at its rate, held while it stands (D699 §2): called only
   * where the two can part, at a seek, pause, play, wait for data and change of rate; never at a
   * cue's change or a timer's wake, where setting a running change again would stand it back to the
   * video's time, a little behind where the browser had it, and the line would jump.
   */
  readonly keepToVideo: () => void;
  /** Ends element's changes, as its line is removed. */
  readonly stop: (element: Element) => void;
  /** Ends every change, as their lines are removed. */
  readonly cancelAll: () => void;
}

/**
 * The changes of the lines of video's caption the browser animates (D699): each an animation of the
 * Web Animations interface, run on the wall's clock, so each is set from the video's time: its
 * `currentTime` the time since its line's start, its `playbackRate` the video's, paused while the
 * video's time stands, the video's time always the truth.
 */
export function lineAnimationsOf(video: HTMLVideoElement): LineAnimations {
  let running: RunningChange[] = [];
  const keepOneToVideo = (running: RunningChange): void => {
    const { animation, startTime } = running;
    animation.playbackRate = video.playbackRate;
    // Played or paused before its time is set: play() on an animation at its end would rewind it.
    if (isStanding(video)) {
      animation.pause();
    } else {
      animation.play();
    }
    animation.currentTime = Math.max(0, (video.currentTime - startTime) * 1000);
  };
  return {
    start: (element, startTime, change) => {
      if (!canAnimate(element)) {
        return;
      }
      const before = running.filter(
        (one) => one.element === element && one.property === change.property,
      );
      for (const one of before) {
        one.animation.cancel();
      }
      const animation = element.animate(change.keyframes, {
        duration: change.durationMs,
        fill: "both",
        easing: "linear",
      });
      const started = { element, property: change.property, animation, startTime };
      running = [...running.filter((one) => !before.includes(one)), started];
      keepOneToVideo(started);
    },
    keepToVideo: () => {
      for (const one of running) {
        keepOneToVideo(one);
      }
    },
    stop: (element) => {
      for (const one of running.filter((change) => change.element === element)) {
        one.animation.cancel();
      }
      running = running.filter((change) => change.element !== element);
    },
    cancelAll: () => {
      for (const one of running) {
        one.animation.cancel();
      }
      running = [];
    },
  };
}
