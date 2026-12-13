// SPDX-License-Identifier: MPL-2.0

import { transformTag } from "./ass-text.ts";
import { transformsBeforeWordsOf, type TransformTiming } from "./line-turn.ts";
import {
  assColourOf,
  cssOf,
  type AssColour,
  type StyleColours,
  type Styles,
} from "./subtitle-styles.ts";

/**
 * The edge of a line or of a part of one as its file gives it (D703, D705): its colour, a CSS colour;
 * its width and how far its shadow falls, down and to the right, each a share of the letters' size
 * (em); its shadow's colour; and whether it is a box behind the words, the width its padding, in
 * place of an edge round the letters.
 */
export interface LineEdge {
  readonly colour: string;
  readonly width: number;
  readonly shadow: number;
  readonly shadowColour: string;
  readonly isBox: boolean;
}

/** The colours a line is drawn in (D656 §1), each a CSS colour. */
interface LineColours {
  readonly text: string;
  readonly outline: string;
}

/**
 * One syllable of a karaoke line (D656 §2): where it starts in the line's words, as a count of the
 * words' characters with their breaks and runs of spaces as one space (`normalisedIndexes`), and when
 * it lights, in seconds from the line's start; and, for a syllable of `\kf` or `\K`, how many seconds
 * its lit colour takes to sweep across it from the left (D707 §3), undefined for one lit whole at once.
 */
interface KaraokeSyllable {
  readonly start: number;
  readonly at: number;
  readonly sweepSeconds?: number;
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

/**
 * A part of a line's words drawn in a colour, a size or an edge of its own (D702, D705): where it
 * starts in the line's words, counted as `normalisedIndexes` counts them; its text's colour, a CSS
 * colour, undefined for the line's; its size as a share of the line's, undefined for the line's; and
 * its edge, in shares of its own size, undefined for the line's.
 */
interface LinePart {
  readonly start: number;
  readonly colour: string | undefined;
  readonly size: number | undefined;
  readonly edge?: LineEdge | undefined;
  /** Whether a line is drawn through its words (`\s1`, or its style's StrikeOut, D709). */
  readonly isStruck?: true | undefined;
}

/**
 * A line's parts in colours and sizes of their own (D702), and the count of its words' characters, as
 * `normalisedIndexes` counts them, by which its cue's words are matched to its parts, as a karaoke
 * line's are to its syllables (D656 §3).
 */
export interface LineParts {
  readonly parts: readonly LinePart[];
  readonly length: number;
}

/**
 * How a line's colours change over its time (D707 §2): its text's, and its edge's where the transform
 * sets one, each from the colour it starts in to the one the transform names, over its timing.
 */
export interface LineRecolour extends TransformTiming {
  readonly text: { readonly from: AssColour; readonly to: AssColour };
  readonly edge?: { readonly from: AssColour; readonly to: AssColour };
}

/**
 * How a line looks in Simple (D656): its colours as it starts; its edge as its file gives it (D703,
 * D705), undefined where the file's width or size cannot be read; for a karaoke line, its syllables; and for a line whose tags change its colour or size
 * inside it, its parts (D702), undefined for none.
 */
export interface LineLook {
  readonly colours: LineColours;
  readonly edge?: LineEdge | undefined;
  readonly karaoke: Karaoke | undefined;
  readonly parts?: LineParts | undefined;
}

/** `\c`, `\1c`, `\2c`, `\3c` or `\4c`: a colour, `&HBBGGRR&`, or, with none, the style's own. */
const colourTag = /^([1234]?)c(?:\s*&?[hH]?([0-9a-fA-F]+)&?)?$/;

/** `\alpha` (every colour's), `\1a`, `\2a`, `\3a` or `\4a`: how transparent, `&HAA&`, 00 opaque. */
const alphaTag = /^(alpha|[1234]a)\s*&?[hH]?([0-9a-fA-F]+)&?$/;

/** Which of a line's colours a tag's number names: none or 1 its text's, 2 its secondary, 3 its outline's, 4 its shadow's. */
function slotOf(number: string): keyof StyleColours {
  const slots: Readonly<Record<string, keyof StyleColours>> = {
    2: "secondary",
    3: "outline",
    4: "back",
  };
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
    back: alphaOf("back"),
  };
}

