// SPDX-License-Identifier: MPL-2.0

/**
 * How an ASS track's text is read, for `subtitle-styling.ts` and `subtitle-colours.ts`: its sections,
 * the fields of a line by its section's Format, and a Dialogue's override blocks and transforms.
 */

/** An override block of a Dialogue's text: the tags inside its braces. */
export const overrideBlock: RegExp = /\{([^}]*)\}/g;

/**
 * `\t(…)`, a transform, its body in the group: its times and acceleration, then its tags, whose own
 * parentheses (a `\clip`) it may hold.
 */
export const transformTag: RegExp = /\\t\s*\(((?:[^()]|\([^()]*\))*)\)/g;

/** The override blocks of a Dialogue's text before its first words, as they are written. */
export function blocksBeforeWordsOf(text: string): string {
  return /^(?:\{[^}]*\})*/.exec(text)?.[0] ?? "";
}

/** The lines of a track's section named, such as "[events]" (in lower case), trimmed. */
export function sectionLines(assText: string, section: string): string[] {
  const lines: string[] = [];
  let isInSection = false;
  for (const rawLine of assText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[")) {
      isInSection = line.toLowerCase() === section;
    } else if (isInSection) {
      lines.push(line);
    }
  }
  return lines;
}

/** What a line of a section is, its name before the colon in lower case: "dialogue", "format", "style". */
export function kindOf(line: string): string {
  const colon = line.indexOf(":");
  return colon < 0 ? "" : line.slice(0, colon).trim().toLowerCase();
}

/** The names a Format line gives a section's fields, in lower case. */
export function formatNamesOf(line: string): string[] {
  return line
    .slice(line.indexOf(":") + 1)
    .split(",")
    .map((name) => name.trim().toLowerCase());
}

/** The fields of one line by its section's Format names, or undefined when too few. */
export function fieldsOf(line: string, format: readonly string[]): Map<string, string> | undefined {
  const values: string[] = [];
  let rest = line.slice(line.indexOf(":") + 1).trimStart();
  // The last field, a Dialogue's text, keeps its commas.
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
