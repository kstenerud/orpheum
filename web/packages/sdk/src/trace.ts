// SPDX-License-Identifier: MPL-2.0

import type { components } from "./gen/api.ts";

/** One entry of a failure's stack trace, as the core takes it (D590 §3). */
export type TraceEntry = components["schemas"]["TraceEntryBody"];

/** The most entries a trace keeps, the innermost: a stranger's report takes ten, a signed-in one 20. */
export const traceEntriesMost = 20;

/** The longest function's name an entry keeps, the core's bound. */
const functionMost = 100;

/** The client's own built script files, by their paths: what a trace keeps the entries of. */
const ownScript = /^\/assets\/[\w-]+\.js$/u;

/** A function's name as a stack names it: an identifier or a dotted path of them. */
const functionName = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/u;

/** A stack's line in Chrome's form: "at name (url:line:column)" or "at url:line:column". */
const chromeLine = /^\s*at (?:(.+?) \()?(\S+?):(\d+):(\d+)\)?$/u;

/** A stack's line in Firefox's and Safari's form: "name@url:line:column". */
const atLine = /^(.*?)@(\S+?):(\d+):(\d+)$/u;

/**
 * The trace of cause's stack, its entries in the client's own scripts at origin alone (D590 §3): a
 * script of another origin, an extension's or an inline one says nothing of the client's code, and
 * its address is not the client's to send. An entry's function is its name where the stack gives
 * one, <anonymous> otherwise. Nothing for a cause that is no Error or whose stack is no browser's.
 */
export function traceOf(cause: unknown, origin: string): TraceEntry[] {
  if (!(cause instanceof Error) || typeof cause.stack !== "string") {
    return [];
  }
  const entries: TraceEntry[] = [];
  for (const line of cause.stack.split("\n")) {
    const entry = entryOf(line, origin);
    if (entry !== undefined) {
      entries.push(entry);
      if (entries.length === traceEntriesMost) {
        break;
      }
    }
  }
  return entries;
}

/** The entry of one line of a stack, or undefined for one of no script of the client's own. */
function entryOf(line: string, origin: string): TraceEntry | undefined {
  const parts = chromeLine.exec(line) ?? atLine.exec(line.trim());
  if (parts === null) {
    return undefined;
  }
  const [, name = "", address = "", lineText = "", columnText = ""] = parts;
  const file = ownScriptAt(address, origin);
  if (file === undefined) {
    return undefined;
  }
  return { function: functionOf(name), file, line: Number(lineText), column: Number(columnText) };
}

/** The path of the client's own script at address, or undefined for any other address. */
function ownScriptAt(address: string, origin: string): string | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  return url.origin === origin && ownScript.test(url.pathname) ? url.pathname : undefined;
}

/** A stack's name of a function as the core takes it: its name's dotted path, or <anonymous>. */
function functionOf(name: string): string {
  const bare = name.replace(/^(?:async |new )/u, "");
  const text = functionName.exec(bare)?.[0].slice(0, functionMost) ?? "";
  return text === "" ? "<anonymous>" : text;
}