/**
 * `\k`, `\K`, `\kf` or `\ko`, a karaoke syllable's length in centiseconds, timing the words after it;
 * or `\kt`, the time the next syllable starts, in centiseconds from the line's start.
 */
const karaokeTag = /^(K|k[fot]?)\s*(\d+(?:\.\d+)?)$/;

/**
 * `\fs`, the size of the words after it, in the script's points; with none, the style's. One signed,
 * `\fs+2` or `\fs-3`, is relative: that many tenths of the size so far more or less.
 */
const sizeTag = /^fs\s*([+-])?(\d+(?:\.\d+)?)?$/;

/**
 * The size after tag, from sizes.soFar, sizes.own the style's (`sizeBy`); undefined for a tag that is
 * not `\fs`.
 */
export function sizeAfter(
  tag: string,
  sizes: { readonly soFar: number | undefined; readonly own: number | undefined },
): { readonly size: number | undefined } | undefined {
  const size = sizeTag.exec(tag);
  return size === null ? undefined : { size: sizeBy({ sign: size[1], amount: size[2] }, sizes) };
}

/**
 * The size after a `\fs` tag, as the full renderer reads it (libass, ass_parse.c, D702): its number,
 * or, signed, the size so far grown or shrunk by that many tenths of itself; the style's for a bare
 * tag and for a size that would be nothing or less.
 */
function sizeBy(
  tag: { readonly sign: string | undefined; readonly amount: string | undefined },
  sizes: { readonly soFar: number | undefined; readonly own: number | undefined },
): number | undefined {
  if (tag.amount === undefined) {
    return sizes.own;
  }
  const amount = Number(tag.amount);
  if (tag.sign === undefined) {
    return amount > 0 ? amount : sizes.own;
  }
  if (sizes.soFar === undefined) {
    return undefined;
  }
  const size = sizes.soFar * (1 + (tag.sign === "-" ? -amount : amount) / 10);
  return size > 0 ? size : sizes.own;
}

/** `\r`, back to the line's own style, or to the style it names. */
const resetTag = /^r(.*)$/;

/**
 * `\bord`, the width of the edge round the letters, or `\shad`, how far their shadow falls, in the
 * script's points, or, with none, the style's.
 */
const widthTag = /^(bord|shad)\s*(-?\d*\.?\d+)?$/;

/**
 * A width after `\bord` or `\shad` (D703, D705), by the full renderer's rule (libass,
 * `ass_parse.c`): the width it names, nothing for one under nothing, the style's own for none
 * named, which is none (undefined) where the style's Format has no column for it.
 */
function widthBy(named: string | undefined, own: number | undefined): number | undefined {
  return named === undefined ? own : Math.max(Number(named), 0);
}

/**
 * A line's own style, as Simple draws its words by it: its colours, its Fontsize, its Outline, its
 * Shadow, whether it draws a box and whether it strikes its words through.
 */
interface OwnStyle {
  readonly colours: StyleColours;
  readonly fontSize: number | undefined;
  readonly outlineWidth: number | undefined;
  readonly shadowDepth: number | undefined;
  readonly isBoxed: boolean;
  readonly isStruck: boolean;
}

/**
 * How the words after a line's tags so far are drawn: their colours, their size, their edge's width
 * and their shadow's depth in points, and whether they are struck through.
 */
interface PartLook {
  readonly colours: StyleColours;
  readonly size: number | undefined;
  readonly outlineWidth: number | undefined;
  readonly shadowDepth: number | undefined;
  readonly isStruck: boolean;
}

/** `\s1`, struck through, `\s0`, not, or, with neither, as the style has it (D709). */
const strikeTag = /^s\s*([01])?$/;

