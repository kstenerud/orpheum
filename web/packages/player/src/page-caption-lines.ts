// SPDX-License-Identifier: MPL-2.0

import type { PlacedLine, SimpleLine, SimpleLines } from "./subtitle-styling.ts";
import { simpleLineOfCue, type SimpleCue } from "./simple-cue.ts";
import { drawEdge, edgeShadowsIn, ownEdgeIn } from "./caption-edge.ts";
import { drawLineParts } from "./caption-runs.ts";
import type { LineLook } from "./subtitle-colours.ts";
import {
  karaokeLineOf,
  lightKaraokeAt,
  type KaraokeLine,
  type LitPiece,
} from "./karaoke-caption.ts";
import { drawShape, type LineShape } from "./line-shape.ts";
import { drawFadesAt, fadeChangeOf, type FadingLine } from "./line-fade.ts";
import { cssRotationOf, degreesAt, isTurning, type LineTurn } from "./line-turn.ts";
import { footTurnChangeOf, type LineAnimations } from "./line-animation.ts";
import { drawGrowsAt, growChangeOf, growingLineOf, type GrowingLine } from "./line-grow.ts";
import { drawRecoloursAt, recolourChangesOf, type RecolouringLine } from "./line-recolour.ts";
import { sweepChangesOf } from "./karaoke-sweep.ts";
import { earliest } from "./video-time-wait.ts";
import { dueCuesOf, type CueList } from "./due-cues.ts";

/**
 * The text track a page's caption reads (D708 §2): every cue it has, which the caption works out the
 * cues due from itself, and a cuechange as the browser's active ones change, and as cues load.
 */
export interface CueListTrack extends EventTarget {
  /**
   * Every cue it has, in the order of their starts; null before they load. Lines of the same words
   * and length are told apart by their order in it.
   */
  readonly cues: CueList | null;
}

/** A WebVTT cue, which every cue a <track> loads is. */
type VttCue = Pick<VTTCue, "getCueAsHTML">;

/** Whether a cue is a WebVTT one. */
function isVttCue(cue: object): cue is VttCue {
  return "getCueAsHTML" in cue;
}

/**
 * The most lines Simple draws at their places at one moment (D616 §3): eight, the owner's
 * (2026-12-09): four placed lines were measured to cost a Fire TV stick no frames, and each is a
 * plain DOM line drawn once, so more cost little; a ninth at the same moment is left out.
 */
const mostPlacedLines = 8;

/** A line of the page's caption drawn at its own place (D616 §3), not at the foot. */
export interface PlacedCaptionLine {
  /** Its element of its own, of the caption's class and `<class>--placed`, its words in it. */
  readonly element: HTMLElement;
  readonly at: PlacedLine;
  /** How it turns about the screen's axis; undefined for level. */
  readonly turn: LineTurn | undefined;
  /** Its start in the video's time, which a line that moves (D690) is placed by. */
  readonly startTime: number;
  /** The drawing it is (D706 §3), and its element, sized by the picture as it is placed. */
  readonly shape?: { readonly element: HTMLElement; readonly drawn: LineShape } | undefined;
}

/** A line of the page's caption that turns over its time: its element, and its start in the video's time. */
interface TurningLine {
  readonly element: HTMLElement;
  readonly turn: LineTurn;
  readonly startTime: number;
}

/**
 * A cue's line as the page's caption draws it: made once, as the cue is first shown, and kept, its
 * elements and their animations with it, until the cue is no longer shown.
 */
export interface CueLine {
  readonly cue: object;
  /** Its words: a line of the foot caption, or in its placed element. */
  readonly words: HTMLElement;
  /** Where it is drawn at its place; undefined at the foot. */
  readonly placed: PlacedCaptionLine | undefined;
  /** Its karaoke (D656 §2), where its words match its syllables. */
  readonly karaoke: KaraokeLine | undefined;
  /** Its fade (D689). */
  readonly fading: FadingLine | undefined;
  /** Its turn over its time, at the foot (D699). */
  readonly turningAtFoot: TurningLine | undefined;
  /** How its size and its colours change over its time (D707 §1, §2). */
  readonly growing?: GrowingLine | undefined;
  readonly recolouring?: RecolouringLine | undefined;
}

/** A cue the caption shows now, and how Simple draws it; simple undefined for a caption not Simple. */
interface ShownCue {
  readonly cue: VttCue;
  readonly simple: SimpleCue | undefined;
}

