// SPDX-License-Identifier: MPL-2.0

import {
  fieldsOf,
  formatNamesOf,
  kindOf,
  overrideBlock,
  sectionLines,
  transformTag,
} from "./ass-text.ts";
import {
  alphaOf,
  lineFadeOf,
  transformFadeOf,
  transformTimes,
  type LineFade,
} from "./line-fade.ts";
import { movedPlaceOf, type LineMove } from "./line-move.ts";
import { hasDrawing, lineShapeOf, type LineShape } from "./line-shape.ts";
import { joinedRuns, type LineInRun } from "./line-run.ts";
import {
  isLevel,
  pivotOf,
  rotationOf,
  turningsOf,
  type LineTurn,
  type TurnOverTime,
} from "./line-turn.ts";
import {
  lineLookOf,
  marginOf,
  ssaAlignmentOf,
  stylesOf,
  type LineLook,
  type Styles,
  type TrackStyle,
} from "./subtitle-colours.ts";

/**
 * The override tags that leave a subtitle plain (D611): italic, bold, underline and strike-out, on,
 * off or back to the style's own, which the browser's captions show as WebVTT's own <i>, <b> and <u>.
 * Every other tag places, moves, colours, sizes or animates its text, which only JASSUB draws.
 */
const plainTag = /^[ibus][01]?$/;

/** Whether an event's text carries an override tag other than plain emphasis. */
function hasStyledTag(text: string): boolean {
  for (const block of text.matchAll(overrideBlock)) {
    // What comes before a block's first backslash is a comment libass does not show, not a tag.
    const tags = (block[1] ?? "").split("\\").slice(1);
    if (tags.some((tag) => tag.trim() !== "" && !plainTag.test(tag.trim()))) {
      return true;
    }
  }
  return false;
}

/** Whether a Dialogue's own margins or effect move or animate it. */
function hasPlacement(fields: ReadonlyMap<string, string>): boolean {
  const margins = ["marginl", "marginr", "marginv"].map((name) => fields.get(name) ?? "0");
  return margins.some((margin) => Number(margin) !== 0) || (fields.get("effect") ?? "") !== "";
}

/** The names of an [Events] Format line, in lower case, or undefined when it names no style or text last. */
function formatOf(line: string): string[] | undefined {
  const names = formatNamesOf(line);
  return names.at(-1) === "text" && names.includes("style") ? names : undefined;
}

/**
 * Whether an ASS track's styling or placement matters, so JASSUB must draw it as its author styled
 * it; when it does not, the browser's own captions show it (D611). This is the one place the rule
 * lives. It matters when any Dialogue carries an override tag other than plain emphasis
 * (`plainTag`), when the Dialogues use more than one style, or when one has margins of its own or an
 * effect, or uses a style whose Angle turns it; the styles' other fields are not read. A subtitle FFmpeg converted from SubRip or WebVTT
 * is plain unless its source placed (`{\an8}`) or coloured (`<font color>`) a line. Text this cannot
 * read matters, so JASSUB keeps it.
 */
export function doesStylingMatter(assText: string): boolean {
  let format: string[] | undefined;
  const styles = new Set<string>();
  const turnedStyles = new Set(
    [...stylesOf(assText)].filter(([, style]) => !isLevel(style.angle)).map(([name]) => name),
  );
  for (const line of sectionLines(assText, "[events]")) {
    const kind = kindOf(line);
    if (kind === "format") {
      format = formatOf(line);
      if (format === undefined) {
        return true;
      }
    } else if (kind === "dialogue") {
      const fields = format === undefined ? undefined : fieldsOf(line, format);
      if (fields === undefined || isStyledEvent(fields, { styles, turnedStyles })) {
        return true;
      }
    }
  }
  return format === undefined;
}

/**
 * Whether one Dialogue's styling matters, track.styles holding those the Dialogues before it used: it
 * adds its own. A style in track.turnedStyles turns its lines, so it matters alone. A `\frz`
 * or `\org` tag is not plain emphasis, so `hasStyledTag` already counts it.
 */
