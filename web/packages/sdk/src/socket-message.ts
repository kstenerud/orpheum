// SPDX-License-Identifier: MPL-2.0

/**
 * The reading of what arrives over a socket as JSON (audit-web-2026-12-08 F5): each kind of message,
 * by its type, has one Valibot schema, the contract with its Go sender, and a message that does not fit
 * its schema is refused whole, nothing in it guessed. A refusal says which kind of message and where in
 * it, as the schema's path and what it expected there; never the message's values, which can carry a
 * credential or a film's name (D194).
 */

import { safeParse, type BaseIssue, type GenericSchema } from "valibot";

import { reportFailure } from "./problem.ts";

/** The schemas of one socket's messages, by the type each names. */
export type MessageSchemas<M> = ReadonlyMap<string, GenericSchema<unknown, M>>;

/**
 * One message as a socket's reader reads it: read by its kind's schema; of a kind this client does not
 * know, which a newer or older server may send, with the type it named; or refused, with why.
 */
export type SocketRead<M> =
  | { readonly outcome: "read"; readonly message: M }
  | { readonly outcome: "unknown"; readonly type: string }
  | { readonly outcome: "refused"; readonly why: string };

/** The longest unknown type a read keeps, for the log. */
const unknownTypeMost = 40;

/** The type a message names, or undefined where it is no object or names no type as a string. */
function typeOf(parsed: unknown): string | undefined {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const type: unknown = Reflect.get(parsed, "type");
  return typeof type === "string" ? type : undefined;
}

/**
 * Where in a message an issue is, by the schema's keys, every array's index as "[]", so one fault
 * in any item is one kind of failure; "the message" for the message itself.
 */
function pathOf(issue: BaseIssue<unknown>): string {
  const path = (issue.path ?? []).map((item) => (item.type === "array" ? "[]" : String(item.key)));
  return path.length === 0 ? "the message" : path.join(".");
}

/** One message text as schemas read it (SocketRead). */
export function readSocketMessage<M>(schemas: MessageSchemas<M>, text: string): SocketRead<M> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { outcome: "refused", why: "not JSON" };
  }
  const type = typeOf(parsed);
  if (type === undefined) {
    return { outcome: "refused", why: "no type" };
  }
  const schema = schemas.get(type);
  if (schema === undefined) {
    return { outcome: "unknown", type: type.slice(0, unknownTypeMost) };
  }
  const result = safeParse(schema, parsed);
  if (result.success) {
    return { outcome: "read", message: result.output };
  }
  const [issue] = result.issues;
  return { outcome: "refused", why: `type ${JSON.stringify(type)} at ${faultOf(issue)}` };
}

/** What an issue faults, by where it is and what was wanted there, naming no value of the message. */
export function faultOf(issue: BaseIssue<unknown>): string {
  const wanted = issue.input === undefined ? "missing" : `expected ${issue.expected ?? issue.type}`;
  return `${pathOf(issue)}: ${wanted}`;
}

/**
 * A reporter of a socket's refused messages: each kind of failure (its why) reported once, as a
 * failure, to the console and the core's log (reportFailure), so a server that sends one malformed
 * message a second does not spend the page's bound of failures.
 */
export function refusalReporter(socket: string): (why: string) => void {
  const reported = new Set<string>();
  return (why) => {
    if (reported.has(why)) {
      return;
    }
    reported.add(why);
    reportFailure(
      new Error(`the ${socket} refused a message: ${why}`),
      "Orpheum: a socket message was refused",
    );
  };
}