/**
 * The cues the page's caption shows at one moment, in the track's order, and the video's time at
 * which a cue next starts or ends, or a fading cue due now is next shown or hidden (D653, D708 §2),
 * undefined while none will.
 */
export interface ShownCues {
  readonly cues: readonly ShownCue[];
  readonly nextChange: number | undefined;
}

/** Whether Simple draws a cue drawn so, placedSoFar lines already placed (D616 §3). */
function isDrawn(drawn: SimpleLine | undefined, placedSoFar: number): boolean {
  if (drawn === undefined) {
    return true;
  }
  return drawn.kind === "drawn" && (drawn.at === undefined || placedSoFar < mostPlacedLines);
}

/** How Simple draws a cue, where it draws it; undefined for one it leaves out, or none read. */
function drawnOf(cue: SimpleCue | undefined): (SimpleLine & { kind: "drawn" }) | undefined {
  return cue?.drawn?.kind === "drawn" ? cue.drawn : undefined;
}

/**
 * Whether a cue Simple draws as cue says is shown at the video's time now, inside its window
 * (D653); and, when it is still to show or to hide, the video's time it does.
 */
function shownAt(
  cue: SimpleCue | undefined,
  now: number,
): { readonly isShown: boolean; readonly changesAt: number | undefined } {
  const shown = drawnOf(cue)?.shown;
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

/** How many of cues Simple draws at their places. */
function placedAmongShown(cues: readonly ShownCue[]): number {
  return cues.filter((one) => drawnOf(one.simple)?.at !== undefined).length;
}

/**
 * The cues of track the page's caption shows at the video's time now: each due then by the track's
 * list (`dueCuesOf`, D708 §2), in the order the track has them; none while no cue is. With simple,
 * Simple's (D616 §3): a cue placed by `\pos` among the first mostPlacedLines of them; a cue that fades
 * only inside its window (D653); and not a cue that is a drawing, or a placed one past those. Its
 * next change is the earliest of a cue's next start, a due cue's end, and a fading cue's next showing
 * or hiding, so the timer waits for it also while no cue is shown.
 */
export function shownCuesOf(
  track: CueListTrack,
  simple: SimpleLines | undefined,
  now: number,
): ShownCues {
  const cues: ShownCue[] = [];
  const due = dueCuesOf(track.cues, now);
  let nextChange = due.nextChange;
  for (const cue of due.cues) {
    const simpleCue = isVttCue(cue) ? simpleLineOfCue(cue, simple, track.cues) : undefined;
    if (!isVttCue(cue) || !isDrawn(simpleCue?.drawn, placedAmongShown(cues))) {
      continue;
    }
    const { isShown, changesAt } = shownAt(simpleCue, now);
    nextChange = earliest(nextChange, changesAt);
    if (isShown) {
      cues.push({ cue, simple: simpleCue });
    }
  }
  return { cues, nextChange };
}

/**
 * Draws line in look's colours (D656 §1), its edge as its file gives it (D703, D705; `drawEdge`),
 * the caption's own in its outline's colour where the file's cannot be read, and its parts in their
 * own colours, sizes and edges, set once (D702); a karaoke line's syllables split them after.
 */
function drawLook(line: HTMLElement, look: LineLook, isAtItsPoint: boolean): void {
  const { style } = line;
  style.color = look.colours.text;
  if (look.edge === undefined) {
    style.textShadow = ownEdgeIn(look.colours.outline);
  } else {
    drawEdge(line, look.edge, isAtItsPoint);
  }
  if (look.parts !== undefined) {
    drawLineParts(line, look.parts, isAtItsPoint);
  }
}

/**
 * A cue's words as a line of the page's caption, made in page; drawn in its file's colours when
 * Simple has read them (D656 §1), or the caption's own, and its parts in their own colours and
 * sizes (D702).
 */
function wordsOf(page: Document, cue: VttCue, drawn: SimpleLine | undefined): HTMLElement {
  const line = page.createElement("span");
  // The browser's own parse of the cue's text into nodes, never its text taken as markup: a cue's
  // <i> and <b> stay emphasis, and nothing in a subtitle file can make an element that runs or
  // loads anything (the WebVTT parser makes only its few text spans).
  line.append(cue.getCueAsHTML());
  if (drawn?.kind === "drawn") {
    drawLine(line, drawn);
  }
  return line;
}

/** Draws line as the drawing shape, in look's colour, with its edge as its outline (D710), a box's not. */
function drawDrawing(
  line: HTMLElement,
  shape: LineShape,
  look: (SimpleLine & { kind: "drawn" })["look"],
): void {
  const edge = look?.edge;
  drawShape(line, shape, {
    colour: look?.colours.text ?? "currentcolor",
    outline: edge === undefined || edge.isBox ? undefined : edge,
  });
}

/** Draws line, a line's words, as Simple read it: a drawing as its shape, words in their look. */
function drawLine(line: HTMLElement, drawn: SimpleLine & { kind: "drawn" }): void {
  if (drawn.shape !== undefined) {
    drawDrawing(line, drawn.shape, drawn.look);
    return;
  }
  if (drawn.look !== undefined) {
    drawLook(line, drawn.look, drawn.at !== undefined && drawn.at.isByAlignment !== true);
  }
  if (drawn.at === undefined && drawn.turn !== undefined) {
    // At the foot, turned about its bottom's middle once, as it is made, and stacked with the other
    // lines there by its level box, as before: the simplest, and a turned line at the foot is rare.
    const { style } = line;
    style.transform = cssRotationOf(drawn.turn.degrees);
    style.transformOrigin = "50% 100%";
  }
}

/** The turn of a line drawn at the foot that turns over its time (D699); undefined for any other. */
function footTurningOf(drawn: SimpleLine & { kind: "drawn" }): LineTurn | undefined {
  return drawn.at === undefined && isTurning(drawn.turn) ? drawn.turn : undefined;
}

/**
 * The line of shown, made beside caption: its words, in an element of its own when it is placed;
 * its karaoke split into its syllables (D656 §2), its fade (D689), its turn at the foot (D699).
 */
function cueLineOf(caption: HTMLElement, shown: ShownCue): CueLine {
  const { cue, simple } = shown;
  const drawn = drawnOf(simple);
  const words = wordsOf(caption.ownerDocument, cue, simple?.drawn);
  const startTime = simple?.startTime ?? 0;
  const at = drawn?.at;
  // A line of a run goes by the run's start, whichever of its lines is the first shown (D704).
  const placedFrom = startTime - (at?.run?.startsAt ?? 0);
  const placed =
    at === undefined
      ? undefined
      : placedOf(caption, words, { ...drawn, at, startTime: placedFrom });
  return {
    cue,
    words,
    placed,
    ...changingOf(words, { drawn, startTime }),
    ...colourAndSizeChangingOf(words, { drawn, startTime }),
  };
}

/**
 * How words, a line drawn so, change their size and colours as they show (D707 §1, §2): grown in an
 * element of their own, made here, after karaoke has split them.
 */
function colourAndSizeChangingOf(
  words: HTMLElement,
  line: {
    readonly drawn: (SimpleLine & { kind: "drawn" }) | undefined;
    readonly startTime: number;
  },
): Pick<CueLine, "growing" | "recolouring"> {
  const { drawn, startTime } = line;
  if (drawn === undefined) {
    return {};
  }
  const { grow, at } = drawn;
  return {
    growing:
      grow === undefined
        ? undefined
        : growingLineOf(words, { grow, alignment: at?.alignment ?? 2, startTime }),
    recolouring: recolouringOf(words, { drawn, startTime }),
  };
}

/** words, a line drawn so, as a line whose colours change (D707 §2); undefined for one whose do not. */
function recolouringOf(
  words: HTMLElement,
  line: { readonly drawn: SimpleLine & { kind: "drawn" }; readonly startTime: number },
): RecolouringLine | undefined {
  const { drawn, startTime } = line;
  const { recolour, at } = drawn;
  if (recolour === undefined) {
    return undefined;
  }
  const isAtItsPoint = at !== undefined && at.isByAlignment !== true;
  const edge = drawn.look?.edge;
  return {
    element: words,
    recolour,
    startTime,
    edgeIn: (colour) => edgeShadowsIn(edge, isAtItsPoint, colour),
  };
}

/** What changes in words, a line drawn so, as it shows: its karaoke, its fade, its turn at the foot. */
function changingOf(
  words: HTMLElement,
  line: {
    readonly drawn: (SimpleLine & { kind: "drawn" }) | undefined;
    readonly startTime: number;
  },
): Pick<CueLine, "karaoke" | "fading" | "turningAtFoot"> {
  const { drawn, startTime } = line;
  if (drawn === undefined) {
    return { karaoke: undefined, fading: undefined, turningAtFoot: undefined };
  }
  const karaoke = drawn.look?.karaoke;
  const turn = footTurningOf(drawn);
  return {
    karaoke: karaoke === undefined ? undefined : karaokeLineOf(words, karaoke, startTime),
    fading: drawn.fade === undefined ? undefined : { element: words, fade: drawn.fade, startTime },
    turningAtFoot: turn === undefined ? undefined : { element: words, turn, startTime },
  };
}

/** words, a line placed so, in an element of its own of caption's class and `<class>--placed`. */
function placedOf(
  caption: HTMLElement,
  words: HTMLElement,
  line: {
    readonly at: PlacedLine;
    readonly turn?: LineTurn | undefined;
    readonly startTime: number;
    readonly shape?: LineShape | undefined;
  },
): PlacedCaptionLine {
  const own = caption.ownerDocument.createElement("div");
  own.className = `${caption.className} ${caption.className}--placed`;
  own.setAttribute("aria-hidden", "true");
  own.append(words);
  const shape = line.shape === undefined ? undefined : { element: words, drawn: line.shape };
  if (shape !== undefined) {
    // A drawing stands at its point to the pixel: the caption's own padding would move it.
    own.style.padding = "0px";
  }
  return { element: own, at: line.at, turn: line.turn, startTime: line.startTime, shape };
}

/**
 * Gives the browser a new line's fade, and its turn at the foot, to animate whole (D699 §1), and its
 * growth, its change of colours and its karaoke's sweeps (D707).
 */
function animateLine(line: CueLine, animations: LineAnimations): void {
  animateColourAndSize(line, animations);
  const fade = line.fading === undefined ? undefined : fadeChangeOf(line.fading.fade);
  if (fade !== undefined) {
    animations.start(line.words, line.fading?.startTime ?? 0, fade);
  }
  const turning = line.turningAtFoot;
  const turn = turning === undefined ? undefined : footTurnChangeOf(turning.turn);
  if (turning !== undefined && turn !== undefined) {
    animations.start(line.words, turning.startTime, turn);
  }
}

/** Gives the browser a new line's growth, its change of colours and its karaoke's sweeps (D707). */
function animateColourAndSize(line: CueLine, animations: LineAnimations): void {
  const { growing, recolouring } = line;
  const grow = growing === undefined ? undefined : growChangeOf(growing.grow);
  if (growing !== undefined && grow !== undefined) {
    animations.start(growing.element, growing.startTime, grow);
  }
  if (recolouring !== undefined) {
    for (const change of recolourChangesOf(recolouring)) {
      animations.start(recolouring.element, recolouring.startTime, change);
    }
  }
  if (line.karaoke !== undefined) {
    animateSweeps(line.karaoke, animations);
  }
}

/** Gives the browser the sweeps of a karaoke line's pieces (D707 §3). */
function animateSweeps(karaoke: KaraokeLine, animations: LineAnimations): void {
  for (const piece of karaoke.pieces) {
    animateSweep(piece, karaoke.startTime, animations);
  }
}

/** Gives the browser a karaoke piece's sweep, if it sweeps, from its line's start lineStart (D707 §3). */
function animateSweep(piece: LitPiece, lineStart: number, animations: LineAnimations): void {
  const { sweep } = piece;
  const changes =
    sweep === undefined ? undefined : sweepChangesOf(sweep, Math.max(0, piece.at - lineStart));
  if (sweep !== undefined && changes !== undefined) {
    animations.start(sweep.window, lineStart, changes.window);
    animations.start(sweep.copy, lineStart, changes.copy);
  }
}

/** Takes a line that is no longer shown off the page, its animations ended. */
function removeLine(line: CueLine, animations: LineAnimations): void {
  animations.stop(line.words);
  if (line.growing !== undefined) {
    animations.stop(line.growing.element);
  }
  for (const { sweep } of line.karaoke?.pieces ?? []) {
    if (sweep !== undefined) {
      animations.stop(sweep.window);
      animations.stop(sweep.copy);
    }
  }
  line.words.remove();
  if (line.placed !== undefined) {
    animations.stop(line.placed.element);
    line.placed.element.remove();
  }
}

/**
 * Puts words, the foot caption's lines in order, in caption, hidden while there are none: a line
 * already there stays, the same node, never taken out and put back; gone ones are taken out.
 */
function showAtFoot(caption: HTMLElement, words: readonly HTMLElement[]): void {
  for (const child of [...caption.children]) {
    if (!words.some((line) => line === child)) {
      child.remove();
    }
  }
  words.forEach((line, index) => {
    const there = caption.children.item(index);
    if (there !== line) {
      caption.insertBefore(line, there);
    }
  });
  caption.toggleAttribute("hidden", words.length === 0);
}

/**
 * Whether line draws shown: made for its cue, or for a cue of the same run (D704 §1), whose one
 * line stays as the run's cues follow each other, the browser stepping it along their points.
 */
function isLineOf(line: CueLine, shown: ShownCue): boolean {
  const run = line.placed?.at.run;
  return (
    line.cue === shown.cue ||
    (run !== undefined && drawnOf(shown.simple)?.at?.run?.points === run.points)
  );
}

/** Whether lines draw the cues shown, each its own, in the same order. */
function isSameLines(shown: readonly ShownCue[], lines: readonly CueLine[]): boolean {
  return (
    shown.length === lines.length &&
    shown.every((one, index) => {
      const line = lines[index];
      return line !== undefined && isLineOf(line, one);
    })
  );
}

/**
 * Shows shown's cues in caption, before its lines shown so far: a cue still shown keeps its line,
 * its elements and its animations as they are; a cue newly shown has its line made, a placed one an
 * element of its own after the caption's, and its fade and turn at the foot given to animations; a
 * line no longer shown is taken away, its animations ended. The lines shown, and their placed lines
 * kept and made, which are still to be put at their places; undefined when the cues shown are
 * those shown before, and nothing changes.
 */
export function showLines(
  caption: HTMLElement,
  shown: ShownCues,
  drawing: { readonly before: readonly CueLine[]; readonly animations: LineAnimations },
):
  | {
      readonly lines: CueLine[];
      readonly keptPlaced: PlacedCaptionLine[];
      readonly madePlaced: PlacedCaptionLine[];
    }
  | undefined {
  const { before, animations } = drawing;
  if (isSameLines(shown.cues, before)) {
    return undefined;
  }
  const lines = shown.cues.map(
    (one) => before.find((line) => isLineOf(line, one)) ?? cueLineOf(caption, one),
  );
  for (const line of before) {
    if (!lines.includes(line)) {
      removeLine(line, animations);
    }
  }
  showAtFoot(
    caption,
    lines.filter((line) => line.placed === undefined).map((line) => line.words),
  );
  const made = lines.filter((line) => !before.includes(line));
  const keptPlaced = placedAmong(lines.filter((line) => before.includes(line)));
  const madePlaced = placedAmong(made);
  (keptPlaced.at(-1)?.element ?? caption).after(...madePlaced.map((line) => line.element));
  for (const line of made) {
    animateLine(line, animations);
  }
  return { lines, keptPlaced, madePlaced };
}

/**
 * Draws lines' karaoke, fading, turning, growing and recolouring lines as they stand at the video's
 * time now: what an animation of them is drawn over, and all a browser that animates nothing draws
 * (D699 §6, D707 §4); the video's time a karaoke syllable next lights at or sweeps, undefined for none.
 */
export function drawLinesAt(lines: readonly CueLine[], now: number): number | undefined {
  drawFadesAt(
    lines.flatMap((line) => (line.fading === undefined ? [] : [line.fading])),
    now,
  );
  drawGrowsAt(
    lines.flatMap((line) => (line.growing === undefined ? [] : [line.growing])),
    now,
  );
  drawRecoloursAt(
    lines.flatMap((line) => (line.recolouring === undefined ? [] : [line.recolouring])),
    now,
  );
  for (const line of lines) {
    const turning = line.turningAtFoot;
    if (turning !== undefined) {
      turning.element.style.transform = cssRotationOf(
        degreesAt(turning.turn, now - turning.startTime),
      );
    }
  }
  return lightKaraokeAt(
    lines.flatMap((line) => (line.karaoke === undefined ? [] : [line.karaoke])),
    now,
  );
}

/** The placed lines among lines, in their order. */
export function placedAmong(lines: readonly CueLine[]): PlacedCaptionLine[] {
  return lines.flatMap((line) => (line.placed === undefined ? [] : [line.placed]));
}