/** How words are drawn by style alone, no tag read. */
function lookOfStyle(style: OwnStyle): PartLook {
  return {
    colours: style.colours,
    size: style.fontSize,
    outlineWidth: style.outlineWidth,
    shadowDepth: style.shadowDepth,
    isStruck: style.isStruck,
  };
}

/** The look `\\r` in tag returns words to: own's, or that of the style it names; undefined for another tag. */
function resetLookOf(
  tag: string,
  of: { readonly own: OwnStyle; readonly styles: Styles },
): PartLook | undefined {
  const reset = resetTag.exec(tag);
  if (reset === null) {
    return undefined;
  }
  const named = of.styles.get((reset[1] ?? "").trim().replace(/^\*/, ""));
  return lookOfStyle(named?.colours === undefined ? of.own : { ...named, colours: named.colours });
}

/** look struck through or not as `\\s` in tag says (D709); undefined for another tag. */
function struckBy(look: PartLook, tag: string, own: OwnStyle): PartLook | undefined {
  const strike = strikeTag.exec(tag);
  if (strike === null) {
    return undefined;
  }
  return { ...look, isStruck: strike[1] === undefined ? own.isStruck : strike[1] === "1" };
}

/**
 * look after one more tag, own the line's style, styles the track's (D702): `\r` returns it to own,
 * or to the style it names where the track has that one's colours; `\fs` sets its size (sizeBy);
 * `\bord` its edge's width and `\shad` its shadow's depth (widthBy); `\s` whether it is struck
 * through (D709); a colour or alpha tag its colours.
 */
function partLookBy(
  look: PartLook,
  tag: string,
  of: { readonly own: OwnStyle; readonly styles: Styles },
): PartLook {
  const other = resetLookOf(tag, of) ?? struckBy(look, tag, of.own);
  if (other !== undefined) {
    return other;
  }
  const width = widthTag.exec(tag);
  if (width !== null) {
    return width[1] === "bord"
      ? { ...look, outlineWidth: widthBy(width[2], of.own.outlineWidth) }
      : { ...look, shadowDepth: widthBy(width[2], of.own.shadowDepth) };
  }
  const size = sizeAfter(tag, { soFar: look.size, own: of.own.fontSize });
  if (size !== undefined) {
    return { ...look, size: size.size };
  }
  const { colours } = look;
  return {
    ...look,
    colours: colouredBy(colours, tag, of.own.colours) ?? alphaedBy(colours, tag) ?? colours,
  };
}

/** A line's text as it is read, piece by piece: how its words are drawn, and its karaoke's runs. */
interface LineReading {
  /** How the words after the tags read so far are drawn. */
  part: PartLook;
  /** How its first words are drawn: the line's colours and edge; undefined until they come. */
  first: PartLook | undefined;
  /** Each run of words and how it is drawn (D702). */
  readonly parts: { words: string; readonly look: PartLook }[];
  hasKaraoke: boolean;
  /** Each run of words, when it lights, in centiseconds from the line's start, and its sweep's length. */
  readonly runs: { words: string; readonly at: number; readonly sweep?: number }[];
  /** When the next karaoke syllable starts, in centiseconds from the line's start. */
  clock: number;
}

/** reading with one more tag of its line read; a syllable's run added to its runs. */
function readTag(
  reading: LineReading,
  tag: string,
  of: { readonly own: OwnStyle; readonly styles: Styles },
): LineReading {
  const part = partLookBy(reading.part, tag, of);
  const karaoke = karaokeTag.exec(tag);
  if (karaoke === null) {
    return { ...reading, part };
  }
  const centiseconds = Number(karaoke[2]);
  if (karaoke[1] === "kt") {
    return { ...reading, part, hasKaraoke: true, clock: centiseconds };
  }
  // `\kf` and `\K` sweep their syllable's lit colour across it (D707 §3); `\k` and `\ko` light it whole.
  const isSweep = (karaoke[1] === "kf" || karaoke[1] === "K") && centiseconds > 0;
  reading.runs.push({ words: "", at: reading.clock, ...(isSweep ? { sweep: centiseconds } : {}) });
  return { ...reading, part, hasKaraoke: true, clock: reading.clock + centiseconds };
}

