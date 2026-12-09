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
 * effect. The styles' own definitions are not read. A subtitle FFmpeg converted from SubRip or WebVTT
 * is plain unless its source placed (`{\an8}`) or coloured (`<font color>`) a line. Text this cannot
 * read matters, so JASSUB keeps it.
 */
export function doesStylingMatter(assText: string): boolean {
  let format: string[] | undefined;
  const styles = new Set<string>();
  for (const line of sectionLines(assText, "[events]")) {
    const kind = kindOf(line);
    if (kind === "format") {
      format = formatOf(line);
      if (format === undefined) {
        return true;
      }
    } else if (kind === "dialogue") {
      const fields = format === undefined ? undefined : fieldsOf(line, format);
      if (fields === undefined || isStyledEvent(fields, styles)) {
        return true;
      }
    }
  }
  return format === undefined;
}

/**
 * Whether one Dialogue's styling matters, styles holding those the Dialogues before it used: it adds
 * its own.
 */
function isStyledEvent(fields: ReadonlyMap<string, string>, styles: Set<string>): boolean {
  styles.add((fields.get("style") ?? "").replace(/^\*/, ""));
  return styles.size > 1 || hasPlacement(fields) || hasStyledTag(fields.get("text") ?? "");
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
  /**
   * Whether it stands where its alignment puts it rather than at a `\pos` (D659), so lines at the
   * same such place stack, as libass keeps them from overlapping; undefined for a `\pos` line.
   */
  readonly isStacked?: true;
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
 * caption's own. A line in no SimpleLines is drawn as the page's caption draws every line, at the
 * foot of the picture for its whole time, in the caption's colours.
 */
export type SimpleLine =
  | { readonly kind: "leftOut" }
  | {
      readonly kind: "drawn";
      readonly at: PlacedLine | undefined;
      readonly shown: ShownWindow | undefined;
      readonly look?: LineLook;
    };

/**
 * The lines of a track Simple draws otherwise than at the foot for their whole time in the caption's
 * colours (D616 §3, D653, D656, D659), by `simpleLineKey`: those placed by `\pos` or `\move`, or by
 * an alignment other than the bottom's middle, drawn at their place; those that fade or are revealed or hidden part way through, shown in part of their time;
 * those of a style whose colours are read, drawn in them; and drawings, left out.
 */
export type SimpleLines = ReadonlyMap<string, SimpleLine>;

/**
 * The override tag by which Simple leaves a line out (D616 §3): a drawing, `\p` above 0, which is
 * shapes, not words. Every other line is drawn once, unchanged, between one blink on and one blink
 * off (D653, D654): a line that moves (`\move`) stands at its first point; one that changes as it shows
 * (`\t`) is drawn as its tags before any transform say, unless the transform reveals or hides it
 * (`revealedOf`); one coloured syllable by syllable (the karaoke tags) is drawn whole; and one that
 * fades (`\fad`, `\fade`) shows from its fade-in's start until its fade-out's end (`fadeWindowOf`).
 */
const leftOutTag = /^p\s*[1-9]/;

/**
 * `\pos(x,y)`, a line's place in the track's frame, or `\move(x1,y1,x2,y2…)`, whose first point
 * Simple stands the line at, never moving it (D653).
 */
const placeTag = /^(?:pos|move)\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*[,)]/;

/** A transform's times, t1 and t2 in ms from the line's start, before its tags. */
const transformTimes = /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/;

/** `\alpha&H<hex>&` or `\1a&H<hex>&`, how transparent a line's text is: FF not seen at all. */
const alphaTag = /^(?:alpha|1a)\s*&?h?([0-9a-f]{1,2})/i;

/** Whether an alpha tag makes a line's text not seen at all; undefined for a tag that is none. */
function isTransparentBy(tag: string): boolean | undefined {
  const alpha = alphaTag.exec(tag);
  return alpha === null ? undefined : Number.parseInt(alpha[1] ?? "", 16) === 0xff;
}

/**
 * The part of a line's time it is seen in by its alpha (D653, D654), in seconds from its start, the
 * line durationSeconds long and isTransparentAtStart as its tags before any transform say: from the
 * start (t1) of its first transform that reveals it, or its start when it is seen from it, until
 * the end (t2) of the next transform that hides it, or its end; a transform with no times running
 * the whole line. A line never revealed is shown never, from Infinity. Every other transform is not
 * drawn: its size, scale, rotation, colour, blur or clip stays as it starts.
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
 * durationSeconds long; undefined for a tag that is not a fade. Simple shows a fading line, with no
 * fading, from the start of its fade-in until the end of its fade-out (the owner, 2026-12-09, D654):
 * `\fad`'s whole time, `\fade`'s t1 to t4.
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
 * WebVTT cue FFmpeg makes of it, however far the subtitle offset moves the cue.
 */
