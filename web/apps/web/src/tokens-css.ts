// SPDX-License-Identifier: MPL-2.0

/**
 * tokens.css, written from tokens.ts (`tokenSheet`), the tokens' one source: the stylesheet as
 * Prettier lays it out, so the file written is the file committed (`tokens-css.test.ts`).
 * `write-tokens-css.ts` writes it.
 */

import type { Block, Declaration, Note, Rule } from "./token-sheet.ts";
import { tokenSheet } from "./tokens.ts";

/** The line the sheet is formatted to: Prettier's `printWidth` (web/.prettierrc.json). */
const lineWidth = 100;

/** One step of indentation. */
const step = "  ";

/** The line under the licence that says where the sheet comes from. */
export const generatedLine = "/* Generated from tokens.ts by write-tokens-css.ts; do not edit. */";

/** tokens.css's text, from tokens.ts's sheet. */
export function tokensCss(): string {
  const head = ["/* SPDX-License-Identifier: MPL-2.0 */", generatedLine, ""];
  const note = tokenSheet.notes.flatMap((each) => noteLines(each, ""));
  const blocks = joinedByBlank(tokenSheet.blocks.map((block) => blockLines(block)));
  return [...head, ...note, "", ...blocks].join("\n") + "\n";
}

/** Each part's lines, a blank line between parts. */
function joinedByBlank(parts: readonly (readonly string[])[]): string[] {
  return parts.flatMap((part, index) => (index === 0 ? part : ["", ...part]));
}

function blockLines(block: Block): string[] {
  const notes = (block.notes ?? []).flatMap((each) => noteLines(each, ""));
  if (block.media === undefined) {
    return [...notes, ...joinedByBlank(block.rules.map((rule) => ruleLines(rule, "")))];
  }
  return [
    ...notes,
    `@media ${block.media} {`,
    ...joinedByBlank(block.rules.map((rule) => ruleLines(rule, step))),
    "}",
  ];
}

function ruleLines(rule: Rule, indent: string): string[] {
  const last = rule.selectors.length - 1;
  const selectors = rule.selectors.map(
    (selector, index) => `${indent}${selector}${index === last ? " {" : ","}`,
  );
  const runs = rule.runs.map((run) =>
    run.declarations.flatMap((declaration) => declarationLines(declaration, indent + step)),
  );
  return [...selectors, ...joinedByBlank(runs), `${indent}}`];
}

function declarationLines(declaration: Declaration, indent: string): string[] {
  const notes = (declaration.notes ?? []).flatMap((each) => noteLines(each, indent));
  const around = { indent, head: `${declaration.name}: `, tail: ";" };
  return [...notes, ...valueLines(declaration.value, around)];
}

/** A comment's lines at indent: boxed, or run on from its opener to its closer. */
function noteLines(note: Note, indent: string): string[] {
  if (note.form === "boxed") {
    return [
      `${indent}/*`,
      ...note.lines.map((line) => (line === "" ? `${indent} *` : `${indent} * ${line}`)),
      `${indent} */`,
    ];
  }
  const last = note.lines.length - 1;
  return note.lines.map(
    (line, index) => `${indent}${index === 0 ? "/* " : "   "}${line}${index === last ? " */" : ""}`,
  );
}

/** What a value's line holds around it: its indent, what comes before it and what after. */
interface Around {
  readonly indent: string;
  readonly head: string;
  readonly tail: string;
}

/**
 * A value on one line, after head and before tail, where it fits in the line's width; where it does
 * not and is a call, as Prettier breaks one: its arguments a line each, one step in, each broken
 * the same way where it does not fit.
 */
export function valueLines(value: string, { indent, head, tail }: Around): string[] {
  const line = `${indent}${head}${value}${tail}`;
  const call = line.length > lineWidth ? callOf(value) : undefined;
  if (call === undefined) {
    return [line];
  }
  const last = call.arguments.length - 1;
  return [
    `${indent}${head}${call.name}(`,
    ...call.arguments.flatMap((argument, index) =>
      valueLines(argument, { indent: indent + step, head: "", tail: index === last ? "" : "," }),
    ),
    `${indent})${tail}`,
  ];
}

/** A value that is one call, `name(a, b, …)`, as its name and its arguments; else undefined. */
function callOf(value: string): { name: string; arguments: string[] } | undefined {
  const opened = /^([\w-]+)\(/u.exec(value);
  if (opened === null || !value.endsWith(")")) {
    return undefined;
  }
  const inner = value.slice(opened[0].length, -1);
  const found: string[] = [];
  let depth = 0;
  let start = 0;
  for (const { 0: mark, index } of inner.matchAll(/[(),]/gu)) {
    if (mark === "(") {
      depth += 1;
    } else if (mark === ")") {
      depth -= 1;
      if (depth < 0) {
        return undefined;
      }
    } else if (depth === 0) {
      found.push(inner.slice(start, index).trim());
      start = index + 1;
    }
  }
  found.push(inner.slice(start).trim());
  return { name: opened[1] ?? "", arguments: found };
}
