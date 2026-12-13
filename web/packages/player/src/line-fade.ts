// SPDX-License-Identifier: MPL-2.0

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

/**
 * How often Simple works out what moves in a line, in seconds of the video (D689): the one clock every
 * line's animation steps on, ten times a second, the owner's (2026-12-13), so a weak device draws a
 * file's animation at all; a browser's every frame cost a Fire TV stick frames of the film
 * (idiosyncrasies.md).
 */
const animationStepSeconds = 0.1;

/** A line of the page's caption that fades: its element, and its start in the video's time. */
export interface FadingLine {
  readonly element: HTMLElement;
  readonly fade: LineFade;
  readonly startTime: number;
}

/** The clock's next step after the video's time now: the next whole multiple of its step. */
function nextStepAfter(now: number): number {
  // A time a hair short of a step, as a timer leaves it, is taken as on it.
  return (Math.floor(now / animationStepSeconds + 0.001) + 1) * animationStepSeconds;
}

/**
 * The video's time a line started at startTime, fading so, next changes at after now: the clock's
 * next step while it is fading, else the start of its next fade, undefined once it has none.
 */
function nextChangeOf(fade: LineFade, startTime: number, now: number): number | undefined {
  const seconds = now - startTime;
  if (seconds < fade.inFrom) {
    return startTime + fade.inFrom;
  }
  if (seconds < fade.inUntil) {
    return nextStepAfter(now);
  }
  if (seconds < fade.outFrom) {
    return startTime + fade.outFrom;
  }
  return seconds < fade.outUntil ? nextStepAfter(now) : undefined;
}

/**
 * Draws each of lines as much seen as its fade says at the video's time now, so a seek draws it right
 * at once; the video's time it next changes at, undefined when none is still to: the clock's next step
 * while one is fading, else the start of the next fade.
 */
export function fadeLinesAt(lines: readonly FadingLine[], now: number): number | undefined {
  let next: number | undefined;
  for (const { element, fade, startTime } of lines) {
    const seconds = now - startTime;
    element.style.opacity = String(Math.round(seenAt(fade, seconds) * 100) / 100);
    const changesAt = nextChangeOf(fade, startTime, now);
    if (changesAt !== undefined) {
      next = Math.min(next ?? changesAt, changesAt);
    }
  }
  return next;
}
