// SPDX-License-Identifier: MPL-2.0

/**
 * The sources of this directory, web/apps/web/src/, for the tests that read them as text: every
 * stylesheet held to a rule, every component held to the widget set.
 */

import { readdirSync, readFileSync } from "node:fs";

/** This directory, whose sources are read. */
const here = new URL("./", import.meta.url);

/** Each source whose name ends in ending, tests left out, its name and its text. */
export function sourcesHere(ending: string): readonly (readonly [string, string])[] {
  return readdirSync(here)
    .filter((name) => name.endsWith(ending) && !name.includes(".test."))
    .map((name) => [name, readFileSync(new URL(name, here), "utf8")] as const);
}

/** The text of one source of this directory. */
export function sourceHere(name: string): string {
  return readFileSync(new URL(name, here), "utf8");
}

/** A declaration in a stylesheet: its rule's selector, and the at-rules it stands in, outermost first. */
export interface Declaration {
  readonly text: string;
  readonly selector: string;
  readonly within: readonly string[];
}

/** Every declaration of a stylesheet with the at-rules around it; its comments are let go. */
export function declarationsOf(sheet: string): Declaration[] {
  const text = sheet.replaceAll(/\/\*[\s\S]*?\*\//gu, "");
  const found: Declaration[] = [];
  const open: string[] = [];
  let pending = "";
  const declare = (): void => {
    if (pending.trim() !== "") {
      found.push({
        text: pending.trim(),
        selector: open.at(-1)?.replaceAll(/\s+/gu, " ") ?? "",
        within: open.filter((at) => at.startsWith("@")),
      });
    }
    pending = "";
  };
  for (const character of text) {
    if (character === "{") {
      open.push(pending.trim());
      pending = "";
    } else if (character === "}") {
      declare();
      open.pop();
    } else if (character === ";") {
      declare();
    } else {
      pending += character;
    }
  }
  return found;
}

/** How many times each source writes what asks for, as "file: count", those in allowed left out. */
export function writtenBeside(
  sources: readonly (readonly [string, string])[],
  asked: RegExp,
  allowed: Readonly<Record<string, number>>,
): string[] {
  return sources
    .map(([name, text]) => [name, text.match(asked)?.length ?? 0] as const)
    .filter(([name, count]) => count !== (allowed[name] ?? 0))
    .map(([name, count]) => `${name}: ${String(count)}`);
}

/** A rule of a stylesheet as these checks read it: its selector, and what it declares. */
export type Rules = ReadonlyMap<string, readonly string[]>;

/**
 * The rules of some stylesheets by selector, each with the at-rules around it, so a rule for a
 * narrow window is no second copy of the one it adjusts; a selector written twice is one rule.
 */
export function rulesOf(sheets: readonly (readonly [string, string])[]): Rules {
  const rules = new Map<string, string[]>();
  for (const [, sheet] of sheets) {
    for (const declaration of declarationsOf(sheet)) {
      const rule = [...declaration.within, declaration.selector].join(" / ");
      rules.set(rule, [...(rules.get(rule) ?? []), declaration.text.replaceAll(/\s+/gu, " ")]);
    }
  }
  return rules;
}

/** How many declarations two rules may both write before they are one rule written twice. */
const sharedAllowed = 3;

/** Each pair of rules that write more of the same declarations than is allowed, and how many. */
export function writtenTwice(rules: Rules): string[] {
  const all = [...rules];
  return all.flatMap(([selector, declared], at) =>
    all.slice(at + 1).flatMap(([other, declaredToo]) => {
      const shared = declared.filter((text) => declaredToo.includes(text)).length;
      return shared > sharedAllowed ? [`${selector} | ${other}: ${String(shared)}`] : [];
    }),
  );
}
