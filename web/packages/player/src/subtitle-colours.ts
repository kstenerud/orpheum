// SPDX-License-Identifier: MPL-2.0

import { fieldsOf, formatNamesOf, kindOf, sectionLines, transformTag } from "./ass-text.ts";

/** A colour as an ASS track gives one: red, green and blue, 0 to 255, and alpha, 0 opaque to 255 unseen. */
interface AssColour {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
}

/**
 * The colours of a style, or of a line as its tags change them, that Simple draws (D656): its text's
 * (primary), its karaoke's before a syllable lights (secondary), and its outline's.
 */
interface StyleColours {
  readonly primary: AssColour;
  readonly secondary: AssColour;
  readonly outline: AssColour;
}

/** A line's margins in its track's frame, from each edge: left, right, and top or bottom. */
interface Margins {
  readonly left: number;
  readonly right: number;
  readonly vertical: number;
}

/**
 * What Simple draws a style's lines by: its colours (D656), undefined where they cannot be read; its
 * alignment, by `\an`'s numbering, a numeric keypad's, and its margins (D659); and its Angle, the
 * degrees its lines turn about the screen's axis, counter-clockwise, 0 where it names none.
 */
export interface TrackStyle {
  readonly colours: StyleColours | undefined;
  readonly alignment: number;
  readonly margins: Margins;
  readonly angle: number;
}

/** A track's styles, by each style's name. */
export type Styles = ReadonlyMap<string, TrackStyle>;

/** The colours a line is drawn in (D656 §1), each a CSS colour. */
interface LineColours {
  readonly text: string;
  readonly outline: string;
}

/**
 * One syllable of a karaoke line (D656 §2): where it starts in the line's words, as a count of the
 * words' characters with their breaks and runs of spaces as one space (`normalisedIndexes`), and when
 * it lights, in seconds from the line's start.
 */
interface KaraokeSyllable {
  readonly start: number;
  readonly at: number;
}

/**
 * How a karaoke line lights (D656 §2): each syllable drawn unlit (its style's secondary colour) until
 * its time, then lit (its primary) to the line's end, whole and at once. length is the count of its
 * words' characters, as `normalisedIndexes` counts them, by which its cue's words are matched to its
 * syllables (D656 §3).
 */
export interface Karaoke {
  readonly lit: string;
  readonly unlit: string;
  readonly syllables: readonly KaraokeSyllable[];
  readonly length: number;
}

/** How a line looks in Simple (D656): its colours as it starts, and, for a karaoke line, its syllables. */
export interface LineLook {
  readonly colours: LineColours;
  readonly karaoke: Karaoke | undefined;
}

/** An ASS colour, `&HAABBGGRR` (alpha optional) or, as some old scripts write it, a decimal number. */
function assColourOf(value: string | undefined): AssColour | undefined {
  const written = (value ?? "").trim();
  const hex = /^&h([0-9a-f]{1,8})&?$/i.exec(written);
  const isDecimal = hex === null && /^-?\d+$/.test(written);
  const number = isDecimal ? Number(written) : Number.parseInt(hex?.[1] ?? "", 16);
  if (!Number.isFinite(number)) {
    return undefined;
  }
  const bits = number >>> 0;
  return {
    red: bits & 0xff,
    green: (bits >>> 8) & 0xff,
    blue: (bits >>> 16) & 0xff,
    alpha: (bits >>> 24) & 0xff,
  };
}

/** A style's colours from its fields, or undefined when one is missing or unreadable. */
function styleColoursOf(fields: ReadonlyMap<string, string>): StyleColours | undefined {
  const primary = assColourOf(fields.get("primarycolour"));
  const secondary = assColourOf(fields.get("secondarycolour"));
  // An SSA (v4) script names its outline's colour TertiaryColour.
  const outline = assColourOf(fields.get("outlinecolour") ?? fields.get("tertiarycolour"));
  if (primary === undefined || secondary === undefined || outline === undefined) {
    return undefined;
  }
  return { primary, secondary, outline };
}

/** A margin as a style or a Dialogue gives one, in the track's frame; 0 where it gives none. */
export function marginOf(value: string | undefined): number {
  const margin = Number((value ?? "").trim());
  return Number.isFinite(margin) && margin > 0 ? margin : 0;
}

/** SSA's alignments ([V4 Styles]), 1 to 3 the bottom, 5 to 7 the top, 9 to 11 the middle, as `\an`'s. */
const ssaAlignments: Readonly<Record<number, number>> = {
  1: 1,
  2: 2,
  3: 3,
  5: 7,
  6: 8,
  7: 9,
  9: 4,
  10: 5,
  11: 6,
};

/**
 * An alignment in SSA's numbering (a [V4 Styles] Alignment, a legacy `\a` tag) by `\an`'s (D659);
 * undefined for a number SSA's does not name.
 */
export function ssaAlignmentOf(named: number): number | undefined {
  return ssaAlignments[named];
}

/**
 * A style's alignment by `\an`'s numbering (D659), from its Alignment field as its section numbers
 * it: [V4+ Styles] already a numeric keypad's, [V4 Styles] SSA's (`ssaAlignmentOf`). 2, the bottom's
 * middle, where it names none or one that is not.
 */
