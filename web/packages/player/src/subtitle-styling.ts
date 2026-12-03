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
