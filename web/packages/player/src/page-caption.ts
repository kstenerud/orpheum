// SPDX-License-Identifier: MPL-2.0

import {
  cueWords,
  simpleLineKey,
  type PlacedLine,
  type SimpleLine,
  type SimpleLines,
} from "./subtitle-styling.ts";
import { karaokeLineOf, lightKaraokeAt, type KaraokeLine } from "./karaoke-caption.ts";
import { earliest, waitForTimeOf } from "./video-time-wait.ts";
import { fadeLinesAt, type FadingLine } from "./line-fade.ts";
import { stepAtOrAfter } from "./animation-clock.ts";
import { movedAt, nextMoveOf } from "./line-move.ts";
import { cssRotationOf, turnedBoxOf, type LineTurn } from "./line-turn.ts";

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
}

/** How Simple draws a cue (D616 §3), and when it starts, in the video's time. */
interface SimpleCue {
  readonly drawn: SimpleLine | undefined;
  readonly startTime: number;
}

/**
 * How simple draws a cue (D616 §3), found by its length and words; drawn undefined, at the foot for
 * its whole time, for a cue that is not listed; undefined for one whose text and times the browser
 * does not give, which is drawn so too.
 */
function simpleLineOfCue(cue: object, simple: SimpleLines | undefined): SimpleCue | undefined {
  if (simple === undefined || !("text" in cue) || typeof cue.text !== "string") {
    return undefined;
  }
  if (!("startTime" in cue) || !("endTime" in cue)) {
    return undefined;
  }
  const { startTime, endTime } = cue;
  if (typeof startTime !== "number" || typeof endTime !== "number") {
    return undefined;
  }
  return {
    drawn: simple.get(simpleLineKey((endTime - startTime) * 100, cueWords(cue.text))),
    startTime,
  };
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
  };
  for (const cue of track.activeCues ?? []) {
    if (!isVttCue(cue)) {
      continue;
    }
    const simpleCue = simpleLineOfCue(cue, simple);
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

/** The cues a caption shows, and its lines that move as they show: karaoke and fading ones. */
type MovingLines = Pick<CueLines, "shownCues" | "karaoke" | "fading">;

/**
 * Draws lines' karaoke and fading lines as they are at the video's time now; the video's time one
 * of them next changes at, or one of placed next stands elsewhere (D690), undefined for none.
 */
function moveLinesAt(
  lines: MovingLines,
  placed: readonly PlacedCaptionLine[],
  now: number,
): number | undefined {
  const lit = earliest(lightKaraokeAt(lines.karaoke, now), fadeLinesAt(lines.fading, now));
  return earliest(lit, nextMoveIn(placed, now));
}

/**
 * Adds line, a cue Simple draws as cue says, to lines, at the foot or, when drawn so, at its place;
 * and, when it is karaoke whose words match its syllables, to its karaoke lines (D656 §2), when it
 * fades, to its fading ones (D689).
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

/** Adds line, drawn as cue says, to lines' karaoke lines and fading ones, where it is one. */
function addMoving(lines: CueLines, line: HTMLElement, cue: SimpleCue): void {
  const lit = karaokeOfCue(line, cue);
  if (lit !== undefined) {
    lines.karaoke.push(lit);
  }
  const fade = cue.drawn?.kind === "drawn" ? cue.drawn.fade : undefined;
  if (fade !== undefined) {
    lines.fading.push({ element: line, fade, startTime: cue.startTime });
  }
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
  const moved = movedFromPoint(at.alignment);
  const left = shown.left + at.x * shown.width;
  const top = shown.top + at.y * shown.height;
  const move = `translate(${String(moved.across * 100)}%, ${String(moved.down * 100)}%)`;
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

/** Whether two boxes overlap; boxes whose edges only touch do not. */
function isOverlapping(one: Rectangle, other: Rectangle): boolean {
  return (
    one.left < other.left + other.width &&
    other.left < one.left + one.width &&
    one.top < other.top + other.height &&
    other.top < one.top + one.height
  );
}

/**
 * How far box moves, upward or downward, to clear every box in putSoFar while it lies on picture,
 * each step the least that clears the boxes it then overlaps (D660); and whether it cleared them all,
 * or stopped at the last place on the picture.
 */
function clearingToward(
  box: Rectangle,
  putSoFar: readonly Rectangle[],
  way: { readonly picture: Rectangle; readonly isUpward: boolean },
): { readonly down: number; readonly isClear: boolean } {
  const { picture, isUpward } = way;
  let down = 0;
  // Each step passes at least one box for good, so one more step than there are boxes is enough.
  for (let step = 0; step <= putSoFar.length; step += 1) {
    const at = { ...box, top: box.top + down };
    const overlapped = putSoFar.filter((other) => isOverlapping(at, other));
    if (overlapped.length === 0) {
      return { down, isClear: true };
    }
    const top = isUpward
      ? Math.min(...overlapped.map((other) => other.top)) - box.height
      : Math.max(...overlapped.map((other) => other.top + other.height));
    if (top < picture.top || top + box.height > picture.top + picture.height) {
      return { down, isClear: false };
    }
    down = top - box.top;
  }
  return { down, isClear: false };
}

/**
 * How far, in CSS px downward, a line's box moves to clear the boxes of the lines already put (D660):
 * the foot caption's, then each placed line's, in the track's order. Along its row's way first,
 * upward from the bottom row and downward from the top and the middle, as libass stacks lines, by the
 * least that clears them; the other way when that cannot on picture; else it stays at the last place
 * its own way found on the picture, overlapping. Best effort, never off the picture.
 */
export function clearedOf(
  line: { readonly box: Rectangle; readonly isUpward: boolean },
  putSoFar: readonly Rectangle[],
  picture: Rectangle,
): number {
  const own = clearingToward(line.box, putSoFar, { picture, isUpward: line.isUpward });
  if (own.isClear) {
    return own.down;
  }
  const other = clearingToward(line.box, putSoFar, { picture, isUpward: !line.isUpward });
  return other.isClear ? other.down : own.down;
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
 * (`clearedOf`, D660).
 */
function placeLines(
  placed: readonly PlacedCaptionLine[],
  video: HTMLVideoElement,
  shown: Rectangle & { readonly fontSize: number; readonly foot: Rectangle | undefined },
): void {
  const putSoFar: PutLine[] = shown.foot === undefined ? [] : [{ ...shown.foot, line: undefined }];
  for (const line of placed) {
    const at = placeNowOf(line, video.currentTime);
    const point = placedLineIn(shown, at, line.turn);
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
      line.turn === undefined
        ? level
        : turnedBoxOf(level, pivotIn(shown, point, line.turn), line.turn.degrees);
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

/** Where line stands at the video's time now: its place, or where its move has taken it (D690). */
function placeNowOf(line: PlacedCaptionLine, now: number): PlacedLine {
  const { move } = line.at;
  return move === undefined ? line.at : movedAt(line.at, move, now - line.startTime);
}

/** The video's time one of placed next stands elsewhere after now (D690), undefined for none. */
function nextMoveIn(placed: readonly PlacedCaptionLine[], now: number): number | undefined {
  return placed.reduce<number | undefined>((next, { at, startTime }) => {
    return at.move === undefined ? next : earliest(next, nextMoveOf(at.move, startTime, now));
  }, undefined);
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
 * each at its time, on the same timer (D656 §2), and a cue that fades does so in steps on it, ten a
 * second while one fades (D689), as a cue that moves jumps to where it stands at each (D690).
 */
export function drawPageCaption(
  video: HTMLVideoElement,
  track: ActiveCuesTrack,
  look: CaptionLook,
): PageCaption {
  const element = captionElementBeside(video, look.className);
  let coveredShare = 0;
  let placed: PlacedCaptionLine[] = [];
  let drawn: MovingLines = { shownCues: [], karaoke: [], fading: [] };
  const place = (): void => {
    const box = { width: video.clientWidth, height: video.clientHeight };
    const picture = { width: video.videoWidth, height: video.videoHeight };
    const at = captionPlaceIn(box, picture, {
      coveredShare,
      marginShare: look.marginShare,
    });
    const foot = placeFoot(element, video, at);
    placeLines(placed, video, { ...pictureIn(box, picture), fontSize: at.fontSize, foot });
  };
  // At a cuechange, or when the cues shown change; then waits for a fading cue's next showing, hiding
  // or step, or a karaoke syllable's.
  const draw = (isCueChange = false): void => {
    const lines = cueLinesOf(video, track, look.simple);
    const isRedrawn = isCueChange || !isSameCues(lines.shownCues, drawn.shownCues);
    if (isRedrawn) {
      placed = drawLines(element, lines, placed);
      drawn = lines;
    }
    // At a redraw, and at each step of the clock while a line moves, which jumps there (D690).
    if (placed.length > 0 && (isRedrawn || placed.some((line) => line.at.move !== undefined))) {
      place();
    }
    const next = earliest(lines.nextChange, moveLinesAt(drawn, placed, video.currentTime));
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
      element.remove();
      for (const line of placed) {
        line.element.remove();
      }
    },
  };
}
