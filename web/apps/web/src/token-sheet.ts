// SPDX-License-Identifier: MPL-2.0

/**
 * The shape of tokens.ts's sheet: the design tokens as data, and the comments tokens.css carries
 * beside them, which tokens-css.ts writes out.
 */

/**
 * A comment as tokens.css writes it: boxed, its lines between a lone opener and closer, each behind
 * an asterisk (an empty line a bare one); or run on, opening on its first line and closing on its
 * last.
 */
export interface Note {
  readonly form: "boxed" | "run-on";
  readonly lines: readonly string[];
}

/** A declaration: a custom property (`--…`) or a plain one, its value as CSS, the notes above it. */
export interface Declaration {
  readonly notes?: readonly Note[];
  readonly name: string;
  readonly value: string;
}

/** Declarations written together, a blank line before the next run; group names what they are. */
export interface Run {
  readonly group: string;
  readonly declarations: readonly Declaration[];
}

/** A rule: its selectors, one a line, and its runs. */
export interface Rule {
  readonly selectors: readonly string[];
  readonly runs: readonly Run[];
}

/** A part of the sheet: the notes above it, the media query its rules stand in if any, and its rules. */
export interface Block {
  readonly notes?: readonly Note[];
  readonly media?: string;
  readonly rules: readonly Rule[];
}

/** The whole sheet: the note at its head, and its blocks, a blank line apart. */
export interface Sheet {
  readonly notes: readonly Note[];
  readonly blocks: readonly Block[];
}

export function boxed(...lines: readonly string[]): Note {
  return { form: "boxed", lines };
}

export function runOn(...lines: readonly string[]): Note {
  return { form: "run-on", lines };
}
