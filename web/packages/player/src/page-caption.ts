// SPDX-License-Identifier: MPL-2.0

import type { PlacedLine, SimpleLines } from "./subtitle-styling.ts";
import { earliest, waitForTimeOf, type TimeWake } from "./video-time-wait.ts";
import { stepAtOrAfter } from "./animation-clock.ts";
import { movedAt } from "./line-move.ts";
import { clearedOf } from "./page-caption-clearing.ts";
import { cssRotationOf, degreesAt, isTurning, turnedBoxOf, type LineTurn } from "./line-turn.ts";
import {
  canAnimate,
  lineAnimationsOf,
  placedChangeOf,
  type LineAnimations,
} from "./line-animation.ts";
import {
  drawLinesAt,
  placedAmong,
  showLines,
  shownCuesOf,
  type ActiveCuesTrack,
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
   * A track drawn Simple (D616 §3): its lines placed by `\pos` and those left out; undefined for
   * every line at the foot.
   */
  readonly simple?: SimpleLines | undefined;
}

/**
 * The most of the video's height the page's controls may lift a caption by, from the bottom: a page
 * whose controls cover more still shows the caption, near the top. A justified constant, a share.
 */
const mostCoveredShare = 0.9;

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
 * phone held upright it is on the picture, not in the black under it; or, while the page's controls
 * cover clear.coveredShare of the box's height from its bottom, above them, whichever is higher. The
 * margin is clear.marginShare of the picture's height, a twentieth when none is named.
 */
