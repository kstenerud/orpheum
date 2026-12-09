// SPDX-License-Identifier: MPL-2.0

/**
 * The override tags that leave a subtitle plain (D611): italic, bold, underline and strike-out, on,
 * off or back to the style's own, which the browser's captions show as WebVTT's own <i>, <b> and <u>.
 * Every other tag places, moves, colours, sizes or animates its text, which only JASSUB draws.
 */
const plainTag = /^[ibus][01]?$/;

/** An override block of a Dialogue's text: the tags inside its braces. */
const overrideBlock = /\{([^}]*)\}/g;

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

/** The fields of one Dialogue line by the [Events] Format line's names, or undefined when too few. */
function fieldsOf(line: string, format: readonly string[]): Map<string, string> | undefined {
  const values: string[] = [];
  let rest = line.slice(line.indexOf(":") + 1).trimStart();
  // The last field, the text, keeps its commas.
  for (let index = 0; index < format.length - 1; index++) {
    const comma = rest.indexOf(",");
    if (comma < 0) {
      return undefined;
    }
    values.push(rest.slice(0, comma).trim());
    rest = rest.slice(comma + 1);
  }
  values.push(rest);
  return new Map(format.map((name, index) => [name, values[index] ?? ""]));
}

/** Whether a Dialogue's own margins or effect move or animate it. */
function hasPlacement(fields: ReadonlyMap<string, string>): boolean {
  const margins = ["marginl", "marginr", "marginv"].map((name) => fields.get(name) ?? "0");
  return margins.some((margin) => Number(margin) !== 0) || (fields.get("effect") ?? "") !== "";
}

/** The names of an [Events] Format line, in lower case, or undefined when it names no style or text last. */
function formatOf(line: string): string[] | undefined {
  const names = line
    .slice(line.indexOf(":") + 1)
    .split(",")
    .map((name) => name.trim().toLowerCase());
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
  for (const line of eventLines(assText)) {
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

/** The lines of a track's [Events] section, trimmed. */
function eventLines(assText: string): string[] {
  const lines: string[] = [];
  let isInEvents = false;
  for (const rawLine of assText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[")) {
      isInEvents = line.toLowerCase() === "[events]";
    } else if (isInEvents) {
      lines.push(line);
    }
  }
  return lines;
}

/** What a line of the [Events] section is, its name before the colon in lower case: "dialogue", "format". */
function kindOf(line: string): string {
  const colon = line.indexOf(":");
  return colon < 0 ? "" : line.slice(0, colon).trim().toLowerCase();
}

/**
 * Whether one Dialogue's styling matters, styles holding those the Dialogues before it used: it adds
 * its own.
 */
function isStyledEvent(fields: ReadonlyMap<string, string>, styles: Set<string>): boolean {
  styles.add((fields.get("style") ?? "").replace(/^\*/, ""));
  return styles.size > 1 || hasPlacement(fields) || hasStyledTag(fields.get("text") ?? "");
}

/** Where a line placed by `\pos` stands, and which of its points is there. */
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
}

/**
 * The part of a fading line's time Simple shows it in (D653), in seconds from the line's start: from
 * the halfway point of its fade-in until the halfway point of its fade-out.
 */
export interface ShownWindow {
  readonly from: number;
  readonly until: number;
}

/**
 * How Simple draws a line (D616 §3): left out, or drawn otherwise than every line is. A drawn line is
 * at its place (`at`) or, undefined, at the foot; and it shows only within its window (`shown`, D653)
 * or, undefined, for its whole time. A line in no SimpleLines is drawn as the page's caption draws
 * every line, at the foot of the picture for its whole time.
 */
export type SimpleLine =
  | { readonly kind: "leftOut" }
  | {
      readonly kind: "drawn";
      readonly at: PlacedLine | undefined;
      readonly shown: ShownWindow | undefined;
    };

/**
 * The lines of a track Simple draws otherwise than at the foot for their whole time (D616 §3, D653),
 * by `simpleLineKey`: those placed by `\pos` or `\move`, drawn at their place; those that fade or
 * are revealed or hidden, shown in part of their time; and drawings, left out.
 */
export type SimpleLines = ReadonlyMap<string, SimpleLine>;

/**
 * The override tag by which Simple leaves a line out (D616 §3): a drawing, `\p` above 0, which is
 * shapes, not words. Every other line is drawn once, unchanged, between one blink on and one blink
 * off (D653): a line that moves (`\move`) stands at its first point; one that changes as it shows
 * (`\t`) is drawn as its tags before any transform say, unless the transform reveals or hides it
 * (`revealedOf`); one coloured syllable by syllable (the karaoke tags) is drawn whole; and one that
 * fades (`\fad`, `\fade`) shows only between its fades' halfway points (`fadeHalfwaysOf`).
 */
const leftOutTag = /^p\s*[1-9]/;

/**
 * `\pos(x,y)`, a line's place in the track's frame, or `\move(x1,y1,x2,y2…)`, whose first point
 * Simple stands the line at, never moving it (D653).
 */
const placeTag = /^(?:pos|move)\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*[,)]/;

/**
 * `\t(…)`, a transform, its body in the group: its times and acceleration, then its tags, whose own
 * parentheses (a `\clip`) it may hold.
 */
