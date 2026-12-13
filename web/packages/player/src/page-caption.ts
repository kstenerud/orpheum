// SPDX-License-Identifier: MPL-2.0

import type { PlacedLine, SimpleLine, SimpleLines } from "./subtitle-styling.ts";
import { simpleLineOfCue, type SimpleCue, type TrackCues } from "./simple-cue.ts";
import { karaokeLineOf, lightKaraokeAt, type KaraokeLine } from "./karaoke-caption.ts";
import { earliest, waitForTimeOf } from "./video-time-wait.ts";
import { drawFadesAt, fadeChangeOf, type FadingLine } from "./line-fade.ts";
import { stepAtOrAfter } from "./animation-clock.ts";
import { movedAt } from "./line-move.ts";
import { clearedOf } from "./page-caption-clearing.ts";
import { cssRotationOf, degreesAt, isTurning, turnedBoxOf, type LineTurn } from "./line-turn.ts";
import {
  canAnimate,
  footTurnChangeOf,
  lineAnimationsOf,
  placedChangeOf,
  type LineAnimations,
} from "./line-animation.ts";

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

/** The text track a page's caption reads: the cues active now, and a cuechange as they change. */
export interface ActiveCuesTrack extends EventTarget {
  readonly activeCues: Iterable<object> | null;
  /** Every cue it has: lines of the same words and length are told apart by their order in it. */
  readonly cues?: TrackCues | null;
}

/** Whether a cue is a WebVTT one, which every cue a <track> loads is. */
function isVttCue(cue: object): cue is Pick<VTTCue, "getCueAsHTML"> {
  return "getCueAsHTML" in cue;
}

/**
 * The most lines Simple draws at their places at one moment (D616 §3): eight, the owner's
 * (2026-12-09): four placed lines were measured to cost a Fire TV stick no frames, and each is a
 * plain DOM line drawn once, so more cost little; a ninth at the same moment is left out.
 */
const mostPlacedLines = 8;

/** A line of the page's caption drawn at its own place (D616 §3), not at the foot. */
interface PlacedCaptionLine {
  readonly element: HTMLElement;
  readonly at: PlacedLine;
  /** How it turns about the screen's axis; undefined for level. */
  readonly turn: LineTurn | undefined;
  /** Its start in the video's time, which a line that moves (D690) is placed by. */
  readonly startTime: number;
}

/**
 * The lines of the page's caption at one moment: at the foot, and at their places; the cues they
 * are, in the track's order; and the video's time at which a fading cue active now is next shown or
 * hidden (D653), undefined while none is.
 */
interface CueLines {
  readonly atFoot: HTMLElement[];
  readonly placed: PlacedCaptionLine[];
  readonly shownCues: object[];
  nextChange: number | undefined;
  /** Its karaoke lines (D656 §2). */
  readonly karaoke: KaraokeLine[];
  /** Its lines that fade (D689). */
  readonly fading: FadingLine[];
  /** Its lines at the foot that turn over their time (D699). */
  readonly turningAtFoot: TurningLine[];
}

/** A line of the page's caption that turns over its time: its element, and its start in the video's time. */
interface TurningLine {
  readonly element: HTMLElement;
  readonly turn: LineTurn;
  readonly startTime: number;
}

/** Whether Simple draws a cue drawn so, placedSoFar lines already placed (D616 §3). */
function isDrawn(drawn: SimpleLine | undefined, placedSoFar: number): boolean {
  if (drawn === undefined) {
    return true;
  }
  return drawn.kind === "drawn" && (drawn.at === undefined || placedSoFar < mostPlacedLines);
}

/**
 * Whether a cue Simple draws as cue says is shown at the video's time now, inside its window
 * (D653); and, when it is still to show or to hide, the video's time it does.
 */
function shownAt(
  cue: SimpleCue | undefined,
  now: number,
): { readonly isShown: boolean; readonly changesAt: number | undefined } {
  const shown = cue?.drawn?.kind === "drawn" ? cue.drawn.shown : undefined;
  if (cue === undefined || shown === undefined) {
    return { isShown: true, changesAt: undefined };
  }
  const from = cue.startTime + shown.from;
  const until = cue.startTime + shown.until;
  if (now < from) {
    return { isShown: false, changesAt: from };
  }
  return now < until
    ? { isShown: true, changesAt: until }
    : { isShown: false, changesAt: undefined };
}