function alignmentOf(value: string | undefined, isSsa: boolean): number {
  const named = Number((value ?? "").trim());
  if (isSsa) {
    return ssaAlignmentOf(named) ?? 2;
  }
  return Number.isInteger(named) && named >= 1 && named <= 9 ? named : 2;
}

/** A style's Angle, in degrees counter-clockwise; 0 where it names none or one that is not. */
function angleOf(value: string | undefined): number {
  const angle = Number((value ?? "").trim());
  return Number.isFinite(angle) ? angle : 0;
}

/**
 * A track's styles (D656 §1, D659), read from its [V4+ Styles] section (or an SSA script's
 * [V4 Styles]) by its Format line, as the Events are read: each one's colours, undefined where they
 * cannot be read, its alignment, its margins and its angle; of two of one name the later stands, as libass
 * takes it.
 */
export function stylesOf(assText: string): Styles {
  const styles = new Map<string, TrackStyle>();
  for (const section of ["[v4+ styles]", "[v4 styles]"]) {
    let format: string[] | undefined;
    for (const line of sectionLines(assText, section)) {
      const kind = kindOf(line);
      if (kind === "format") {
        format = formatNamesOf(line);
      }
      const fields = kind === "style" && format !== undefined ? fieldsOf(line, format) : undefined;
      if (fields !== undefined) {
        styles.set((fields.get("name") ?? "").replace(/^\*/, ""), {
          colours: styleColoursOf(fields),
          alignment: alignmentOf(fields.get("alignment"), section === "[v4 styles]"),
          margins: {
            left: marginOf(fields.get("marginl")),
            right: marginOf(fields.get("marginr")),
            vertical: marginOf(fields.get("marginv")),
          },
          angle: angleOf(fields.get("angle")),
        });
      }
    }
  }
  return styles;
}

/** `\c`, `\1c`, `\2c` or `\3c`: a colour, `&HBBGGRR&`, or, with none, the style's own. */
const colourTag = /^([123]?)c(?:\s*&?[hH]?([0-9a-fA-F]+)&?)?$/;

/** `\alpha` (every colour's), `\1a`, `\2a` or `\3a`: how transparent, `&HAA&`, 00 opaque. */
const alphaTag = /^(alpha|[123]a)\s*&?[hH]?([0-9a-fA-F]+)&?$/;

/** Which of a line's colours a tag's number names: none or 1 its text's, 2 its secondary, 3 its outline's. */
function slotOf(number: string): keyof StyleColours {
  const slots: Readonly<Record<string, keyof StyleColours>> = { 2: "secondary", 3: "outline" };
  return slots[number] ?? "primary";
}

/**
 * The colours after a colour tag, from those before it, the line's style style; undefined for a tag
 * that is none. A colour tag changes a colour's red, green and blue, never its alpha; with no colour
 * it takes the style's.
 */
function colouredBy(
  colours: StyleColours,
  tag: string,
  style: StyleColours,
): StyleColours | undefined {
  const colour = colourTag.exec(tag);
  if (colour === null) {
    return undefined;
  }
  const slot = slotOf(colour[1] ?? "");
  const value = colour[2];
  const rgb = value === undefined ? style[slot] : assColourOf(`&H${value}`);
  return rgb === undefined
    ? colours
    : { ...colours, [slot]: { ...rgb, alpha: colours[slot].alpha } };
}

/**
 * The colours after an alpha tag, from those before it; undefined for a tag that is none. `\alpha`
 * sets every colour's alpha, `\1a`, `\2a` and `\3a` the one each names.
 */
function alphaedBy(colours: StyleColours, tag: string): StyleColours | undefined {
  const alpha = alphaTag.exec(tag);
  if (alpha === null) {
    return undefined;
  }
  const value = Number.parseInt(alpha[2] ?? "", 16) & 0xff;
  const named = alpha[1] === "alpha" ? undefined : slotOf((alpha[1] ?? "").charAt(0));
  const alphaOf = (slot: keyof StyleColours): AssColour =>
    named === undefined || named === slot ? { ...colours[slot], alpha: value } : colours[slot];
  return {
    primary: alphaOf("primary"),
    secondary: alphaOf("secondary"),
    outline: alphaOf("outline"),
  };
}

/**
 * `\k`, `\K`, `\kf` or `\ko`, a karaoke syllable's length in centiseconds, timing the words after it;
 * or `\kt`, the time the next syllable starts, in centiseconds from the line's start.
 */
const karaokeTag = /^(K|k[fot]?)\s*(\d+(?:\.\d+)?)$/;

/** A line's text as it is read, piece by piece: its colours, and its karaoke's runs of words. */
interface LineReading {
  colours: StyleColours;
  /** Whether no words have come yet: only the tags before the first set the line's colours. */
  isAtStart: boolean;
  hasKaraoke: boolean;
  /** Each run of words and when it lights, in centiseconds from the line's start. */
  readonly runs: { words: string; readonly at: number }[];
  /** When the next karaoke syllable starts, in centiseconds from the line's start. */
  clock: number;
}

