// SPDX-License-Identifier: MPL-2.0

import type { PlacedLine, SimpleLines } from "./subtitle-styling.ts";
import { earliest, waitForTimeOf, type TimeWake } from "./video-time-wait.ts";
import { stepAtOrAfter } from "./animation-clock.ts";
import { steadyTimeOf } from "./steady-time.ts";
import { isInPictureInPicture } from "./hidden.ts";
import { movedAt } from "./line-move.ts";
import { sizeShape } from "./line-shape.ts";
import { ranAt } from "./line-run.ts";
import { cssRotationOf, degreesAt, isTurning, turnedBoxOf, type LineTurn } from "./line-turn.ts";
import {
  canAnimate,
  lineAnimationsOf,
  movedFromPoint,
  placedChangeOf,
  type LineAnimations,
} from "./line-animation.ts";
import {
  drawLinesAt,
  placedAmong,
  showLines,
  shownCuesOf,
  type CueListTrack,
  type CueLine,
  type PlacedCaptionLine,
} from "./page-caption-lines.ts";

/** A width and a height, in CSS px. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A rectangle inside a video's box, from the box's top left corner, in CSS px. */
export interface Rectangle extends Size {
  readonly left: number;
  readonly top: number;
}

/**
 * Where a video's picture stands in the video's box: the picture, picture.width by picture.height,
 * as large as fits, centred, as a video draws it (object-fit contain, a video's default), black
 * above and below it or beside it. The whole box while the picture's size is not known yet.
 */
export function pictureIn(box: Size, picture: Size): Rectangle {
  if (picture.width <= 0 || picture.height <= 0) {
    return { left: 0, top: 0, width: box.width, height: box.height };
  }
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}

/**
 * The share of the picture's shorter side a caption's letters take, as Chromium and Firefox size
 * their own captions (a twentieth, measured on Silk, Chrome and Firefox, 2026-12-03), so it scales
 * with the picture. A justified constant, a share.
 */
const fontShareOfShortSide = 0.05;

/**
 * The share of the picture's height kept clear under a caption standing on the picture: television's
 * title-safe margin, a twentieth from each edge, for a page that names no other. A justified constant,
 * a share.
 */
const marginShareOfPicture = 0.05;

/** How a page has its caption drawn. */
export interface CaptionLook {
  /** The class its element has, by which the page's stylesheet dresses it. */
  readonly className: string;
  /**
   * The share of the picture's height kept clear under it; a twentieth when the page names none. A
   * Chromecast's is less (the owner, 2026-12-03).
   */
  readonly marginShare?: number | undefined;
  /**
   * The least room kept under it from the box's bottom edge, in CSS px, read as it is placed: a
   * television's bottom margin, where the set cuts off more than the picture's margin keeps clear
   * (D814 C14); none when the page names none.
   */
  readonly leastRoomBelow?: (() => number) | undefined;
  /**
   * A track drawn Simple (D616 §3): its lines placed by `\pos` and those left out; undefined for
   * every line at the foot.
   */
  readonly simple?: SimpleLines | undefined;
}

/** Where the page's caption stands in a video's box, in CSS px from the box's top left corner. */
export interface CaptionPlace {
  readonly left: number;
  /** Its width, which its lines wrap within: the picture's. */
  readonly width: number;
  /** Where its bottom edge stands, from the box's top. */
  readonly bottom: number;
  readonly fontSize: number;
}

/**
 * Where the page's caption stands over a video whose box is box and whose picture is picture
 * (D612): across the picture's width, its bottom a margin above the picture's bottom edge, so on a
 * phone held upright it is on the picture, not in the black under it. It stays there while the page's
 * controls show over it (D701 §4). The margin is marginShare of the picture's height, a twentieth
 * when none is named, or leastBelow from the box's bottom where that is higher (D814 C14).
 */