/** reading with words, a piece of a line's words, added to its runs and parts. */
function readWords(reading: LineReading, words: string): LineReading {
  const run = reading.runs.at(-1);
  if (run !== undefined) {
    run.words += words;
  }
  if (words === "") {
    return reading;
  }
  const part = reading.parts.at(-1);
  if (part?.look === reading.part) {
    part.words += words;
  } else {
    reading.parts.push({ words, look: reading.part });
  }
  return { ...reading, first: reading.first ?? reading.part };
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

/**
 * Where each of runs, a line's words in pieces, starts in them, counted as `normalisedIndexes` counts,
 * and how many characters they are so counted.
 */
function startsOf(runs: readonly { readonly words: string }[]): {
  readonly starts: readonly number[];
  readonly length: number;
} {
  const { indexes, length } = normalisedIndexes(runs.map((run) => run.words).join(""));
  let offset = 0;
  const starts = runs.map((run) => {
    const start = indexes[offset] ?? length;
    offset += run.words.length;
    return start;
  });
  return { starts, length };
}

/** A karaoke line's syllables from its runs, lit and unlit their colours. */
function karaokeOf(
  runs: readonly { readonly words: string; readonly at: number; readonly sweep?: number }[],
  colours: { readonly lit: string; readonly unlit: string },
): Karaoke {
  const { starts, length } = startsOf(runs);
  const syllables = runs.map((run, index) => ({
    start: starts[index] ?? length,
    at: run.at / 100,
    ...(run.sweep === undefined ? {} : { sweepSeconds: run.sweep / 100 }),
  }));
  return { ...colours, syllables, length };
}

/** Whether two colours are one, their alphas aside. */
function isSameRgb(one: AssColour, other: AssColour): boolean {
  return one.red === other.red && one.green === other.green && one.blue === other.blue;
}

/**
 * The edge of words drawn as look says, in shares of size, their size in points (D703, D705);
 * undefined where the file names no width or no size.
 */
function edgeOf(look: PartLook, size: number | undefined, isBox: boolean): LineEdge | undefined {
  if (look.outlineWidth === undefined || size === undefined) {
    return undefined;
  }
  return {
    colour: cssOf(look.colours.outline),
    width: look.outlineWidth / size,
    shadow: (look.shadowDepth ?? 0) / size,
    shadowColour: cssOf(look.colours.back),
    isBox,
  };
}

/** Whether two looks give their words one edge: its width, its shadow's depth and both colours. */
function isSameEdge(one: PartLook, other: PartLook): boolean {
  const written = (look: PartLook): string =>
    [
      String(look.outlineWidth),
      String(look.shadowDepth),
      cssOf(look.colours.outline),
      cssOf(look.colours.back),
    ].join(" ");
  return written(one) === written(other);
}

/**
 * A line's parts (D702, D705) from its runs of words, each drawn as its look says, line the line's
 * colours and its style, first how its first words are drawn: a part's colour where it is not the
 * line's, in the line's alpha; its size as a share of the style's; and its edge where it is not the
 * first words'; undefined where every part is drawn as the line is.
 */
function partsOf(
  runs: readonly { readonly words: string; readonly look: PartLook }[],
  line: OwnStyle,
  first: PartLook,
): LineParts | undefined {
  const { fontSize } = line;
  const text = line.colours.primary;
  const drawn = runs.map(({ look }) => ({
    colour: isSameRgb(look.colours.primary, text)
      ? undefined
      : cssOf({ ...look.colours.primary, alpha: text.alpha }),
    size:
      look.size === undefined || fontSize === undefined || look.size === fontSize
        ? undefined
        : look.size / fontSize,
    edge: isSameEdge(look, first) ? undefined : edgeOf(look, look.size ?? fontSize, line.isBoxed),
    ...(look.isStruck ? { isStruck: true as const } : {}),
  }));
  if (drawn.every((part) => Object.values(part).every((value) => value === undefined))) {
    return undefined;
  }
  const { starts, length } = startsOf(runs);
  return {
    parts: drawn.map((part, index) => ({ ...part, start: starts[index] ?? length })),
    length,
  };
}

/**
 * How a Dialogue of text looks in Simple (D656), own its style, styles the track's: its colours as it
 * starts, the style's overridden by the colour and alpha tags before its first words, tags inside a
 * transform not read (D653 §8) but for the alpha a line that starts unseen is revealed to
 * (`revealedColoursOf`); when it has karaoke tags, its syllables, lit in its text's colour and unlit
 * in its secondary one, words before the first karaoke tag lit from the line's start; and its parts
 * whose colour (`\c`, `\1c`) or size (`\fs`) its tags change from there on, `\r` returning them to
 * the style's (D702), read once: no colour or size over time; and its edge, its style's Outline and
 * Shadow or the `\bord` and `\shad` before its first words, as shares of its style's Fontsize
 * (D703), a part's own where tags after them change it (D705).
 */
export function lineLookOf(text: string, own: OwnStyle, styles: Styles): LineLook {
  const reading = readingOf(text, own, styles);
  const first = reading.first ?? reading.part;
  const colours = revealedColoursOf(first.colours, text);
  const textColour = cssOf(colours.primary);
  return {
    colours: { text: textColour, outline: cssOf(colours.outline) },
    edge: edgeOf({ ...first, colours }, own.fontSize, own.isBoxed),
    karaoke: reading.hasKaraoke
      ? karaokeOf(reading.runs, { lit: textColour, unlit: cssOf(colours.secondary) })
      : undefined,
    parts: partsOf(reading.parts, { ...own, colours }, first),
  };
}

/** A Dialogue of text read piece by piece, own its style, styles the track's, its transforms taken out. */
function readingOf(text: string, own: OwnStyle, styles: Styles): LineReading {
  let reading: LineReading = {
    part: lookOfStyle(own),
    first: undefined,
    parts: [],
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
          reading = readTag(reading, tag.trim(), { own, styles });
        }
        return;
      }
      reading = readWords(reading, piece.replace(/\\[Nnh]/g, " "));
    });
  return reading;
}

