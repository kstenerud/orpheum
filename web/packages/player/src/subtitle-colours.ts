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

/** A track's styles' colours, by each style's name. */
export type Styles = ReadonlyMap<string, StyleColours>;

/** The colours a line is drawn in (D656 §1), each a CSS colour. */
interface LineColours {
  readonly text: string;
  readonly outline: string;
}

/** How a line looks in Simple (D656): its colours as it starts. */
export interface LineLook {
  readonly colours: LineColours;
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

/**
 * A track's styles' colours (D656 §1), read from its [V4+ Styles] section (or an SSA script's
 * [V4 Styles]) by its Format line, as the Events are read; a style whose colours cannot be read is
 * not listed, and of two of one name the later stands, as libass takes it.
 */
export function stylesOf(assText: string): Styles {
  const styles = new Map<string, StyleColours>();
  for (const section of ["[v4+ styles]", "[v4 styles]"]) {
    let format: string[] | undefined;
    for (const line of sectionLines(assText, section)) {
      const kind = kindOf(line);
      if (kind === "format") {
        format = formatNamesOf(line);
      }
      const fields = kind === "style" && format !== undefined ? fieldsOf(line, format) : undefined;
      const colours = fields === undefined ? undefined : styleColoursOf(fields);
      if (fields !== undefined && colours !== undefined) {
        styles.set((fields.get("name") ?? "").replace(/^\*/, ""), colours);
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
 * How a Dialogue of text looks in Simple (D656 §1), its style style: its colours as it starts, the
 * style's overridden by the colour and alpha tags before its first words, tags inside a transform
 * not read (D653 §8).
 */
export function lineLookOf(text: string, style: StyleColours): LineLook {
  let colours = style;
  const pieces = text.replace(transformTag, "").split(/(\{[^}]*\})/);
  // Even pieces are words, odd ones override blocks.
  for (const [index, piece] of pieces.entries()) {
    if (index % 2 === 0) {
      if (piece.replace(/\\[Nnh]/g, " ") !== "") {
        break;
      }
      continue;
    }
    for (const tag of piece.slice(1, -1).split("\\").slice(1)) {
      colours = colouredBy(colours, tag.trim(), style) ?? alphaedBy(colours, tag.trim()) ?? colours;
    }
  }
  return { colours: { text: cssOf(colours.primary), outline: cssOf(colours.outline) } };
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
