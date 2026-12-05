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
 * How Simple draws a line (D616 §3): at its place, or left out. A line with neither is drawn as the
 * page's caption draws every line, at the foot of the picture.
 */
export type SimpleLine =
  { readonly kind: "placed"; readonly at: PlacedLine } | { readonly kind: "leftOut" };

/**
 * The lines of a track Simple draws otherwise than at the foot (D616 §3), by `simpleLineKey`: those
 * placed by `\pos`, drawn at their place, and those that move, or are drawings, left out.
 */
export type SimpleLines = ReadonlyMap<string, SimpleLine>;

/**
 * The override tags by which Simple leaves a line out (D616 §3): `\move`, which slides it, and a
 * drawing, `\p` above 0, which is shapes, not words. A line that only fades (`\fad`, `\fade`),
 * changes as it shows (`\t`) or is coloured syllable by syllable (the karaoke tags) is drawn still,
 * its words being what a person reads (the owner, 2026-12-05).
 */
const leftOutTag = /^(?:move\s*\(|p\s*[1-9])/;

/** `\pos(x,y)`, a line's place in the track's frame. */
const posTag = /^pos\s*\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/;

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
 * How Simple draws one Dialogue (D616 §3), or undefined for at the foot: left out when it moves or is
 * a drawing (`leftOutTag`, or an effect of its own, a banner or a scroll); at its place when placed by
 * `\pos`, its first, as libass takes it; otherwise at the foot, an alignment tag such as `\an8` on a
 * line not placed changing nothing.
 */
function simpleLineOf(fields: ReadonlyMap<string, string>, frame: Frame): SimpleLine | undefined {
  if ((fields.get("effect") ?? "") !== "") {
    return { kind: "leftOut" };
  }
  let place: { x: number; y: number } | undefined;
  let alignment = 2;
  for (const tag of tagsOf(fields.get("text") ?? "")) {
    if (leftOutTag.test(tag)) {
      return { kind: "leftOut" };
    }
    const pos = posTag.exec(tag);
    if (pos !== null && place === undefined) {
      place = { x: Number(pos[1]), y: Number(pos[2]) };
    }
    const an = alignmentTag.exec(tag);
    if (an !== null) {
      alignment = Number(an[1]);
    }
  }
  if (place === undefined) {
    return undefined;
  }
  return { kind: "placed", at: { x: place.x / frame.width, y: place.y / frame.height, alignment } };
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
 * The lines of an ASS track Simple draws otherwise than at the foot (D616 §3): each placed by `\pos`
 * at its place, as a share of the picture, and each that moves or is a drawing left out. Every other line
 * is drawn as the page's caption draws a plain track's, as is a line this cannot read.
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
  const drawn = simpleLineOf(fields, frame);
  const duration =
    centisecondsOf(fields.get("end") ?? "") - centisecondsOf(fields.get("start") ?? "");
  if (drawn === undefined || !Number.isFinite(duration)) {
    return undefined;
  }
  return { key: simpleLineKey(duration, dialogueWords(fields.get("text") ?? "")), drawn };
}