function isStyledEvent(
  fields: ReadonlyMap<string, string>,
  track: { readonly styles: Set<string>; readonly turnedStyles: ReadonlySet<string> },
): boolean {
  const style = (fields.get("style") ?? "").replace(/^\*/, "");
  track.styles.add(style);
  return (
    track.styles.size > 1 ||
    track.turnedStyles.has(style) ||
    hasPlacement(fields) ||
    hasStyledTag(fields.get("text") ?? "")
  );
}

/** Where a placed line stands, by `\pos` or by its alignment (D659), and which of its points is there. */
export interface PlacedLine {
  /** Its point, as a share of the picture's width from its left and of its height from its top. */
  readonly x: number;
  readonly y: number;
  /**
   * Which point of the line stands there, by `\an`'s numbering, a numeric keypad's: 1 to 3 its
   * bottom, 4 to 6 its middle, 7 to 9 its top, each from left to right. 2, its bottom's middle,
   * unless the line names one.
   */
  readonly alignment: number;
  /** How it moves from there as it shows (D690), to a point in the same shares; undefined for still. */
  readonly move?: LineMove;
  /** Its place in a run of lines drawn as one (D704); undefined for a line of no run. */
  readonly run?: LineInRun;
  /**
   * Whether it stands where its alignment alone puts it, with no `\pos` or `\move`: such lines
   * stack at their place (D659 §4); a line the file gives a point stands at it (D700).
   */
  readonly isByAlignment?: boolean;
}

/**
 * The part of a line's time Simple shows it in (D653, D654), in seconds from the line's start: from
 * the start of its fade-in or reveal until the end of its fade-out or hide.
 */
interface ShownWindow {
  readonly from: number;
  readonly until: number;
}

/**
 * How Simple draws a line (D616 §3): left out, or drawn otherwise than every line is. A drawn line is
 * at its place (`at`) or, undefined, at the foot; and it shows only within its window (`shown`, D653)
 * or, undefined, for its whole time; in its file's colours (`look`, D656) or, with none, the
 * caption's own; turned about the screen's axis by `turn` or, undefined, level; and fading in and out
 * by `fade`, animated by the browser (D689, D699), or, undefined, wholly seen. A line in no SimpleLines is drawn as the page's caption draws every line, at the
 * foot of the picture for its whole time, in the caption's colours.
 */
export type SimpleLine =
  | { readonly kind: "leftOut" }
  | {
      readonly kind: "drawn";
      readonly at: PlacedLine | undefined;
      readonly shown: ShownWindow | undefined;
      readonly look?: LineLook;
      readonly turn?: LineTurn;
      readonly fade?: LineFade;
      /** The drawing it is, in place of words (D706 §3). */
      readonly shape?: LineShape;
    };

/**
 * The lines of a track Simple draws otherwise than at the foot for their whole time in the caption's
 * colours (D616 §3, D653, D656, D659), by `simpleLineKey`: those placed by `\pos` or `\move`, or by
 * an alignment other than the bottom's middle, drawn at their place; those that fade or are revealed or hidden part way through, shown in part of their time;
 * those of a style whose colours are read, drawn in them; and drawings, a plain one drawn (D706 §3), any other left out.
 */
export type SimpleLines = ReadonlyMap<string, SimpleLine>;

/**
 * `\pos(x,y)`, a line's place in the track's frame; a `\move` is read by `movedPlaceOf` (D690).
 */
const placeTag = /^pos\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*[,)]/;

/** Whether an alpha tag makes a line's text not seen at all; undefined for a tag that is none. */
function isTransparentBy(tag: string): boolean | undefined {
  const alpha = alphaOf(tag);
  return alpha === undefined ? undefined : alpha === 0xff;
}

/**
 * The part of a line's time it is seen in by its alpha (D653, D654), in seconds from its start, the
 * line durationSeconds long and isTransparentAtStart as its tags before any transform say: from the
 * start (t1) of its first transform that reveals it, or its start when it is seen from it, until
 * the end (t2) of the next transform that hides it, or its end; a transform with no times running
 * the whole line. A line never revealed is shown never, from Infinity. Every other transform is not
 * drawn here: its size, scale, colour, blur or clip stays as it starts, and its turn is
 * `turningsOf`'s (D699).
 */