export function simpleLineKey(durationCentiseconds: number, words: string): string {
  return `${String(Math.round(durationCentiseconds))}|${words.replace(/\s+/g, " ").trim()}`;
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
 * whole time: left out when it is a drawing (`leftOutTag`) or has an effect of its own, a banner or a
 * scroll; at its place when placed by `\pos` or `\move`, its first, as libass takes it; where its
 * alignment puts it when that is not the bottom's middle (`alignedPlaceOf`, D659); and shown only
 * while its first fade and its alpha's transforms say it is seen (D653, D654), left out when that is
 * never; and in its style's colours as its tags change them, when track has read its style (D656).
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
  const shown = shownWindowOf(read.seen, durationSeconds);
  if (shown === "never") {
    return { kind: "leftOut" };
  }
  const { at, look } = placeAndLookOf(fields, read, track);
  if (at === undefined && shown === undefined && look === undefined) {
    return undefined;
  }
  return { kind: "drawn", at, shown, ...(look === undefined ? {} : { look }) };
}

/**
 * Where a Dialogue stands, its tags read, and how it looks, by its style in track: at its `\pos` or
 * `\move` as a share of the frame, else where its alignment puts it (D659), its first `\an`, else its
 * style's, else 2, undefined for at the foot; in its style's colours as its tags change them (D656),
 * undefined for a style whose colours are not read.
 */
function placeAndLookOf(
  fields: ReadonlyMap<string, string>,
  read: {
    readonly place: { readonly x: number; readonly y: number } | undefined;
    readonly alignment: number | undefined;
  },
  track: ReadTrack,
): { readonly at: PlacedLine | undefined; readonly look: LineLook | undefined } {
  const style = styleOf(fields, track.styles);
  const look =
    style?.colours === undefined ? undefined : lineLookOf(fields.get("text") ?? "", style.colours);
  const alignment = read.alignment ?? style?.alignment ?? 2;
  const { frame } = track;
  const at =
    read.place === undefined
      ? alignedPlaceOf(alignment, marginsOf(fields, style), frame)
      : { x: read.place.x / frame.width, y: read.place.y / frame.height, alignment };
  return { at, look };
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
 * halfway between the left and right margins, as libass centres it), its point the alignment's, and
 * stacked with other lines there.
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
    isStacked: true,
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

/**
 * What a Dialogue's tags say Simple does with it (D616 §3, D653), the line durationSeconds long:
 * "leftOut" for a tag that leaves it out; otherwise its first `\pos` or `\move` place, in the script's
 * frame, its first `\an` or `\a` alignment, undefined where it names none, so its style's holds (D659), and
 * when it is seen: within its first fade's window, and while its alpha's transforms show it (D654).
 * Tags inside a transform are read only for its alpha.
 */
function tagsReadOf(
  fields: ReadonlyMap<string, string>,
  durationSeconds: number,
):
  | "leftOut"
  | {
      readonly place: { readonly x: number; readonly y: number } | undefined;
      readonly alignment: number | undefined;
      readonly seen: ShownWindow;
    } {
  const text = fields.get("text") ?? "";
  let place: { x: number; y: number } | undefined;
  let alignment: number | undefined;
  // The first fade's window, its whole time for a `\fad`, so a later fade changes nothing.
  let faded: ShownWindow | undefined;
  let isTransparent = false;
  for (const tag of tagsOf(text.replace(transformTag, ""))) {
    if (leftOutTag.test(tag)) {
      return "leftOut";
    }
    place ??= placeOf(tag);
    alignment ??= alignmentOf(tag);
    faded ??= fadeWindowOf(tag, durationSeconds);
    isTransparent = isTransparentBy(tag) ?? isTransparent;
  }
  const seen = bothOf(
    faded ?? { from: 0, until: durationSeconds },
    revealedOf(text, isTransparent, durationSeconds),
  );
  return { place, alignment, seen };
}

/** The place a `\pos` or `\move` tag puts a line at, its first point, or undefined for another tag. */
function placeOf(tag: string): { x: number; y: number } | undefined {
  const at = placeTag.exec(tag);
  return at === null ? undefined : { x: Number(at[1]), y: Number(at[2]) };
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
 * before its words change them (D656). Every other line is drawn as the page's caption draws a
 * plain track's, as is a line this cannot read.
 */
export function simpleLinesOf(assText: string): SimpleLines {
  const track = { frame: frameOf(assText), styles: stylesOf(assText) };
  const lines = new Map<string, SimpleLine>();
  let format: string[] | undefined;
  for (const line of sectionLines(assText, "[events]")) {
    const kind = kindOf(line);
    if (kind === "format") {
      format = formatOf(line);
    }
    const fields = kind === "dialogue" && format !== undefined ? fieldsOf(line, format) : undefined;
    const keyed = fields === undefined ? undefined : keyedSimpleLineOf(fields, track);
    // Two lines of the same words and length: the first one's way stands.
    if (keyed !== undefined && !lines.has(keyed.key)) {
      lines.set(keyed.key, keyed.drawn);
    }
  }
  return lines;
}

/** A Dialogue Simple draws otherwise than at the foot, by its key; undefined for at the foot. */
function keyedSimpleLineOf(
  fields: ReadonlyMap<string, string>,
  track: ReadTrack,
): { readonly key: string; readonly drawn: SimpleLine } | undefined {
  const duration =
    centisecondsOf(fields.get("end") ?? "") - centisecondsOf(fields.get("start") ?? "");
  if (!Number.isFinite(duration)) {
    return undefined;
  }
  const drawn = simpleLineOf(fields, track, duration / 100);
  if (drawn === undefined) {
    return undefined;
  }
  return { key: simpleLineKey(duration, dialogueWords(fields.get("text") ?? "")), drawn };
}