const transformTag = /\\t\s*\(((?:[^()]|\([^()]*\))*)\)/g;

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
 * The part of a line's time it is seen in by its alpha (D653), in seconds from its start, the line
 * durationSeconds long and isTransparentAtStart as its tags before any transform say: from its
 * first transform that reveals it, or its start when it is seen from it, until the next transform
 * that hides it, or its end; each transform blinking at its halfway point, (t1+t2)/2, a transform
 * with no times running the whole line. A line never revealed is shown never, from Infinity. Every
 * other transform is not drawn: its size, scale, rotation, colour, blur or clip stays as it starts.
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
    const halfway =
      times === null ? durationSeconds / 2 : (Number(times[1]) + Number(times[2])) / 2 / 1000;
    isTransparent = isToTransparent;
    if (isTransparent) {
      return { from, until: halfway };
    }
    from = halfway;
  }
  return { from, until: durationSeconds };
}

/** `\fad(in,out)`: how long a line fades in from its start and out to its end, in ms. */
const fadTag = /^fad\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/;

/**
 * `\fade(a1,a2,a3,t1,t2,t3,t4)`: a line fades in from t1 to t2 and out from t3 to t4, in ms from its
 * start; its alphas are not read.
 */
const fadeTag =
  /^fade\s*\(\s*(?:-?[\d.]+\s*,\s*){3}([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/;

/**
 * Where a line's fades are halfway, in seconds from its start, the line durationSeconds long;
 * undefined for a tag that is not a fade. Simple shows a fading line between these points, with no
 * fading: it blinks off halfway through its fade-out (the owner, 2026-12-09), and, the lead's reading
 * of the same rule for the fade-in, blinks on halfway through its fade-in (D653).
 */
function fadeHalfwaysOf(tag: string, durationSeconds: number): ShownWindow | undefined {
  const fad = fadTag.exec(tag);
  if (fad !== null) {
    return {
      from: Number(fad[1]) / 2 / 1000,
      until: durationSeconds - Number(fad[2]) / 2 / 1000,
    };
  }
  const fade = fadeTag.exec(tag);
  if (fade !== null) {
    const [t1 = 0, t2 = 0, t3 = 0, t4 = 0] = fade.slice(1, 5).map(Number);
    return { from: (t1 + t2) / 2 / 1000, until: (t3 + t4) / 2 / 1000 };
  }
  return undefined;
}

/** `\an<n>`, which point of a line stands at its place. */
const alignmentTag = /^an\s*([1-9])/;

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
 * scroll; at its place when placed by `\pos` or `\move`, its first, as libass takes it, an alignment
 * tag such as `\an8` on a line not placed changing nothing; and shown only while its first fade's
 * halfway points and its alpha's transforms say it is seen (D653), left out when that is never.
 */
function simpleLineOf(
  fields: ReadonlyMap<string, string>,
  frame: Frame,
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
  const { place, alignment } = read;
  if (place === undefined && shown === undefined) {
    return undefined;
  }
  const at =
    place === undefined
      ? undefined
      : { x: place.x / frame.width, y: place.y / frame.height, alignment };
  return { kind: "drawn", at, shown };
}

/**
 * What a Dialogue's tags say Simple does with it (D616 §3, D653), the line durationSeconds long:
 * "leftOut" for a tag that leaves it out; otherwise its first `\pos` or `\move` place, in the script's
 * frame, its last `\an` alignment, 2 unless named, and when it is seen: between its first fade's
 * halfway points, and while its alpha's transforms show it. Tags inside a transform are read only
 * for its alpha.
 */
function tagsReadOf(
  fields: ReadonlyMap<string, string>,
  durationSeconds: number,
):
  | "leftOut"
  | {
      readonly place: { readonly x: number; readonly y: number } | undefined;
      readonly alignment: number;
      readonly seen: ShownWindow;
    } {
  const text = fields.get("text") ?? "";
  let place: { x: number; y: number } | undefined;
  let alignment = 2;
  let halfways: ShownWindow | undefined;
  let isTransparent = false;
  for (const tag of tagsOf(text.replace(transformTag, ""))) {
    if (leftOutTag.test(tag)) {
      return "leftOut";
    }
    place ??= placeOf(tag);
    alignment = Number(alignmentTag.exec(tag)?.[1] ?? alignment);
    halfways ??= fadeHalfwaysOf(tag, durationSeconds);
    isTransparent = isTransparentBy(tag) ?? isTransparent;
  }
  const seen = bothOf(
    halfways ?? { from: 0, until: durationSeconds },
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
 * each placed by `\pos`, or moved by `\move`, at its (first) place, as a share of the picture; each
 * that fades, or is revealed or hidden by a transform of its alpha, shown only between the blinks
 * at their halfway points (D653); and each that is a drawing left out. Every other line is
 * drawn as the page's caption draws a plain track's, as is a line this cannot read.
 */
export function simpleLinesOf(assText: string): SimpleLines {
  const frame = frameOf(assText);
  const lines = new Map<string, SimpleLine>();
  let format: string[] | undefined;
  for (const line of eventLines(assText)) {
    const kind = kindOf(line);
    if (kind === "format") {
      format = formatOf(line);
    }
    const fields = kind === "dialogue" && format !== undefined ? fieldsOf(line, format) : undefined;
    const keyed = fields === undefined ? undefined : keyedSimpleLineOf(fields, frame);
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
  frame: Frame,
): { readonly key: string; readonly drawn: SimpleLine } | undefined {
  const duration =
    centisecondsOf(fields.get("end") ?? "") - centisecondsOf(fields.get("start") ?? "");
  if (!Number.isFinite(duration)) {
    return undefined;
  }
  const drawn = simpleLineOf(fields, frame, duration / 100);
  if (drawn === undefined) {
    return undefined;
  }
  return { key: simpleLineKey(duration, dialogueWords(fields.get("text") ?? "")), drawn };
}