/**
 * How a Dialogue of text durationSeconds long changes its colours over its time (D707 §2), own its
 * style, styles the track's: by the one transform before its first words that colours its text
 * (`\c`, `\1c`) or its edge (`\3c`), from the colours its first words are drawn in (`lineLookOf`) to
 * those the transform names, their alphas kept, its edge's only where the transform sets it.
 * Undefined for a line with no such transform, or more than one, which is drawn in its first colours
 * throughout, as before.
 */
export function recolourOf(
  text: string,
  of: { readonly own: OwnStyle; readonly styles: Styles },
  durationSeconds: number,
): LineRecolour | undefined {
  const { own, styles } = of;
  const recolouring = transformsBeforeWordsOf(text, durationSeconds).filter(({ tags }) =>
    tags.some((tag) => /^[13]?c\b/.test(tag) && colourTag.test(tag)),
  );
  const [only] = recolouring;
  if (only === undefined || recolouring.length > 1) {
    return undefined;
  }
  const reading = readingOf(text, own, styles);
  const from = revealedColoursOf((reading.first ?? reading.part).colours, text);
  const to = only.tags.reduce((so, tag) => colouredBy(so, tag, own.colours) ?? so, from);
  const isEdgeSet = only.tags.some((tag) => tag.startsWith("3c"));
  return {
    ...only.timing,
    text: { from: from.primary, to: to.primary },
    ...(isEdgeSet ? { edge: { from: from.outline, to: to.outline } } : {}),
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