/**
 * The lines of the page's caption at video's time now, made in its page: the words of each cue
 * active on track, a line of its own, in the order the track has them; none while no cue is. With
 * simple, Simple's lines (D616 §3): a cue placed by `\pos` is a line at its place, the first
 * mostPlacedLines of them; a cue that fades is drawn only inside its window (D653); and a cue that
 * is a drawing, or a placed one past those, is left out.
 */
function cueLinesOf(
  video: HTMLVideoElement,
  track: ActiveCuesTrack,
  simple: SimpleLines | undefined,
): CueLines {
  const lines: CueLines = {
    atFoot: [],
    placed: [],
    shownCues: [],
    nextChange: undefined,
    karaoke: [],
    fading: [],
    turningAtFoot: [],
  };
  for (const cue of track.activeCues ?? []) {
    if (!isVttCue(cue)) {
      continue;
    }
    const simpleCue = simpleLineOfCue(cue, simple, track.cues);
    const drawn = simpleCue?.drawn;
    if (!isDrawn(drawn, lines.placed.length)) {
      continue;
    }
    const { isShown, changesAt } = shownAt(simpleCue, video.currentTime);
    if (changesAt !== undefined) {
      lines.nextChange = Math.min(lines.nextChange ?? changesAt, changesAt);
    }
    if (isShown) {
      lines.shownCues.push(cue);
      addLine(lines, lineOf(video.ownerDocument, cue, drawn), simpleCue);
    }
  }
  return lines;
}

/**
 * The edge round a caption's letters drawn in colour (D656 §1): the pages' stylesheets' own edge,
 * four shadows a 16th of a letter out and one soft one, in a line's outline colour, which replaces
 * their dark one.
 */
function edgeIn(colour: string): string {
  return [
    `0.06em 0 0 ${colour}`,
    `-0.06em 0 0 ${colour}`,
    `0 0.06em 0 ${colour}`,
    `0 -0.06em 0 ${colour}`,
    `0 0 0.12em ${colour}`,
  ].join(", ");
}

/**
 * A cue's words as a line of the page's caption, made in page; drawn in its file's colours when
 * Simple has read them (D656 §1), or the caption's own.
 */
function lineOf(
  page: Document,
  cue: Pick<VTTCue, "getCueAsHTML">,
  drawn: SimpleLine | undefined,
): HTMLElement {
  const line = page.createElement("span");
  // The browser's own parse of the cue's text into nodes, never its text taken as markup: a cue's
  // <i> and <b> stay emphasis, and nothing in a subtitle file can make an element that runs or
  // loads anything (the WebVTT parser makes only its few text spans).
  line.append(cue.getCueAsHTML());
  const colours = drawn?.kind === "drawn" ? drawn.look?.colours : undefined;
  if (colours !== undefined) {
    line.style.color = colours.text;
    line.style.textShadow = edgeIn(colours.outline);
  }
  if (drawn?.kind === "drawn" && drawn.at === undefined && drawn.turn !== undefined) {
    // At the foot, turned about its bottom's middle once, as it is made, and stacked with the other
    // lines there by its level box, as before: the simplest, and a turned line at the foot is rare.
    line.style.transform = cssRotationOf(drawn.turn.degrees);
    line.style.transformOrigin = "50% 100%";
  }
  return line;
}

/** line, a cue Simple draws as cue says, split into its karaoke's syllables; undefined for none. */
function karaokeOfCue(line: HTMLElement, cue: SimpleCue): KaraokeLine | undefined {
  const karaoke = cue.drawn?.kind === "drawn" ? cue.drawn.look?.karaoke : undefined;
  return karaoke === undefined ? undefined : karaokeLineOf(line, karaoke, cue.startTime);
}

/**
 * The cues a caption shows, and its lines that change as they show: karaoke ones, fading ones and
 * ones at the foot that turn.
 */
type MovingLines = Pick<CueLines, "shownCues" | "karaoke" | "fading" | "turningAtFoot">;