export function captionPlaceIn(
  box: Size,
  picture: Size,
  room: {
    readonly marginShare?: number | undefined;
    readonly leastBelow?: number | undefined;
  } = {},
): CaptionPlace {
  const { marginShare = marginShareOfPicture, leastBelow = 0 } = room;
  const shown = pictureIn(box, picture);
  return {
    left: shown.left,
    width: shown.width,
    bottom: Math.min(shown.top + shown.height * (1 - marginShare), box.height - leastBelow),
    fontSize: Math.min(shown.width, shown.height) * fontShareOfShortSide,
  };
}

/**
 * Where a placed line's point stands in a video's box, the picture being shown (D616 §3), and how far
 * the line is moved from it, as shares of its own width and height, so its alignment's point is
 * there: `\an`'s numbering, a numeric keypad's. The move is a `transform`, not the `translate`
 * property, which the Chromecast's Chrome 90 has not: there a placed line kept its class's move and
 * stood a line's height above its point, its top line off the screen (the lead's Chromecast,
 * 2026-12-09).
 *
 * A line with turn turns about the screen's axis, once, as it is placed: a `rotate()` before
 * the move, so the move stands its point at the element's top left corner first and the turn then
 * turns the box about its transform origin, which is that corner, the point, or with `\org` that
 * point, from the corner. A level line's transform is the move alone, and it has no origin of its own.
 */
export function placedLineIn(
  shown: Rectangle,
  at: PlacedLine,
  turn?: LineTurn,
): {
  readonly left: number;
  readonly top: number;
  readonly transform: string;
  readonly transformOrigin?: string;
} {
  const left = shown.left + at.x * shown.width;
  const top = shown.top + at.y * shown.height;
  const move = anchorMoveOf(at.alignment);
  if (turn === undefined) {
    return { left, top, transform: move };
  }
  const pivot = pivotIn(shown, { left, top }, turn);
  return {
    left,
    top,
    transform: `${cssRotationOf(turn.degrees)} ${move}`,
    transformOrigin: `${String(pivot.left - left)}px ${String(pivot.top - top)}px`,
  };
}

/**
 * The point a placed line turns about, in CSS px in the video's box: its `\org`'s on the
 * picture shown, else its own point.
 */
function pivotIn(
  shown: Rectangle,
  point: { readonly left: number; readonly top: number },
  turn: LineTurn,
): { readonly left: number; readonly top: number } {
  return turn.pivot === undefined
    ? point
    : {
        left: shown.left + turn.pivot.x * shown.width,
        top: shown.top + turn.pivot.y * shown.height,
      };
}

/**
 * The `translate()` that moves a line of an alignment from its point, by shares of its own width and
 * height, so its alignment's point stands at the element's top left corner.
 */
function anchorMoveOf(alignment: number): string {
  const moved = movedFromPoint(alignment);
  return `translate(${String(moved.across * 100)}%, ${String(moved.down * 100)}%)`;
}

/**
 * How far a placed line's box is moved to lie on the picture shown (D616 §3): the page's caption is
 * larger than most signs' own lettering, so a line at its author's point can run past an edge, where
 * nobody reads it. A box wider or taller than the picture keeps its left or top edge on it.
 */
export function movedOntoPicture(
  shown: Rectangle,
  box: Rectangle,
): { readonly across: number; readonly down: number } {
  // How far a span of a length starting at start moves to lie in the room from an edge.
  const within = (start: number, length: number, edge: { from: number; room: number }): number =>
    Math.max(edge.from, Math.min(start, edge.from + edge.room - length)) - start;
  return {
    across: within(box.left, box.width, { from: shown.left, room: shown.width }),
    down: within(box.top, box.height, { from: shown.top, room: shown.height }),
  };
}

/**
 * Where a line placed by its alignment alone stands in its place's stack (D659 §4): its place's key,
 * and how far, in CSS px downward from the place, the stack reaches with it: below the place for a
 * stack downward, above it, negative, for one upward.
 */
interface Stacked {
  readonly place: string;
  readonly reach: number;
}

/**
 * The key of a line's place, where lines stack, for a line placed by its alignment alone; undefined
 * for a line placed by `\pos` or `\move`, which stands at its file's point whatever it lies over
 * (D700) and stacks with none.
 */