function revealedOf(
  text: string,
  isTransparentAtStart: boolean,
  durationSeconds: number,
): ShownWindow {
  let isTransparent = isTransparentAtStart;
  let from = isTransparent ? Number.POSITIVE_INFINITY : 0;
  for (const transform of text.matchAll(transformTag)) {
    const body = transform[1] ?? "";
    const isToTransparent = body
      .split("\\")
      .slice(1)
      .map((tag) => isTransparentBy(tag.trim()))
      .findLast((is) => is !== undefined);
    if (isToTransparent === undefined || isToTransparent === isTransparent) {
      continue;
    }
    const times = transformTimes.exec(body);
    isTransparent = isToTransparent;
    if (isTransparent) {
      return { from, until: times === null ? durationSeconds : Number(times[2]) / 1000 };
    }
    from = times === null ? 0 : Number(times[1]) / 1000;
  }
  return { from, until: durationSeconds };
}

/**
 * `\fad(in,out)`: a line fades in from its start and out to its end, so it is shown its whole time
 * (D654); its lengths are not read.
 */
const fadTag = /^fad\s*\(\s*[\d.]+\s*,\s*[\d.]+\s*\)/;

/**
 * `\fade(a1,a2,a3,t1,t2,t3,t4)`: a line fades in from t1 to t2 and out from t3 to t4, in ms from its
 * start; its alphas are not read.
 */