/**
 * Draws lines' karaoke, fading and turning lines as they stand at the video's time now: what an
 * animation of them is drawn over, and all a browser that animates nothing draws (D699 §6); the
 * video's time a karaoke syllable next lights at, undefined for none.
 */
function drawLinesAt(lines: MovingLines, now: number): number | undefined {
  drawFadesAt(lines.fading, now);
  for (const { element, turn, startTime } of lines.turningAtFoot) {
    element.style.transform = cssRotationOf(degreesAt(turn, now - startTime));
  }
  return lightKaraokeAt(lines.karaoke, now);
}

/**
 * Draws lines in element, their placed lines in place of placed, and gives the browser their fades and
 * turns at the foot to animate whole, ending every animation of the lines drawn before (D699 §1); the
 * placed lines drawn.
 */
function redrawLines(
  element: HTMLElement,
  drawing: { readonly lines: CueLines; readonly placed: readonly PlacedCaptionLine[] },
  animations: LineAnimations,
): PlacedCaptionLine[] {
  animations.cancelAll();
  const placed = drawLines(element, drawing.lines, drawing.placed);
  animateLines(drawing.lines, animations);
  return placed;
}

/** Gives the browser lines' fades, and their turns at the foot, to animate whole (D699 §1). */
function animateLines(lines: MovingLines, animations: LineAnimations): void {
  for (const { element, fade, startTime } of lines.fading) {
    const change = fadeChangeOf(fade);
    if (change !== undefined) {
      animations.start(element, startTime, change);
    }
  }
  for (const { element, turn, startTime } of lines.turningAtFoot) {
    const change = footTurnChangeOf(turn);
    if (change !== undefined) {
      animations.start(element, startTime, change);
    }
  }
}

/**
 * Adds line, a cue Simple draws as cue says, to lines, at the foot or, when drawn so, at its place;
 * and, when it is karaoke whose words match its syllables, to its karaoke lines (D656 §2), when it
 * fades, to its fading ones (D689), when it turns at the foot over its time, to its turning ones.
 */
function addLine(lines: CueLines, line: HTMLElement, cue: SimpleCue | undefined): void {
  const drawn = cue?.drawn?.kind === "drawn" ? cue.drawn : undefined;
  if (cue !== undefined) {
    addMoving(lines, line, cue);
  }
  if (cue !== undefined && drawn?.at !== undefined) {
    lines.placed.push({ element: line, at: drawn.at, turn: drawn.turn, startTime: cue.startTime });
    return;
  }
  lines.atFoot.push(line);
}

/** Adds line, drawn as cue says, to lines' karaoke, fading and turning ones, where it is one. */
function addMoving(lines: CueLines, line: HTMLElement, cue: SimpleCue): void {
  const lit = karaokeOfCue(line, cue);
  if (lit !== undefined) {
    lines.karaoke.push(lit);
  }
  const drawn = cue.drawn?.kind === "drawn" ? cue.drawn : undefined;
  if (drawn?.fade !== undefined) {
    lines.fading.push({ element: line, fade: drawn.fade, startTime: cue.startTime });
  }
  const turn = drawn === undefined ? undefined : footTurningOf(drawn);
  if (turn !== undefined) {
    lines.turningAtFoot.push({ element: line, turn, startTime: cue.startTime });
  }
}