function stackPlaceOf(at: PlacedLine): string | undefined {
  return at.isByAlignment === true
    ? `${String(at.x)} ${String(at.y)} ${String(at.alignment)}`
    : undefined;
}

/** How far the stack at place reaches among stacked, downward or, isUpward, upward; 0 for none. */
function reachOf(stacked: readonly Stacked[], place: string, isUpward: boolean): number {
  const reaches = stacked.filter((one) => one.place === place).map((one) => one.reach);
  return isUpward ? Math.min(0, ...reaches) : Math.max(0, ...reaches);
}

/**
 * Stands line's element at the place point gives it on the picture shown, the caption's size, its
 * move from its point, turn and origin; its size, measured once it has it.
 */
function sizedAtPoint(
  line: PlacedCaptionLine,
  point: ReturnType<typeof placedLineIn>,
  shown: Rectangle & { readonly fontSize: number },
): Size {
  const { style } = line.element;
  // The class's own move, either property's, gives way to the line's.
  style.translate = "none";
  style.transform = point.transform;
  if (point.transformOrigin !== undefined) {
    style.transformOrigin = point.transformOrigin;
  }
  style.width = "max-content";
  style.maxWidth = `${String(shown.width)}px`;
  style.fontSize = `${String(shown.fontSize)}px`;
  if (line.shape !== undefined) {
    sizeShape(line.shape.element, line.shape.drawn, shown);
  }
  return { width: line.element.offsetWidth, height: line.element.offsetHeight };
}

/**
 * Puts each placed line at its point on the picture shown in video's box, the caption's size, moved
 * onto the picture, and nowhere else: a line overlapping another, or the foot caption, stays where
 * its file says (D700); only lines placed by their alignment alone stack at their place, after
 * caption.stacked, those already put there (D659 §4). A line that moves or turns is put by where it
 * stands at the video's time now, and its move and turn from there are given to animations to
 * animate (D699 §1); it is not put again as it goes. Where each line stands in its place's stack, in
 * their order; undefined for one that stacks with none.
 */
function placeLines(
  placed: readonly PlacedCaptionLine[],
  shown: Rectangle & { readonly fontSize: number },
  caption: {
    readonly video: HTMLVideoElement;
    /** The video's time now, the caption's steady time (D708 §1). */
    readonly now: number;
    readonly animations: LineAnimations;
    readonly stacked: readonly Stacked[];
  },
): (Stacked | undefined)[] {
  const { video, now, animations } = caption;
  const stacked = [...caption.stacked];
  return placed.map((line) => {
    const { at, turn } = standingNowOf(line, now);
    const point = placedLineIn(shown, at, turn);
    const change = placedChangeOf(line, {
      seconds: now - line.startTime,
      picture: shown,
      anchor: anchorMoveOf(at.alignment),
    });
    if (change !== undefined) {
      animations.start(line.element, line.startTime, change);
    }
    const { width, height } = sizedAtPoint(line, point, shown);
    const moved = movedFromPoint(at.alignment);
    const level = {
      left: point.left + moved.across * width,
      top: point.top + moved.down * height,
      width,
      height,
    };
    // A turned line is kept on the picture by the upright box it takes turned; its moves carry its
    // pivot with it.
    const byPoint =
      turn === undefined ? level : turnedBoxOf(level, pivotIn(shown, point, turn), turn.degrees);
    const onto = movedOntoPicture(shown, byPoint);
    const place = stackPlaceOf(line.at);
    const isUpward = at.alignment <= 3;
    const from = place === undefined ? 0 : reachOf(stacked, place, isUpward);
    const { style } = line.element;
    style.left = `${String(video.offsetLeft + point.left + onto.across)}px`;
    style.top = `${String(video.offsetTop + point.top + onto.down + from)}px`;
    const own =
      place === undefined ? undefined : { place, reach: from + (isUpward ? -height : height) };
    if (own !== undefined) {
      stacked.push(own);
    }
    return own;
  });
}

/**
 * Where line stands at the video's time now and how it is turned: its place, or where its move has
 * taken it (D690), and its turn, as far as it has turned over its time (D699).
 */