const fadeTag =
  /^fade\s*\(\s*(?:-?[\d.]+\s*,\s*){3}([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/;

/**
 * The part of a line's time a fade tag shows it in, in seconds from its start, the line
 * durationSeconds long; undefined for a tag that is not a fade. Simple shows a fading line from the
 * start of its fade-in until the end of its fade-out (the owner, 2026-12-09, D654): `\fad`'s whole
 * time, `\fade`'s t1 to t4; inside it the line fades (`lineFadeOf`, D689, D699).
 */
function fadeWindowOf(tag: string, durationSeconds: number): ShownWindow | undefined {
  if (fadTag.test(tag)) {
    return { from: 0, until: durationSeconds };
  }
  const fade = fadeTag.exec(tag);
  if (fade !== null) {
    const [t1 = 0, , , t4 = 0] = fade.slice(1, 5).map(Number);
    return { from: t1 / 1000, until: t4 / 1000 };
  }
  return undefined;
}

/** `\an<n>`, which point of a line stands at its place. */
const alignmentTag = /^an\s*([1-9])/;

/**
 * `\a<n>`, the legacy alignment tag, in SSA's numbering: a number straight after the `a`, so neither
 * `\an` nor `\alpha` is read as one.
 */
const legacyAlignmentTag = /^a\s*(\d+)/;

/** A Dialogue's time, h:mm:ss.cc, in centiseconds; NaN when it is not one. */
function centisecondsOf(time: string): number {
  const match = /^(\d+):(\d{1,2}):(\d{1,2})[.:](\d{1,3})$/.exec(time.trim());
  if (match === null) {
    return Number.NaN;
  }
  const [, hours = "", minutes = "", seconds = "", fraction = ""] = match;
  const hundredths = Math.round(Number(`0.${fraction}`) * 100);
  return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 100 + hundredths;
}

/**
 * The key a line is found by in SimpleLines (D616 §3): how long it shows, in centiseconds, and its
 * words, their breaks and runs of spaces as one space. Both are the same in a Dialogue and in the
 * WebVTT cue FFmpeg makes of it, however far the subtitle offset moves the cue. Lines of one key are
 * told apart by `nthLineKey`.
 */
export function simpleLineKey(durationCentiseconds: number, words: string): string {
  return `${String(Math.round(durationCentiseconds))}|${words.replace(/\s+/g, " ").trim()}`;
}

/**
 * The key of the line that is a track's nth, from 0 and in the order they start, of those key is the
 * key of: the first's is key itself. A sign set frame by frame is a run of lines of the same words
 * and length, each at its own place, and a sign in layers is two at the same time.
 */
export function nthLineKey(key: string, nth: number): string {
  return nth === 0 ? key : `${String(nth)}#${key}`;
}

/** A WebVTT cue's words, its markup and entities taken out, as FFmpeg wrote them from a Dialogue. */
export function cueWords(cueText: string): string {
  return cueText
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&lrm;|&rlm;/g, "")
    .replace(/&amp;/g, "&");
}

/** A Dialogue's words, its override blocks taken out and its breaks (`\N`, `\n`, `\h`) as spaces. */
function dialogueWords(text: string): string {
  return text.replace(overrideBlock, "").replace(/\\[Nnh]/g, " ");
}

/** The tags of a Dialogue's override blocks, each trimmed, in order. */
function tagsOf(text: string): string[] {
  return [...text.matchAll(overrideBlock)].flatMap((block) =>
    (block[1] ?? "")
      .split("\\")
      .slice(1)
      .map((tag) => tag.trim()),
  );
}

/**
 * How Simple draws one Dialogue (D616 §3), durationSeconds long, or undefined for at the foot for its
 * whole time: left out when it is a drawing Simple does not draw (`shapeOf`) or has an effect of its own, a banner or a
 * scroll; at its place when placed by `\pos` or `\move`, its first, as libass takes it; where its
 * alignment puts it when that is not the bottom's middle (`alignedPlaceOf`, D659); and shown only
 * while its first fade and its alpha's transforms say it is seen (D653, D654), left out when that is
 * never; in its style's colours as its tags change them, when track has read its style (D656); and
 * turned by its rotation about the screen's axis.
 */
function simpleLineOf(
  fields: ReadonlyMap<string, string>,
  track: ReadTrack,
  durationSeconds: number,
): SimpleLine | undefined {
  const read =
    (fields.get("effect") ?? "") === "" ? tagsReadOf(fields, durationSeconds) : "leftOut";
  if (read === "leftOut") {
    return { kind: "leftOut" };
  }
  const drawn = placeAndLookOf(fields, read, track);
  const shown = shownOf(read, drawn.look, durationSeconds);
  const shape = shapeOf(fields.get("text") ?? "", drawn, track.frame);
  if (shown === "never" || shape === "leftOut") {
    return { kind: "leftOut" };
  }
  return drawnLineOf({ ...drawn, shown, fade: read.fade, shape });
}

/**
 * The part of its time a line read so and looking so is shown in: the part it is seen in, or, for a
 * line whose words alone are never seen and whose edge has a width, its window, drawn for its edge
 * (D706 §2).
 */
function shownOf(
  read: {
    readonly seen: ShownWindow;
    readonly window: ShownWindow;
    readonly isOfWordsAlone: boolean;
  },
  look: LineLook | undefined,
  durationSeconds: number,
): ShownWindow | "never" | undefined {
  const seen = shownWindowOf(read.seen, durationSeconds);
  const hasEdgeAlone = read.isOfWordsAlone && (look?.edge?.width ?? 0) > 0;
  return seen === "never" && hasEdgeAlone ? shownWindowOf(read.window, durationSeconds) : seen;
}

/**
 * The drawing a Dialogue's text is, drawn so (D706 §3): undefined for words; "leftOut" for a drawing
 * Simple does not draw: one that is not plain (`lineShapeOf`), one with no `\\pos` or `\\move`, and
 * one whose style gives no colour.
 */
function shapeOf(
  text: string,
  drawn: { readonly at: PlacedLine | undefined; readonly look: LineLook | undefined },
  frame: Frame,
): LineShape | "leftOut" | undefined {
  if (!hasDrawing(text)) {
    return undefined;
  }
  const isAtItsPoint = drawn.at !== undefined && drawn.at.isByAlignment !== true;
  const shape = isAtItsPoint && drawn.look !== undefined ? lineShapeOf(text, frame) : undefined;
  return shape ?? "leftOut";
}

/** A line drawn so, or undefined for one drawn as at the foot, plain, for its whole time. */
function drawnLineOf(line: {
  readonly at: PlacedLine | undefined;
  readonly shown: ShownWindow | undefined;
  readonly look: LineLook | undefined;
  readonly turn: LineTurn | undefined;
  readonly fade: LineFade | undefined;
  readonly shape?: LineShape | undefined;
}): SimpleLine | undefined {
  const { at, shown, look, turn, fade, shape } = line;
  if ([at, shown, look, turn, fade].every((part) => part === undefined)) {
    return undefined;
  }
  return {
    kind: "drawn",
    at,
    shown,
    ...(look === undefined ? {} : { look }),
    ...(turn === undefined ? {} : { turn }),
    ...(fade === undefined ? {} : { fade }),
    ...(shape === undefined ? {} : { shape }),
  };
}

/**
 * Where a Dialogue stands, its tags read, and how it looks, by its style in track: at its `\pos` or
 * `\move` as a share of the frame, else where its alignment puts it (D659), its first `\an`, else its
 * style's, else 2, undefined for at the foot; in its style's colours as its tags change them (D656),
 * undefined for a style whose colours are not read; turned by its `\frz` or `\fr`, else its style's
 * Angle, about its `\org` as a share of the frame, undefined for level.
 */
function placeAndLookOf(
  fields: ReadonlyMap<string, string>,
  read: {
    readonly place: TagPlace | undefined;
    readonly alignment: number | undefined;
    readonly rotation: number | undefined;
    readonly turnings: readonly TurnOverTime[];
    readonly pivot: { readonly x: number; readonly y: number } | undefined;
  },
  track: ReadTrack,
): {
  readonly at: PlacedLine | undefined;
  readonly look: LineLook | undefined;
  readonly turn: LineTurn | undefined;
} {
  const style = styleOf(fields, track.styles);
  const look =
    style?.colours === undefined
      ? undefined
      : lineLookOf(fields.get("text") ?? "", { ...style, colours: style.colours }, track.styles);
  const alignment = read.alignment ?? style?.alignment ?? 2;
  const { frame } = track;
  const at =
    read.place === undefined
      ? alignedPlaceOf(alignment, marginsOf(fields, style), frame)
      : placedIn(read.place, frame, alignment);
  return { at, look, turn: turnOf(read, style?.angle ?? 0, frame) };
}

/**
 * How a Dialogue turns, its tags read: by its `\frz` or `\fr`, else its style's angle, then by its
 * turnings over its time (D699), about its `\org` as a share of frame; undefined for level throughout.
 */
function turnOf(
  read: {
    readonly rotation: number | undefined;
    readonly turnings: readonly TurnOverTime[];
    readonly pivot: { readonly x: number; readonly y: number } | undefined;
  },
  angle: number,
  frame: { readonly width: number; readonly height: number },
): LineTurn | undefined {
  const degrees = read.rotation ?? angle;
  const { pivot, turnings } = read;
  if (isLevel(degrees) && turnings.length === 0) {
    return undefined;
  }
  return {
    degrees,
    pivot:
      pivot === undefined ? undefined : { x: pivot.x / frame.width, y: pivot.y / frame.height },
    ...(turnings.length === 0 ? {} : { turnings }),
  };
}

/**
 * A Dialogue's style, as styles has read it, or undefined for one it has not. A style named with a
 * leading asterisk is the one named without it, as libass takes it.
 */
function styleOf(fields: ReadonlyMap<string, string>, styles: Styles): TrackStyle | undefined {
  return styles.get((fields.get("style") ?? "").replace(/^\*/, ""));
}

/** A Dialogue's margins (D659): each its own where it is not 0, else its style's, else 0. */
function marginsOf(
  fields: ReadonlyMap<string, string>,
  style: TrackStyle | undefined,
): { readonly left: number; readonly right: number; readonly vertical: number } {
  const ownOr = (name: string, styles: number | undefined): number => {
    const own = marginOf(fields.get(name));
    return own === 0 ? (styles ?? 0) : own;
  };
  return {
    left: ownOr("marginl", style?.margins.left),
    right: ownOr("marginr", style?.margins.right),
    vertical: ownOr("marginv", style?.margins.vertical),
  };
}

/**
 * Where a line with no `\pos` stands by its alignment (D659), as a share of frame: undefined for the
 * bottom's middle, the foot, where the page's caption draws it; otherwise the edge or corner of the
 * frame the alignment names, inset by margins (a middle row or column halfway, a centre column
 * halfway between the left and right margins, as libass centres it), its point the alignment's. Lines
 * there stack where they are drawn (`placeLines` in page-caption.ts, D659 §4).
 */
function alignedPlaceOf(
  alignment: number,
  margins: { readonly left: number; readonly right: number; readonly vertical: number },
  frame: Frame,
): PlacedLine | undefined {
  if (alignment === 2) {
    return undefined;
  }
  const column = (alignment - 1) % 3; // 0 left, 1 centre, 2 right
  const row = Math.floor((alignment - 1) / 3); // 0 bottom, 1 middle, 2 top
  const xs = [
    margins.left,
    (margins.left + frame.width - margins.right) / 2,
    frame.width - margins.right,
  ];
  const ys = [frame.height - margins.vertical, frame.height / 2, margins.vertical];
  return {
    x: (xs[column] ?? 0) / frame.width,
    y: (ys[row] ?? 0) / frame.height,
    alignment,
    isByAlignment: true,
  };
}

/**
 * The alignment a tag names, by `\an`'s numbering: with `\an`, or with the legacy `\a` in SSA's
 * (D659); a line's first of either counting, as libass takes it.
 */
function alignmentOf(tag: string): number | undefined {
  const named = alignmentTag.exec(tag)?.[1];
  if (named !== undefined) {
    return Number(named);
  }
  const legacy = legacyAlignmentTag.exec(tag)?.[1];
  return legacy === undefined ? undefined : ssaAlignmentOf(Number(legacy));
}

/** A line's alpha after tag, from its alpha before: its value, and whether its words' alone (`\1a`). */
function alphaReadBy(
  alpha: { readonly value: number; readonly isOfWordsAlone: boolean },
  tag: string,
): { readonly value: number; readonly isOfWordsAlone: boolean } {
  const value = alphaOf(tag);
  return value === undefined ? alpha : { value, isOfWordsAlone: /^1a/i.test(tag) };
}

/**
 * What a Dialogue's tags say Simple does with it (D616 §3, D653), the line durationSeconds long:
 * "leftOut" for a tag that leaves it out; otherwise its first `\pos` or `\move` place, in the script's
 * frame, its first `\an` or `\a` alignment, undefined where it names none, so its style's holds (D659), and
 * when it is seen: within its first fade's window, and while its alpha's transforms show it (D654);
 * how that first fade fades it (`lineFadeOf`, D689), or else the transforms of its alpha
 * (`transformFadeOf`, D706 §1);
 * and how it turns about the screen's axis: its first `\org`, as libass takes it, the last
 * `\frz` or `\fr` of the blocks before its first words (`rotationBeforeWordsOf`), and the turnings
 * over its time of the transforms there (`turningsOf`, D699). Tags inside a transform are read
 * otherwise only for its alpha.
 */
function tagsReadOf(
  fields: ReadonlyMap<string, string>,
  durationSeconds: number,
):
  | "leftOut"
  | {
      readonly place: TagPlace | undefined;
      readonly alignment: number | undefined;
      readonly rotation: number | undefined;
      readonly turnings: readonly TurnOverTime[];
      readonly pivot: { readonly x: number; readonly y: number } | undefined;
      readonly seen: ShownWindow;
      /** The line's first fade's window, or its whole time. */
      readonly window: ShownWindow;
      /** Whether the alpha it starts with is its words' alone (`\\1a`), its edge's as it was. */
      readonly isOfWordsAlone: boolean;
      readonly fade: LineFade | undefined;
    } {
  const text = fields.get("text") ?? "";
  let place: TagPlace | undefined;
  let alignment: number | undefined;
  let pivot: { readonly x: number; readonly y: number } | undefined;
  // The first fade's window, its whole time for a `\fad`, so a later fade changes nothing.
  let faded: FadedLine | undefined;
  let alpha = { value: 0, isOfWordsAlone: false };
  const untransformed = text.replace(transformTag, "");
  for (const tag of tagsOf(untransformed)) {
    place ??= placeOf(tag, durationSeconds);
    alignment ??= alignmentOf(tag);
    pivot ??= pivotOf(tag);
    faded ??= fadedBy(tag, durationSeconds);
    alpha = alphaReadBy(alpha, tag);
  }
  const { window, fade } = faded ?? {
    window: { from: 0, until: durationSeconds },
    fade: undefined,
  };
  const seen = bothOf(window, revealedOf(text, alpha.value === 0xff, durationSeconds));
  const rotation = rotationBeforeWordsOf(untransformed);
  const turnings = turningsOf(text, durationSeconds);
  return {
    place,
    alignment,
    rotation,
    turnings,
    pivot,
    seen,
    window,
    isOfWordsAlone: alpha.isOfWordsAlone,
    fade: fade ?? transformFadeOf(text, alpha.value, durationSeconds),
  };
}

/**
 * What a fade does to a line: the window it is shown in (D654) and how it fades inside it (D689),
 * undefined for a fade of no length, which leaves it wholly seen.
 */
interface FadedLine {
  readonly window: ShownWindow;
  readonly fade: LineFade | undefined;
}

/** What a fade tag does to a line durationSeconds long; undefined for a tag that is not a fade. */
function fadedBy(tag: string, durationSeconds: number): FadedLine | undefined {
  const window = fadeWindowOf(tag, durationSeconds);
  return window === undefined ? undefined : { window, fade: lineFadeOf(tag, durationSeconds) };
}

/**
 * A line's rotation about the screen's axis, its transforms taken out: the last `\frz` or `\fr`
 * in the override blocks before its first words, undefined for none. libass applies a rotation to
 * the run of words after it, so a line could turn part by part; Simple draws a line as one element,
 * turned one way, the way its first words are.
 */
function rotationBeforeWordsOf(text: string): number | undefined {
  const blocksBeforeWords = /^(?:\{[^}]*\})*/.exec(text)?.[0] ?? "";
  return tagsOf(blocksBeforeWords)
    .map(rotationOf)
    .findLast((rotation) => rotation !== undefined);
}

/** The place a `\pos` or `\move` tag puts a line at, its first point, or undefined for another tag. */
function placeOf(tag: string, durationSeconds: number): TagPlace | undefined {
  const at = placeTag.exec(tag);
  return at === null ? movedPlaceOf(tag, durationSeconds) : { x: Number(at[1]), y: Number(at[2]) };
}

/** A line's place by its `\pos` or `\move`, in the script's frame, and how a `\move` moves it. */
interface TagPlace {
  readonly x: number;
  readonly y: number;
  readonly move?: LineMove;
}

/** A tag's place as shares of frame, the line's point there the alignment's. */
function placedIn(place: TagPlace, frame: Frame, alignment: number): PlacedLine {
  const { move } = place;
  return {
    x: place.x / frame.width,
    y: place.y / frame.height,
    alignment,
    ...(move === undefined
      ? {}
      : { move: { ...move, x: move.x / frame.width, y: move.y / frame.height } }),
  };
}

/** The part of a line's time two windows both show it in, empty when they do not meet. */
function bothOf(one: ShownWindow, other: ShownWindow): ShownWindow {
  return { from: Math.max(one.from, other.from), until: Math.min(one.until, other.until) };
}

/**
 * The window a line durationSeconds long shows in, the part seen kept within its time: undefined for
 * its whole time, as with no fade, fades of 0 or no reveal, and "never" when its ends meet or cross.
 */
function shownWindowOf(
  seen: ShownWindow,
  durationSeconds: number,
): ShownWindow | "never" | undefined {
  const from = Math.max(seen.from, 0);
  const until = Math.min(seen.until, durationSeconds);
  if (from >= until) {
    return "never";
  }
  return from === 0 && until === durationSeconds ? undefined : { from, until };
}

/** The frame a track's places are given in, its script's resolution. */
interface Frame {
  readonly width: number;
  readonly height: number;
}

/** What a track gives each of its lines: the frame its places are in, and its styles' colours. */
interface ReadTrack {
  readonly frame: Frame;
  readonly styles: Styles;
}

/**
 * The frame a track's places are in, its [Script Info]'s PlayResX by PlayResY; where it names one
 * and not the other, or neither, the rest as libass works it out.
 */
function frameOf(assText: string): Frame {
  const named = (name: string): number => {
    const match = new RegExp(`^\\s*${name}\\s*:\\s*(\\d+)`, "im").exec(assText);
    return match === null ? 0 : Number(match[1]);
  };
  const width = named("PlayResX");
  const height = named("PlayResY");
  if (width <= 0 && height <= 0) {
    return { width: 384, height: 288 };
  }
  if (height <= 0) {
    return { width, height: width === 1280 ? 1024 : (width * 3) / 4 };
  }
  if (width <= 0) {
    return { width: height === 1024 ? 1280 : (height * 4) / 3, height };
  }
  return { width, height };
}

/**
 * The lines of an ASS track Simple draws otherwise than at the foot for their whole time (D616 §3):
 * each placed by `\pos`, or moved by `\move`, at its (first) place, as a share of the picture, and
 * each whose alignment is not the bottom's middle where that puts it (D659); each
 * that fades by `\fade`, or is revealed or hidden by a transform of its alpha, shown only from the
 * start of its fade-in or reveal until the end of its fade-out or hide (D653, D654); and each that
 * is a drawing left out; and each of a style whose colours are read, drawn in them as its tags
 * before its words change them (D656); and each turned about the screen's axis by its rotation or
 * its style's Angle. Every other line is drawn as the page's caption draws a
 * plain track's, as is a line this cannot read.
 */
export function simpleLinesOf(assText: string): SimpleLines {
  const track = { frame: frameOf(assText), styles: stylesOf(assText) };
  const read: KeyedLine[] = [];
  let format: string[] | undefined;
  for (const line of sectionLines(assText, "[events]")) {
    const kind = kindOf(line);
    if (kind === "format") {
      format = formatOf(line);
    }
    const fields = kind === "dialogue" && format !== undefined ? fieldsOf(line, format) : undefined;
    const keyed = fields === undefined ? undefined : keyedSimpleLineOf(fields, track);
    if (keyed !== undefined) {
      read.push(keyed);
    }
  }
  // Lines of the same words and length are told apart by their order, which is the order of the
  // cues FFmpeg makes of them: by their starts, and as the track has them where those are the same.
  const lines = new Map<string, SimpleLine>();
  const soFar = new Map<string, number>();
  for (const { key, drawn } of joinedRuns(read.toSorted((one, other) => one.start - other.start))) {
    const nth = soFar.get(key) ?? 0;
    soFar.set(key, nth + 1);
    if (drawn !== undefined) {
      lines.set(nthLineKey(key, nth), drawn);
    }
  }
  return lines;
}

/** A Dialogue by its key and its start, in centiseconds; drawn undefined for at the foot, plain. */
interface KeyedLine {
  readonly key: string;
  readonly words: string;
  readonly start: number;
  readonly end: number;
  readonly drawn: SimpleLine | undefined;
}

/** A Dialogue as Simple draws it, by its key; undefined for one whose times cannot be read. */
function keyedSimpleLineOf(
  fields: ReadonlyMap<string, string>,
  track: ReadTrack,
): KeyedLine | undefined {
  const start = centisecondsOf(fields.get("start") ?? "");
  const duration = centisecondsOf(fields.get("end") ?? "") - start;
  if (!Number.isFinite(duration)) {
    return undefined;
  }
  const words = dialogueWords(fields.get("text") ?? "");
  return {
    key: simpleLineKey(duration, words),
    words,
    start,
    end: start + duration,
    drawn: simpleLineOf(fields, track, duration / 100),
  };
}
