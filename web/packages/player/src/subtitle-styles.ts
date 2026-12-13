// SPDX-License-Identifier: MPL-2.0

import { fieldsOf, formatNamesOf, kindOf, sectionLines } from "./ass-text.ts";

/** A colour as an ASS track gives one: red, green and blue, 0 to 255, and alpha, 0 opaque to 255 unseen. */
export interface AssColour {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
}

/**
 * The colours of a style, or of a line as its tags change them, that Simple draws (D656): its text's
 * (primary), its karaoke's before a syllable lights (secondary), its outline's, and its shadow's
 * (back, D705), black where its style names none.
 */
export interface StyleColours {
  readonly primary: AssColour;
  readonly secondary: AssColour;
  readonly outline: AssColour;
  readonly back: AssColour;
}

/** A line's margins in its track's frame, from each edge: left, right, and top or bottom. */
interface Margins {
  readonly left: number;
  readonly right: number;
  readonly vertical: number;
}

/**
 * What Simple draws a style's lines by: its colours (D656), undefined where they cannot be read; its
 * Fontsize, in the script's points, undefined where it names none, by which a size set inside a line
 * is scaled (D702); its Outline, the width of the edge round its letters in the script's points,
 * undefined where it names none (D703); its Shadow, how far its shadow falls, in the same points, and
 * whether it draws a box behind its lines in place of the edge (BorderStyle 3, D705); its alignment, by `\an`'s numbering, a numeric keypad's, and its margins (D659);
 * and its Angle, the degrees its lines turn about the screen's axis, counter-clockwise, 0 where it
 * names none; and whether its lines are struck through (StrikeOut, D709).
 */
export interface TrackStyle {
  readonly colours: StyleColours | undefined;
  readonly fontSize: number | undefined;
  readonly outlineWidth: number | undefined;
  readonly shadowDepth: number | undefined;
  readonly isBoxed: boolean;
  readonly isStruck: boolean;
  readonly alignment: number;
  readonly margins: Margins;
  readonly angle: number;
}

/** A track's styles, by each style's name. */
export type Styles = ReadonlyMap<string, TrackStyle>;

/** An ASS colour, `&HAABBGGRR` (alpha optional) or, as some old scripts write it, a decimal number. */
export function assColourOf(value: string | undefined): AssColour | undefined {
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
  const back = assColourOf(fields.get("backcolour")) ?? { red: 0, green: 0, blue: 0, alpha: 0 };
  return { primary, secondary, outline, back };
}

/** A style's Fontsize, in the script's points; undefined where it names none or one that is not. */
function fontSizeOf(value: string | undefined): number | undefined {
  const size = Number((value ?? "").trim());
  return Number.isFinite(size) && size > 0 ? size : undefined;
}

/**
 * A width a style names (its Outline, D703, or its Shadow, D705), in the script's points, nothing for
 * one under nothing; undefined where it names none or one that is not.
 */
function widthOf(value: string | undefined): number | undefined {
  const written = (value ?? "").trim();
  const width = written === "" ? Number.NaN : Number(written);
  return Number.isFinite(width) ? Math.max(width, 0) : undefined;
}

/** Whether a style turns on what value names (its StrikeOut, D709): -1 as written, or any other number but 0. */
function isOn(value: string | undefined): boolean {
  const number = Number((value ?? "").trim());
  return Number.isFinite(number) && number !== 0;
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
          fontSize: fontSizeOf(fields.get("fontsize")),
          outlineWidth: widthOf(fields.get("outline")),
          shadowDepth: widthOf(fields.get("shadow")),
          isBoxed: (fields.get("borderstyle") ?? "").trim() === "3",
          isStruck: isOn(fields.get("strikeout")),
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

/** An ASS colour as CSS's. */
export function cssOf(colour: AssColour): string {
  const rgb = `${String(colour.red)} ${String(colour.green)} ${String(colour.blue)}`;
  if (colour.alpha === 0) {
    return `rgb(${rgb})`;
  }
  const opacity = Math.round(((255 - colour.alpha) / 255) * 1000) / 1000;
  return `rgb(${rgb} / ${String(opacity)})`;
}