function standingNowOf(
  line: PlacedCaptionLine,
  now: number,
): { readonly at: PlacedLine; readonly turn: LineTurn | undefined } {
  const seconds = now - line.startTime;
  const { move, run } = line.at;
  const ran = run === undefined ? line.at : ranAt(line.at, run.points, seconds);
  return {
    at: move === undefined ? ran : movedAt(ran, move, seconds),
    turn:
      line.turn === undefined
        ? undefined
        : { ...line.turn, degrees: degreesAt(line.turn, seconds) },
  };
}

/** Whether a placed line moves or turns over its time, so stands elsewhere as it shows. */
function isGoing(line: PlacedCaptionLine): boolean {
  return line.at.move !== undefined || line.at.run !== undefined || isTurning(line.turn);
}

/** The page's caption's element, of className, hidden, after video in its box. */
function captionElementBeside(video: HTMLVideoElement, className: string): HTMLElement {
  const element = video.ownerDocument.createElement("div");
  element.className = className;
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  video.after(element);
  return element;
}

/**
 * Calls place as video's picture or box changes size, or the video moves in the box both stand in;
 * returns how to stop.
 */
function followSizeOf(video: HTMLVideoElement, place: () => void): () => void {
  // The picture's size arrives with the metadata, and changes with a quality of another shape.
  video.addEventListener("loadedmetadata", place);
  video.addEventListener("resize", place);
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : undefined;
  observer?.observe(video);
  // The box both stand in: a resize that moves the video in it without resizing it moves the caption.
  if (video.offsetParent !== null) {
    observer?.observe(video.offsetParent);
  }
  return () => {
    video.removeEventListener("loadedmetadata", place);
    video.removeEventListener("resize", place);
    observer?.disconnect();
  };
}

/** Puts the foot caption, element, at its place over video, at. */
function placeFoot(element: HTMLElement, video: HTMLVideoElement, at: CaptionPlace): void {
  // Against the box the video and the caption both stand in, the stage.
  Object.assign(element.style, {
    left: `${String(video.offsetLeft + at.left)}px`,
    top: `${String(video.offsetTop + at.bottom)}px`,
    width: `${String(at.width)}px`,
    fontSize: `${String(at.fontSize)}px`,
  });
}

/** Places a page's caption and its placed lines, remembering where each line stacked. */
interface CaptionPlacer {
  /** Puts the foot caption and every one of placed at their places, as the picture's size changes. */
  readonly placeAll: (placed: readonly PlacedCaptionLine[]) => void;
  /**
   * Puts the foot caption at its place again, and each of made, placed lines newly drawn, at theirs,
   * stacked after kept, the placed lines still shown, which stay where they were put (D659 §4).
   */
  readonly placeMade: (
    kept: readonly PlacedCaptionLine[],
    made: readonly PlacedCaptionLine[],
  ) => void;
}

/**
 * The placer of the caption, element, over video, drawn as look says, its lines' moves and turns given to animations, each placed
 * as it stands at time(), the caption's steady time (D708 §1).
 */
function captionPlacerOf(
  video: HTMLVideoElement,
  element: HTMLElement,
  drawing: {
    readonly look: CaptionLook;
    readonly animations: LineAnimations;
    readonly time: () => number;
  },
): CaptionPlacer {
  const { look, animations } = drawing;
  let stackedBy = new Map<HTMLElement, Stacked>();
  // Puts placed, stacked after kept, remembering where each stacked.
  const placeAfter = (
    placed: readonly PlacedCaptionLine[],
    kept: ReadonlyMap<HTMLElement, Stacked>,
  ): void => {
    const box = { width: video.clientWidth, height: video.clientHeight };
    const picture = { width: video.videoWidth, height: video.videoHeight };
    const at = captionPlaceIn(box, picture, {
      marginShare: look.marginShare,
      leastBelow: look.leastRoomBelow?.(),
    });
    placeFoot(element, video, at);
    const shown = { ...pictureIn(box, picture), fontSize: at.fontSize };
    const stacked = placeLines(placed, shown, {
      video,
      now: drawing.time(),
      animations,
      stacked: [...kept.values()],
    });
    stackedBy = new Map(kept);
    placed.forEach((line, index) => {
      const own = stacked[index];
      if (own !== undefined) {
        stackedBy.set(line.element, own);
      }
    });
  };
  return {
    placeAll: (placed) => {
      placeAfter(placed, new Map());
    },
    placeMade: (kept, made) => {
      const keptStacked = new Map<HTMLElement, Stacked>();
      for (const line of kept) {
        const own = stackedBy.get(line.element);
        if (own !== undefined) {
          keptStacked.set(line.element, own);
        }
      }
      placeAfter(made, keptStacked);
    },
  };
}

