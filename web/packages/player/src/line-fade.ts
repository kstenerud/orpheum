// SPDX-License-Identifier: MPL-2.0

import { transformTag } from "./ass-text.ts";
import { changeAlong, type LineChange } from "./line-animation.ts";

/**
 * How a line fades (D689): how much of it is seen, 0 not at all to 1 wholly, before its fade-in, between
 * its fades and after its fade-out; and when each fade starts and ends, in seconds from the line's
 * start. A fade of no length is a step.
 */
export interface LineFade {
  readonly before: number;
  readonly between: number;
  readonly after: number;
  readonly inFrom: number;
  readonly inUntil: number;
  readonly outFrom: number;
  readonly outUntil: number;
}

/** `\fad(in,out)`: a line fades in from its start and out to its end, each a length in ms. */
const fadTag = /^fad\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/;

/**
 * `\fade(a1,a2,a3,t1,t2,t3,t4)`: a line is a1 transparent until t1, fades to a2 by t2, and from t3 to
 * a3 by t4, in ms from its start; an alpha is 0 for wholly seen to 255 for not at all.
 */
const fadeTag =
  /^fade\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/;

/**
 * What a fade does to a line: the window it is shown in, in seconds from its start (D654), and how it
 * fades inside it (D689), undefined for a fade of no length, which leaves it wholly seen.
 */
export interface FadedLine {
  readonly window: { readonly from: number; readonly until: number };
  readonly fade: LineFade | undefined;
}

/**
 * What a fade tag does to a line durationSeconds long; undefined for a tag that is not a fade. Simple
 * shows a fading line from the start of its fade-in until the end of its fade-out (the owner,
 * 2026-12-09, D654): `\fad`'s whole time, `\fade`'s t1 to t4; inside it the line fades (D689, D699).
 */
export function fadedBy(tag: string, durationSeconds: number): FadedLine | undefined {
  if (fadTag.test(tag)) {
    return { window: { from: 0, until: durationSeconds }, fade: lineFadeOf(tag, durationSeconds) };
  }
  const fade = fadeTag.exec(tag);
  if (fade === null) {
    return undefined;
  }
  const number = numbersOf(fade);
  return {
    window: { from: number(4) / 1000, until: number(7) / 1000 },
    fade: lineFadeOf(tag, durationSeconds),
  };
}

/** How much is seen of what an alpha of a `\fade` leaves: 1 for 0, 0 for 255. */
function seenBy(alpha: number): number {
  return 1 - Math.min(Math.max(alpha, 0), 255) / 255;
}

/**
 * The fade a tag gives a line durationSeconds long; undefined for a tag that is not a fade, or a
 * `\fad` whose lengths are both 0, which changes nothing.
 */
export function lineFadeOf(tag: string, durationSeconds: number): LineFade | undefined {
  const fad = fadTag.exec(tag);
  if (fad !== null) {
    return fadOf(numbersOf(fad), durationSeconds);
  }
  const fade = fadeTag.exec(tag);
  if (fade === null) {
    return undefined;
  }
  const number = numbersOf(fade);
  return {
    before: seenBy(number(1)),
    between: seenBy(number(2)),
    after: seenBy(number(3)),
    inFrom: number(4) / 1000,
    inUntil: number(5) / 1000,
    outFrom: number(6) / 1000,
    outUntil: number(7) / 1000,
  };
}

/** A tag's match's groups as numbers, by the group's number; 0 for one that is not a number. */
function numbersOf(match: RegExpExecArray): (group: number) => number {
  return (group) => {
    const number = Number(match[group]);
    return Number.isNaN(number) ? 0 : number;
  };
}

/** The fade of a `\fad` whose lengths number gives, in a line durationSeconds long. */
function fadOf(number: (group: number) => number, durationSeconds: number): LineFade | undefined {
  const fadeIn = number(1);
  const fadeOut = number(2);
  if (fadeIn === 0 && fadeOut === 0) {
    return undefined;
  }
  return {
    before: 0,
    between: 1,
    after: 0,
    inFrom: 0,
    inUntil: fadeIn / 1000,
    outFrom: durationSeconds - fadeOut / 1000,
    outUntil: durationSeconds,
  };
}

/** The value a share of the way from one to other. */
function partWay(one: number, other: number, share: number): number {
  return one + (other - one) * share;
}