/** reading with one more tag of its line read, the line's style style; a syllable's run added to its runs. */
function readTag(reading: LineReading, tag: string, style: StyleColours): LineReading {
  const colours = reading.isAtStart
    ? (colouredBy(reading.colours, tag, style) ??
      alphaedBy(reading.colours, tag) ??
      reading.colours)
    : reading.colours;
  const karaoke = karaokeTag.exec(tag);
  if (karaoke === null) {
    return { ...reading, colours };
  }
  const centiseconds = Number(karaoke[2]);
  if (karaoke[1] === "kt") {
    return { ...reading, colours, hasKaraoke: true, clock: centiseconds };
  }
  reading.runs.push({ words: "", at: reading.clock });
  return { ...reading, colours, hasKaraoke: true, clock: reading.clock + centiseconds };
}

/**
 * Where each character of text stands in its words with their breaks and runs of spaces as one
 * space and none at either end (as `simpleLineKey` takes words), and how many characters those are.
 * A space dropped or joined stands where the one kept stands, or, with none kept, where the next
 * character does. The one count by which a karaoke line's syllables and its cue's words are matched
 * (D656 §3).
 */
export function normalisedIndexes(text: string): {
  readonly indexes: readonly number[];
  readonly length: number;
} {
  const indexes: number[] = [];
  let length = 0;
  let isSpacePending = false;
  for (let index = 0; index < text.length; index++) {
    if (/\s/.test(text.charAt(index))) {
      isSpacePending = length > 0;
      indexes.push(length);
      continue;
    }
    if (isSpacePending) {
      length += 1;
      isSpacePending = false;
    }
    indexes.push(length);
    length += 1;
  }
  return { indexes, length };
}

/** A karaoke line's syllables from its runs, lit and unlit their colours. */
function karaokeOf(
  runs: readonly { readonly words: string; readonly at: number }[],
  colours: { readonly lit: string; readonly unlit: string },
): Karaoke {
  const { indexes, length } = normalisedIndexes(runs.map((run) => run.words).join(""));
  let offset = 0;
  const syllables = runs.map((run) => {
    const start = indexes[offset] ?? length;
    offset += run.words.length;
    return { start, at: run.at / 100 };
  });
  return { ...colours, syllables, length };
}

/**
 * How a Dialogue of text looks in Simple (D656), its style style: its colours as it starts, the
 * style's overridden by the colour and alpha tags before its first words, tags inside a transform
 * not read (D653 §8) but for the alpha a line that starts unseen is revealed to (`revealedColoursOf`); and, when it has karaoke tags, its syllables, lit in its text's colour and unlit
 * in its secondary one. Words before the first karaoke tag are lit from the line's start.
 */
export function lineLookOf(text: string, style: StyleColours): LineLook {
  let reading: LineReading = {
    colours: style,
    isAtStart: true,
    hasKaraoke: false,
    runs: [{ words: "", at: 0 }],
    clock: 0,
  };
  // Odd pieces are override blocks, even ones words.
  text
    .replace(transformTag, "")
    .split(/(\{[^}]*\})/)
    .forEach((piece, index) => {
      if (index % 2 === 1) {
        for (const tag of piece.slice(1, -1).split("\\").slice(1)) {
          reading = readTag(reading, tag.trim(), style);
        }
        return;
      }
      const words = piece.replace(/\\[Nnh]/g, " ");
      const run = reading.runs.at(-1);
      if (run !== undefined) {
        run.words += words;
      }
      reading.isAtStart &&= words === "";
    });
  const colours = revealedColoursOf(reading.colours, text);
  const textColour = cssOf(colours.primary);
  return {
    colours: { text: textColour, outline: cssOf(colours.outline) },
    karaoke: reading.hasKaraoke
      ? karaokeOf(reading.runs, { lit: textColour, unlit: cssOf(colours.secondary) })
      : undefined,
  };
}

/**
 * The colours a line of text is seen in, colours those it starts in: its own, unless its words start
 * unseen, their alpha FF, and a transform reveals them, when they are the alphas of the first
 * transform that does. Simple shows such a line only from its reveal (D653), so the alpha it starts
 * with is never the one it is drawn in.
 */
function revealedColoursOf(colours: StyleColours, text: string): StyleColours {
  if (colours.primary.alpha !== 0xff) {
    return colours;
  }
  for (const transform of text.matchAll(transformTag)) {
    const revealed = (transform[1] ?? "")
      .split("\\")
      .slice(1)
      .reduce((so, tag) => alphaedBy(so, tag.trim()) ?? so, colours);
    if (revealed.primary.alpha !== 0xff) {
      return revealed;
    }
  }
  return colours;
}

/** An ASS colour as CSS's. */
function cssOf(colour: AssColour): string {
  const rgb = `${String(colour.red)} ${String(colour.green)} ${String(colour.blue)}`;
  if (colour.alpha === 0) {
    return `rgb(${rgb})`;
  }
  const opacity = Math.round(((255 - colour.alpha) / 255) * 1000) / 1000;
  return `rgb(${rgb} / ${String(opacity)})`;
}