/**
 * The video's time a caption is drawn at (D708 §1): its steady time, by the page's clock, read once as
 * a draw begins and the same through that draw, so its lines, their animations and the timer agree on
 * it; read anew outside a draw.
 */
interface DrawnTime {
  readonly now: () => number;
  /** Calls draw with the video's time now, which now() also gives until draw returns. */
  readonly drawAt: (draw: (now: number) => void) => void;
  readonly stop: () => void;
}

/** The time video's caption is drawn at; onAhead is called when a reading moves it on (D708 §1). */
function drawnTimeOf(video: HTMLVideoElement, onAhead: () => void): DrawnTime {
  const steady = steadyTimeOf(video, () => performance.now(), onAhead);
  let drawing: number | undefined;
  return {
    now: () => drawing ?? steady.now(),
    drawAt: (draw) => {
      drawing = steady.now();
      try {
        draw(drawing);
      } finally {
        drawing = undefined;
      }
    },
    stop: steady.stop,
  };
}

/** The parts of a caption a draw changes. */
interface CaptionParts {
  readonly element: HTMLElement;
  readonly animations: LineAnimations;
  readonly placer: ReturnType<typeof captionPlacerOf>;
}

/** Draws shown in the caption's element over its lines before, placing what changed; the lines now. */
function linesDrawn(
  parts: CaptionParts,
  shown: Parameters<typeof showLines>[1],
  before: CueLine[],
): CueLine[] {
  const changed = showLines(parts.element, shown, { before, animations: parts.animations });
  if (changed !== undefined) {
    parts.placer.placeMade(changed.keptPlaced, changed.madePlaced);
  }
  const lines = changed?.lines ?? before;
  // Where the browser animates nothing, at each draw while a line moves or turns, which stands it
  // where it is then, still between (D699 §6).
  if (!canAnimate(parts.element) && placedAmong(lines).some(isGoing)) {
    parts.placer.placeAll(placedAmong(lines));
  }
  return lines;
}

/** The page's own caption over a video (D612), and how to move it above the controls or remove it. */
export interface PageCaption {
  readonly remove: () => void;
}