export function captionPlaceIn(
  box: Size,
  picture: Size,
  clear: { readonly coveredShare: number; readonly marginShare?: number | undefined },
): CaptionPlace {
  const { coveredShare, marginShare = marginShareOfPicture } = clear;
  const shown = pictureIn(box, picture);
  const covered = Math.min(Math.max(coveredShare, 0), mostCoveredShare);
  const onPicture = shown.top + shown.height * (1 - marginShare);
  const aboveControls = box.height * (1 - covered);
  return {
    left: shown.left,
    width: shown.width,
    bottom: Math.min(onPicture, aboveControls),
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
 * How far a line of an alignment is moved from its point, as shares of its own width and height:
 * `\an`'s numbering, a numeric keypad's.
 */
function movedFromPoint(alignment: number): { readonly across: number; readonly down: number } {
  const column = (alignment - 1) % 3; // 0 left, 1 centre, 2 right
  const row = Math.floor((alignment - 1) / 3); // 0 bottom, 1 middle, 2 top
  return { across: [0, -0.5, -1][column] ?? -0.5, down: [-1, -0.5, 0][row] ?? -1 };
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

/** The box of a line already put, the place its file gave it and its words; the foot caption has neither. */
interface PutLine extends Rectangle {
  readonly line: { readonly at: PlacedLine; readonly words: string } | undefined;
}

/**
 * Whether a line already put is line again: the same words at the very point, by the same alignment.
 * A file draws one line so in layers, or fading in over itself fading out, and means them to lie
 * over each other (D691).
 */
function isSameLine(put: PutLine["line"], line: { at: PlacedLine; words: string }): boolean {
  return (
    put?.words === line.words &&
    put.at.x === line.at.x &&
    put.at.y === line.at.y &&
    put.at.alignment === line.at.alignment
  );
}

/**
 * Puts each placed line at its point on the picture shown in video's box, the caption's size, moved
 * onto the picture and then clear of the lines put before, caption.putBefore (the foot caption's box
 * and placed lines already put), and of the placed lines before it (`clearedOf`, D660). A line that
 * moves or turns is put by where it stands at the video's time now, and its move and turn from there
 * are given to animations to animate (D699 §1); it is not put again as it goes. The boxes the lines
 * were put at, in their order.
 */
function placeLines(
  placed: readonly PlacedCaptionLine[],
  shown: Rectangle & { readonly fontSize: number },
  caption: {
    readonly video: HTMLVideoElement;
    readonly animations: LineAnimations;
    readonly putBefore: readonly PutLine[];
  },
): PutLine[] {
  const { video, animations, putBefore } = caption;
  const putSoFar: PutLine[] = [...putBefore];
  for (const line of placed) {
    const { at, turn } = standingNowOf(line, video.currentTime);
    const point = placedLineIn(shown, at, turn);
    const change = placedChangeOf(line, {
      seconds: video.currentTime - line.startTime,
      picture: shown,
      anchor: anchorMoveOf(at.alignment),
    });
    if (change !== undefined) {
      animations.start(line.element, line.startTime, change);
    }
    // The class's own move, either property's, gives way to the line's.
    line.element.style.translate = "none";
    line.element.style.transform = point.transform;
    if (point.transformOrigin !== undefined) {
      line.element.style.transformOrigin = point.transformOrigin;
    }
    line.element.style.width = "max-content";
    line.element.style.maxWidth = `${String(shown.width)}px`;
    line.element.style.fontSize = `${String(shown.fontSize)}px`;
    // Measured once it has its size: its box by its point, moved onto the picture, then clear.
    const width = line.element.offsetWidth;
    const height = line.element.offsetHeight;
    const moved = movedFromPoint(at.alignment);
    const level = {
      left: point.left + moved.across * width,
      top: point.top + moved.down * height,
      width,
      height,
    };
    // A turned line is kept on the picture and clear by the upright box it takes turned; its
    // moves carry its pivot with it.
    const byPoint =
      turn === undefined ? level : turnedBoxOf(level, pivotIn(shown, point, turn), turn.degrees);
    const onto = movedOntoPicture(shown, byPoint);
    const box = { ...byPoint, left: byPoint.left + onto.across, top: byPoint.top + onto.down };
    // It is not moved clear of itself drawn again at its point, which its file means it to lie over.
    const own = { at, words: line.element.textContent };
    const apart = putSoFar.filter((other) => !isSameLine(other.line, own));
    const down = onto.down + clearedOf({ box, isUpward: at.alignment <= 3 }, apart, shown);
    putSoFar.push({ ...box, top: byPoint.top + down, line: own });
    line.element.style.left = `${String(video.offsetLeft + point.left + onto.across)}px`;
    line.element.style.top = `${String(video.offsetTop + point.top + down)}px`;
  }
  return putSoFar.slice(putBefore.length);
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
  const { move } = line.at;
  return {
    at: move === undefined ? line.at : movedAt(line.at, move, seconds),
    turn:
      line.turn === undefined
        ? undefined
        : { ...line.turn, degrees: degreesAt(line.turn, seconds) },
  };
}

/** Whether a placed line moves or turns over its time, so stands elsewhere as it shows. */
function isGoing(line: PlacedCaptionLine): boolean {
  return line.at.move !== undefined || isTurning(line.turn);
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

/**
 * Puts the foot caption, element, at its place over video, at; returns its box while it shows, which
 * placed lines keep clear of (D660), undefined while it is hidden.
 */
function placeFoot(
  element: HTMLElement,
  video: HTMLVideoElement,
  at: CaptionPlace,
): Rectangle | undefined {
  // Against the box the video and the caption both stand in, the stage.
  Object.assign(element.style, {
    left: `${String(video.offsetLeft + at.left)}px`,
    top: `${String(video.offsetTop + at.bottom)}px`,
    width: `${String(at.width)}px`,
    fontSize: `${String(at.fontSize)}px`,
  });
  if (element.hasAttribute("hidden")) {
    return undefined;
  }
  // Where layout gives its words no box (a DOM without layout), the whole of it: across the
  // picture's width, standing up from its bottom edge by its height.
  const height = element.offsetHeight;
  return (
    wordsBoxOf(element, video) ?? {
      left: at.left,
      top: at.bottom - height,
      width: at.width,
      height,
    }
  );
}

/**
 * The box of the foot caption's words (D660), in CSS px from video's box's top left corner, as a
 * placed line's box is: the union of each line's words, a Range over each line's contents, never over
 * the caption's, whose lines are blocks the caption's width and would be counted whole. Client rects,
 * so the caption's own move up by its height is in them. Undefined where layout gives none.
 */
function wordsBoxOf(element: HTMLElement, video: HTMLVideoElement): Rectangle | undefined {
  const range = element.ownerDocument.createRange();
  const boxes = [...element.children]
    .map((line) => {
      range.selectNodeContents(line);
      return range.getBoundingClientRect();
    })
    .filter((box) => box.width > 0 && box.height > 0);
  if (boxes.length === 0) {
    return undefined;
  }
  const from = video.getBoundingClientRect();
  const left = Math.min(...boxes.map((box) => box.left));
  const top = Math.min(...boxes.map((box) => box.top));
  return {
    left: left - from.left,
    top: top - from.top,
    width: Math.max(...boxes.map((box) => box.right)) - left,
    height: Math.max(...boxes.map((box) => box.bottom)) - top,
  };
}

/** Places a page's caption and its placed lines, remembering where it put each placed line. */
interface CaptionPlacer {
  /** Puts the foot caption and every one of placed at their places, as the picture's size changes. */
  readonly placeAll: (placed: readonly PlacedCaptionLine[]) => void;
  /**
   * Puts the foot caption at its place again, and each of made, placed lines newly drawn, at theirs,
   * clear of the foot caption's words and of kept, the placed lines still shown, which stay where
   * they were put (D660).
   */
  readonly placeMade: (
    kept: readonly PlacedCaptionLine[],
    made: readonly PlacedCaptionLine[],
  ) => void;
}

/**
 * The placer of the caption, element, over video, drawn as look says, the controls covering
 * coveredShare() of the video's height, its lines' moves and turns given to animations.
 */
function captionPlacerOf(
  video: HTMLVideoElement,
  element: HTMLElement,
  drawing: {
    readonly look: CaptionLook;
    readonly animations: LineAnimations;
    readonly coveredShare: () => number;
  },
): CaptionPlacer {
  const { look, animations } = drawing;
  let put = new Map<HTMLElement, PutLine>();
  // Puts placed clear of the foot caption, put first, and of kept, remembering where each was put.
  const placeBeside = (
    placed: readonly PlacedCaptionLine[],
    kept: ReadonlyMap<HTMLElement, PutLine>,
  ): void => {
    const box = { width: video.clientWidth, height: video.clientHeight };
    const picture = { width: video.videoWidth, height: video.videoHeight };
    const clear = { coveredShare: drawing.coveredShare(), marginShare: look.marginShare };
    const at = captionPlaceIn(box, picture, clear);
    const foot = placeFoot(element, video, at);
    const putBefore = [
      ...(foot === undefined ? [] : [{ ...foot, line: undefined }]),
      ...kept.values(),
    ];
    const shown = { ...pictureIn(box, picture), fontSize: at.fontSize };
    const boxes = placeLines(placed, shown, { video, animations, putBefore });
    put = new Map(kept);
    placed.forEach((line, index) => {
      const lineBox = boxes[index];
      if (lineBox !== undefined) {
        put.set(line.element, lineBox);
      }
    });
  };
  return {
    placeAll: (placed) => {
      placeBeside(placed, new Map());
    },
    placeMade: (kept, made) => {
      const keptPut = new Map<HTMLElement, PutLine>();
      for (const line of kept) {
        const lineBox = put.get(line.element);
        if (lineBox !== undefined) {
          keptPut.set(line.element, lineBox);
        }
      }
      placeBeside(made, keptPut);
    },
  };
}

/** The page's own caption over a video (D612), and how to move it above the controls or remove it. */
export interface PageCaption {
  /**
   * The page's controls cover this share of the video's height from its bottom, 0 when they hide:
   * the caption stands above them while they do.
   */
  readonly setCoveredShare: (share: number) => void;
  readonly remove: () => void;
}

/**
 * Draws the cues active on track as the page's own caption over video, an element beside it in its
 * positioned box (D612): text, not a layer over the picture, which on a Fire TV stick in Silk costs
 * frames as JASSUB's canvas did (idiosyncrasies.md). It is placed by captionPlaceIn as the video's
 * box, its picture's size and the controls' cover change, never each frame; and its words change at
 * each cuechange, the offset already in the cues' times. It takes no pointer and no focus, and is
 * hidden from a screen reader: the page's caption repeats what the film says to those who cannot
 * hear it, as the browser's own captions are not read out either. In the video's own fullscreen
 * nothing the page draws is seen, and the browser shows the track instead (FullscreenCaptions). The
 * element has look's class, by which the page's stylesheet dresses it, its lines spans in it.
 *
 * With look.simple, a track drawn Simple (D616 §3): a cue placed by `\pos` is an element of its own, of
 * the same class and `<class>--placed`, its point at its place on the picture, at most
 * mostPlacedLines at once, the caption's size and look; it stays where it is put while the controls
 * show. A cue that is a drawing is left out. Every other cue is a line at the foot, as without.
 * A cue that fades, at its place or at the foot, is drawn only inside its window (D653): while one is
 * active, a timer waits for the video's time to reach its next showing or hiding, worked out from
 * currentTime and playbackRate, and a seek, a pause, a play or a change of rate works it out anew; no
 * timer runs while none is, or while the video is paused. A cue whose colours Simple read is drawn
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
  track: ActiveCuesTrack,
  look: CaptionLook,
): PageCaption {
  const element = captionElementBeside(video, look.className);
  let coveredShare = 0;
  let lines: CueLine[] = [];
  const animations = lineAnimationsOf(video);
  const placer = captionPlacerOf(video, element, {
    look,
    animations,
    coveredShare: () => coveredShare,
  });
  const placeAll = (): void => {
    placer.placeAll(placedAmong(lines));
  };
  // At a cuechange, a seek, pause, play, wait for data or change of rate, and at the timer; then
  // waits for a cue's next showing or hiding, or a karaoke syllable's.
  const draw = (wake: TimeWake | "cues"): void => {
    const shown = shownCuesOf(track, look.simple, video.currentTime);
    const changed = showLines(element, shown, { before: lines, animations });
    if (changed !== undefined) {
      lines = changed.lines;
      placer.placeMade(changed.keptPlaced, changed.madePlaced);
    }
    // Where the browser animates nothing, at each draw while a line moves or turns, which stands it
    // where it is then, still between (D699 §6).
    if (!canAnimate(element) && placedAmong(lines).some(isGoing)) {
      placeAll();
    }
    const next = earliest(shown.nextChange, drawLinesAt(lines, video.currentTime));
    // Only where the video's time and the wall's clock can part (D699 §2).
    if (wake === "video") {
      animations.keepToVideo();
    }
    // Whatever changes next, and whenever it is due, is drawn at the clock's step (D691).
    time.waitFor(next === undefined ? undefined : stepAtOrAfter(next));
  };
  const time = waitForTimeOf(video, draw);
  const onCueChange = (): void => {
    draw("cues");
  };
  track.addEventListener("cuechange", onCueChange);
  const stopFollowingSize = followSizeOf(video, placeAll);
  placeAll();
  onCueChange();
  return {
    setCoveredShare: (share) => {
      if (share !== coveredShare) {
        coveredShare = share;
        placeAll();
      }
    },
    remove: () => {
      track.removeEventListener("cuechange", onCueChange);
      time.stop();
      stopFollowingSize();
      animations.cancelAll();
      element.remove();
      for (const line of placedAmong(lines)) {
        line.element.remove();
      }
    },
  };
}
