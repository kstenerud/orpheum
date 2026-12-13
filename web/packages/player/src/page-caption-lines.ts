// SPDX-License-Identifier: MPL-2.0

import type { PlacedLine, SimpleLine, SimpleLines } from "./subtitle-styling.ts";
import { simpleLineOfCue, type SimpleCue, type TrackCues } from "./simple-cue.ts";
import { drawLineParts } from "./caption-runs.ts";
import type { LineLook } from "./subtitle-colours.ts";
import { karaokeLineOf, lightKaraokeAt, type KaraokeLine } from "./karaoke-caption.ts";
import { drawFadesAt, fadeChangeOf, type FadingLine } from "./line-fade.ts";
import { cssRotationOf, degreesAt, isTurning, type LineTurn } from "./line-turn.ts";
import { footTurnChangeOf, type LineAnimations } from "./line-animation.ts";
import { earliest } from "./video-time-wait.ts";

/** The text track a page's caption reads: the cues active now, and a cuechange as they change. */
export interface ActiveCuesTrack extends EventTarget {
  readonly activeCues: Iterable<object> | null;
  /** Every cue it has: lines of the same words and length are told apart by their order in it. */
  readonly cues?: TrackCues | null;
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
}

/** A cue the caption shows now, and how Simple draws it; simple undefined for a caption not Simple. */
interface ShownCue {
  readonly cue: VttCue;
  readonly simple: SimpleCue | undefined;
}

/**
 * The cues the page's caption shows at one moment, in the track's order, and the video's time at
 * which a fading cue active now is next shown or hidden (D653), undefined while none is.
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
 * The cues of track the page's caption shows at the video's time now: each active one, in the order
 * the track has them; none while no cue is. With simple, Simple's (D616 §3): a cue placed by `\pos`
 * among the first mostPlacedLines of them; a cue that fades only inside its window (D653); and not a
 * cue that is a drawing, or a placed one past those.
 */
export function shownCuesOf(
  track: ActiveCuesTrack,
  simple: SimpleLines | undefined,
  now: number,
): ShownCues {
  const cues: ShownCue[] = [];
  let nextChange: number | undefined;
  for (const cue of track.activeCues ?? []) {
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

/** The width of the pages' stylesheets' own edge round a caption's letters, in em: a 16th of a letter. */
const ownEdgeWidth = 0.06;

/**
 * The width, in em, of the edge round the letters of a line of look (D703): a line standing at the
 * point its file gives it (isAtItsPoint) takes its file's, nothing where the file says none; any
 * other its file's, and never under the caption's own, so that what is read from across a room
 * stays readable; the caption's own where the file's cannot be read.
 */
function edgeWidthOf(look: LineLook, isAtItsPoint: boolean): number {
  const named = look.outlineWidth;
  if (named === undefined) {
    return ownEdgeWidth;
  }
  return isAtItsPoint ? named : Math.max(named, ownEdgeWidth);
}

/** A length of so many em as CSS writes it, to a thousandth. */
function em(length: number): string {
  return length === 0 ? "0" : `${String(Math.round(length * 1000) / 1000)}em`;
}

/**
 * The edge round a caption's letters drawn in colour, width em wide (D656 §1, D703): the pages'
 * stylesheets' own edge, four shadows that far out and one soft one of twice it, in a line's outline
 * colour, which replaces their dark one; four more between them for an edge wider than the
 * caption's own, which four would leave notched at its corners; none for no width.
 */
function edgeIn(colour: string, width: number): string {
  if (width <= 0) {
    return "none";
  }
  const out = em(width);
  const across = em(width * Math.SQRT1_2);
  const corners =
    width > ownEdgeWidth
      ? [
          `${across} ${across} 0 ${colour}`,
          `-${across} ${across} 0 ${colour}`,
          `${across} -${across} 0 ${colour}`,
          `-${across} -${across} 0 ${colour}`,
        ]
      : [];
  return [
    `${out} 0 0 ${colour}`,
    `-${out} 0 0 ${colour}`,
    `0 ${out} 0 ${colour}`,
    `0 -${out} 0 ${colour}`,
    ...corners,
    `0 0 ${em(width * 2)} ${colour}`,
  ].join(", ");
}

/**
 * Draws line in look's colours (D656 §1), its edge as wide as its file says where it stands at its
 * file's point (isAtItsPoint) and no thinner than the caption's own elsewhere (D703), and its parts
 * in their own colours and sizes, set once (D702); a karaoke line's syllables split them after.
 */
function drawLook(line: HTMLElement, look: LineLook, isAtItsPoint: boolean): void {
  const { style } = line;
  style.color = look.colours.text;
  style.textShadow = edgeIn(look.colours.outline, edgeWidthOf(look, isAtItsPoint));
  if (look.parts !== undefined) {
    drawLineParts(line, look.parts);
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
  if (drawn?.kind === "drawn" && drawn.look !== undefined) {
    drawLook(line, drawn.look, drawn.at !== undefined && drawn.at.isByAlignment !== true);
  }
  if (drawn?.kind === "drawn" && drawn.at === undefined && drawn.turn !== undefined) {
    // At the foot, turned about its bottom's middle once, as it is made, and stacked with the other
    // lines there by its level box, as before: the simplest, and a turned line at the foot is rare.
    line.style.transform = cssRotationOf(drawn.turn.degrees);
    line.style.transformOrigin = "50% 100%";
  }
  return line;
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
  const placed =
    at === undefined ? undefined : placedOf(caption, words, { at, turn: drawn?.turn, startTime });
  return { cue, words, placed, ...changingOf(words, { drawn, startTime }) };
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
  },
): PlacedCaptionLine {
  const own = caption.ownerDocument.createElement("div");
  own.className = `${caption.className} ${caption.className}--placed`;
  own.setAttribute("aria-hidden", "true");
  own.append(words);
  return { element: own, at: line.at, turn: line.turn, startTime: line.startTime };
}

/** Gives the browser a new line's fade, and its turn at the foot, to animate whole (D699 §1). */
function animateLine(line: CueLine, animations: LineAnimations): void {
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

/** Takes a line that is no longer shown off the page, its animations ended. */
function removeLine(line: CueLine, animations: LineAnimations): void {
  animations.stop(line.words);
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

/** Whether two lists hold the same cues in the same order. */
function isSameCues(one: readonly object[], other: readonly object[]): boolean {
  return one.length === other.length && one.every((cue, index) => cue === other[index]);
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
  const isSame = isSameCues(
    shown.cues.map((one) => one.cue),
    before.map((line) => line.cue),
  );
  if (isSame) {
    return undefined;
  }
  const lines = shown.cues.map(
    (one) => before.find((line) => line.cue === one.cue) ?? cueLineOf(caption, one),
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
 * Draws lines' karaoke, fading and turning lines as they stand at the video's time now: what an
 * animation of them is drawn over, and all a browser that animates nothing draws (D699 §6); the
 * video's time a karaoke syllable next lights at, undefined for none.
 */
export function drawLinesAt(lines: readonly CueLine[], now: number): number | undefined {
  drawFadesAt(
    lines.flatMap((line) => (line.fading === undefined ? [] : [line.fading])),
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