/**
 * Draws the cues due on track as the page's own caption over video, an element beside it in its
 * positioned box (D612): text, not a layer over the picture, which on a Fire TV stick in Silk costs
 * frames as JASSUB's canvas did (idiosyncrasies.md). It is placed by captionPlaceIn as the video's
 * box, its picture's size and the controls' cover change, never each frame. Its words are the cues
 * the track's list has due at the video's steady time (D708), the offset already in the cues' times,
 * not the cues the browser calls active: a timer waits for the next cue's start or a shown one's end,
 * also while none is shown, and a cuechange draws it too, as cues load. It takes no pointer and no focus, and is
 * hidden from a screen reader: the page's caption repeats what the film says to those who cannot
 * hear it, as the browser's own captions are not read out either. In the video's own fullscreen
 * nothing the page draws is seen, and the browser shows the track instead (FullscreenCaptions); so
 * too in its picture-in-picture window, where the page's caption draws nothing. The
 * element has look's class, by which the page's stylesheet dresses it, its lines spans in it.
 *
 * With look.simple, a track drawn Simple (D616 §3): a cue placed by `\pos` is an element of its own, of
 * the same class and `<class>--placed`, its point at its place on the picture, at most
 * mostPlacedLines at once, the caption's size and look; it stays where it is put while the controls
 * show. A cue that is a drawing is left out. Every other cue is a line at the foot, as without.
 * A cue that fades, at its place or at the foot, is drawn only inside its window (D653): while one is
 * due, the timer waits for the video's time to reach its next showing or hiding, worked out from the
 * steady time and playbackRate, and a seek, a pause, a play or a change of rate works it out anew; no
 * timer runs while the video is paused. A cue whose colours Simple read is drawn
 * in them, its outline's in place of the caption's dark edge (D656 §1); a karaoke cue's syllables light
 * each at its time, on the same timer (D656 §2), each change drawn at the clock's step at or after it
 * (D691). A cue's fade (D689), its move (D690) and its turn over its time are given to the browser
 * whole as it is first drawn, to animate itself (D699), aimed at the video's time then and again only
 * at a seek, pause, play, wait for data or change of rate, held while the video's time stands; no
 * timer wakes for them. A cue still shown keeps its line, the same elements and the same animations,
 * however often the caption is drawn: another cue's coming or going, or the timer, leaves it be.
 * Where the browser animates nothing, such a line is drawn as it stands whenever the caption is
 * drawn, still between.
 */
export function drawPageCaption(
  video: HTMLVideoElement,
  track: CueListTrack,
  look: CaptionLook,
): PageCaption {
  const element = captionElementBeside(video, look.className);
  let lines: CueLine[] = [];
  // Before the wait for the video's time, so a seek takes a new reading before the draw it wakes.
  // A reading that moves the time on is drawn as a timer's wake is: what was waited for may be due.
  const drawn = drawnTimeOf(video, () => {
    draw("timer");
  });
  const animations = lineAnimationsOf(video, drawn.now);
  const placer = captionPlacerOf(video, element, {
    look,
    animations,
    time: drawn.now,
  });
  const placeAll = (): void => {
    placer.placeAll(placedAmong(lines));
  };
  // At a cuechange (as cues load, too), a seek, pause, play, wait for data or change of rate, and at
  // the timer; then waits for a cue's next start or end, its next showing or hiding, or a karaoke
  // syllable's (D708 §2).
  const draw = (wake: TimeWake | "cues"): void => {
    drawn.drawAt((now) => {
      // In the browser's picture-in-picture window the browser shows the track (FullscreenCaptions),
      // and the page's caption would stand alone over the place the video left.
      const shown = isInPictureInPicture(video, video.ownerDocument)
        ? { cues: [], nextChange: undefined }
        : shownCuesOf(track, look.simple, now);
      lines = linesDrawn({ element, animations, placer }, shown, lines);
      const next = earliest(shown.nextChange, drawLinesAt(lines, now));
      // Only where the video's time and the wall's clock can part (D699 §2).
      if (wake === "video") {
        animations.keepToVideo();
      }
      // Whatever changes next, and whenever it is due, is drawn at the clock's step (D691).
      time.waitFor(next === undefined ? undefined : stepAtOrAfter(next));
    });
  };
  const time = waitForTimeOf(video, drawn.now, draw);
  const onCueChange = (): void => {
    draw("cues");
  };
  track.addEventListener("cuechange", onCueChange);
  video.addEventListener("enterpictureinpicture", onCueChange);
  video.addEventListener("leavepictureinpicture", onCueChange);
  video.addEventListener("webkitpresentationmodechanged", onCueChange);
  const stopFollowingSize = followSizeOf(video, placeAll);
  placeAll();
  onCueChange();
  return {
    remove: () => {
      track.removeEventListener("cuechange", onCueChange);
      video.removeEventListener("enterpictureinpicture", onCueChange);
      video.removeEventListener("leavepictureinpicture", onCueChange);
      video.removeEventListener("webkitpresentationmodechanged", onCueChange);
      time.stop();
      drawn.stop();
      stopFollowingSize();
      animations.cancelAll();
      element.remove();
      for (const line of placedAmong(lines)) {
        line.element.remove();
      }
    },
  };
}