/** The turn of a line drawn at the foot that turns over its time (D699); undefined for any other. */
function footTurningOf(drawn: SimpleLine & { kind: "drawn" }): LineTurn | undefined {
  return drawn.at === undefined && isTurning(drawn.turn) ? drawn.turn : undefined;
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
 * onto the picture and then clear of the foot caption's box, foot, and of the placed lines before it
 * (`clearedOf`, D660). A line that moves or turns is put by where it stands at the video's time now,
 * and its move and turn from there are given to animations to animate (D699 §1); it is not put again
 * as it goes.
 */
function placeLines(
  placed: readonly PlacedCaptionLine[],
  shown: Rectangle & { readonly fontSize: number; readonly foot: Rectangle | undefined },
  caption: { readonly video: HTMLVideoElement; readonly animations: LineAnimations },
): void {
  const { video, animations } = caption;
  const putSoFar: PutLine[] = shown.foot === undefined ? [] : [{ ...shown.foot, line: undefined }];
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

/**
 * Draws a cuechange's lines: those at the foot in caption, hidden while there are none, and each
 * placed one an element after it, of its class and `<class>--placed`, in place of those placed
 * before, which it removes. Returns the placed lines' elements, not yet put at their places.
 */
function drawLines(
  caption: HTMLElement,
  lines: CueLines,
  before: readonly PlacedCaptionLine[],
): PlacedCaptionLine[] {
  caption.replaceChildren(...lines.atFoot);
  caption.toggleAttribute("hidden", lines.atFoot.length === 0);
  for (const line of before) {
    line.element.remove();
  }
  const placed = lines.placed.map((line) => {
    const own = caption.ownerDocument.createElement("div");
    own.className = `${caption.className} ${caption.className}--placed`;
    own.setAttribute("aria-hidden", "true");
    own.append(line.element);
    return { ...line, element: own };
  });
  caption.after(...placed.map((line) => line.element));
  return placed;
}

/** Whether two lists hold the same cues in the same order. */
function isSameCues(one: readonly object[], other: readonly object[]): boolean {
  return one.length === other.length && one.every((cue, index) => cue === other[index]);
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
 * whole as it is drawn, to animate itself (D699), set from the video's time at every event above and
 * held while the video's time stands; no timer wakes for them. Where the browser animates nothing,
 * such a line is drawn as it stands whenever the caption is drawn, still between.
 */
export function drawPageCaption(
  video: HTMLVideoElement,
  track: ActiveCuesTrack,
  look: CaptionLook,
): PageCaption {
  const element = captionElementBeside(video, look.className);
  let coveredShare = 0;
  let placed: PlacedCaptionLine[] = [];
  let drawn: MovingLines = { shownCues: [], karaoke: [], fading: [], turningAtFoot: [] };
  const animations = lineAnimationsOf(video);
  const place = (): void => {
    const box = { width: video.clientWidth, height: video.clientHeight };
    const picture = { width: video.videoWidth, height: video.videoHeight };
    const at = captionPlaceIn(box, picture, { coveredShare, marginShare: look.marginShare });
    const foot = placeFoot(element, video, at);
    const shown = { ...pictureIn(box, picture), fontSize: at.fontSize, foot };
    placeLines(placed, shown, { video, animations });
  };
  // At a cuechange, when the cues shown change, at a seek, pause, play, wait for data or change of
  // rate, and at the timer; then waits for a cue's next showing or hiding, or a karaoke syllable's.
  const draw = (isCueChange = false): void => {
    const lines = cueLinesOf(video, track, look.simple);
    const isRedrawn = isCueChange || !isSameCues(lines.shownCues, drawn.shownCues);
    if (isRedrawn) {
      placed = redrawLines(element, { lines, placed }, animations);
      drawn = lines;
    }
    // At a redraw; and where the browser animates nothing, at each draw while a line moves or turns,
    // which stands it where it is then, still between (D699 §6).
    if (placed.length > 0 && (isRedrawn || (!canAnimate(element) && placed.some(isGoing)))) {
      place();
    }
    const next = earliest(lines.nextChange, drawLinesAt(drawn, video.currentTime));
    animations.keepToVideo();
    // Whatever changes next, and whenever it is due, is drawn at the clock's step (D691).
    time.waitFor(next === undefined ? undefined : stepAtOrAfter(next));
  };
  const time = waitForTimeOf(video, draw);
  const onCueChange = (): void => {
    draw(true);
  };
  track.addEventListener("cuechange", onCueChange);
  const stopFollowingSize = followSizeOf(video, place);
  place();
  onCueChange();
  return {
    setCoveredShare: (share) => {
      if (share !== coveredShare) {
        coveredShare = share;
        place();
      }
    },
    remove: () => {
      track.removeEventListener("cuechange", onCueChange);
      time.stop();
      stopFollowingSize();
      animations.cancelAll();
      element.remove();
      for (const line of placed) {
        line.element.remove();
      }
    },
  };
}