/** How much of a line that fades so is seen, seconds from its start, as libass works a fade out. */
export function seenAt(fade: LineFade, seconds: number): number {
  if (seconds < fade.inFrom) {
    return fade.before;
  }
  if (seconds < fade.inUntil) {
    const share = (seconds - fade.inFrom) / (fade.inUntil - fade.inFrom);
    return partWay(fade.before, fade.between, share);
  }
  if (seconds < fade.outFrom) {
    return fade.between;
  }
  if (seconds < fade.outUntil) {
    const share = (seconds - fade.outFrom) / (fade.outUntil - fade.outFrom);
    return partWay(fade.between, fade.after, share);
  }
  return fade.after;
}

/** A line of the page's caption that fades: its element, and its start in the video's time. */
export interface FadingLine {
  readonly element: HTMLElement;
  readonly fade: LineFade;
  readonly startTime: number;
}

/**
 * A line's fade as the browser animates it (D699 §1): its `opacity` from the line's start, evenly
 * between its fades' starts and ends, as `seenAt` works it out; undefined for a fade over by the
 * line's start.
 */
export function fadeChangeOf(fade: LineFade): LineChange | undefined {
  return changeAlong("opacity", [fade.inFrom, fade.inUntil, fade.outFrom, fade.outUntil], {
    at: (seconds) => [seenAt(fade, seconds)],
    valueOf: ([seen = 1]) => Math.round(seen * 1000) / 1000,
  });
}

/**
 * Draws each of lines as much seen as its fade says at the video's time now, as it stands: what its
 * animation is drawn over, and all a browser that animates nothing draws (D699 §6), so a seek draws
 * it right at once.
 */
export function drawFadesAt(lines: readonly FadingLine[], now: number): void {
  for (const { element, fade, startTime } of lines) {
    element.style.opacity = String(Math.round(seenAt(fade, now - startTime) * 100) / 100);
  }
}

/** A transform's times, t1 and t2 in ms from the line's start, before its tags. */
export const transformTimes: RegExp = /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/;

/** `\alpha&H<hex>&` or `\1a&H<hex>&`, how transparent a line's text is: FF not seen at all. */
const alphaTag = /^(?:alpha|1a)\s*&?h?([0-9a-f]{1,2})/i;

/** The alpha an alpha tag gives a line's text, 0 seen whole to 255 not at all; undefined for a tag that is none. */
export function alphaOf(tag: string): number | undefined {
  const alpha = alphaTag.exec(tag);
  return alpha === null ? undefined : Number.parseInt(alpha[1] ?? "", 16);
}

/** A change of a line's alpha by a transform: to alpha, between from and until, seconds from its start. */
interface AlphaStep {
  readonly from: number;
  readonly until: number;
  readonly alpha: number;
}

/**
 * The first two changes of a line's alpha its transforms make, the line durationSeconds long and its
 * alpha alphaAtStart before them; a transform with no times runs the whole line.
 */
function alphaStepsOf(text: string, alphaAtStart: number, durationSeconds: number): AlphaStep[] {
  const steps: AlphaStep[] = [];
  let alpha = alphaAtStart;
  for (const transform of text.matchAll(transformTag)) {
    const body = transform[1] ?? "";
    const to = body
      .split("\\")
      .slice(1)
      .map((tag) => alphaOf(tag.trim()))
      .findLast((one) => one !== undefined);
    if (to === undefined || to === alpha) {
      continue;
    }
    const times = transformTimes.exec(body);
    const [from, until] =
      times === null ? [0, durationSeconds] : [Number(times[1]) / 1000, Number(times[2]) / 1000];
    steps.push({ from, until, alpha: to });
    alpha = to;
  }
  return steps.slice(0, 2);
}

/**
 * How a line fades by the transforms of its alpha (D706 §1), the line durationSeconds long and its
 * alpha alphaAtStart as its tags before any transform say: in over its first such transform's time,
 * and out over its second's, as a `\fade` would. Undefined where no transform takes time over the
 * alpha: the line blinks on and off at its window's ends (D654).
 */
export function transformFadeOf(
  text: string,
  alphaAtStart: number,
  durationSeconds: number,
): LineFade | undefined {
  const steps = alphaStepsOf(text, alphaAtStart, durationSeconds);
  const [first, second] = steps;
  if (first === undefined || steps.every((step) => step.until <= step.from)) {
    return undefined;
  }
  const between = seenBy(first.alpha);
  return {
    before: seenBy(alphaAtStart),
    between,
    after: second === undefined ? between : seenBy(second.alpha),
    inFrom: first.from,
    inUntil: first.until,
    outFrom: second?.from ?? durationSeconds,
    outUntil: second?.until ?? durationSeconds,
  };
}
