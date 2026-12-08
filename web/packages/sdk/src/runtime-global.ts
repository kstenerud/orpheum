// SPDX-License-Identifier: MPL-2.0

/**
 * A global of the runtime the SDK runs in, by its name, or undefined where it has none. It is how
 * the SDK reads a browser's optional feature that a client without it does without (a tab's
 * session storage, a page's MediaSource): typed unknown, so each reader checks what it found, and
 * the SDK compiles with no DOM library (README.md). A feature the SDK cannot do without reaches it
 * as a port instead.
 */
export type GlobalOf = (name: string) => unknown;

/** This runtime's globals. */
export const runtimeGlobal: GlobalOf = (name) => Reflect.get(globalThis, name);

/** A property of the runtime's global globalName, or undefined where the runtime has no such global. */
export function runtimeProperty(globalName: string, property: string): unknown {
  const found = runtimeGlobal(globalName);
  return typeof found === "object" && found !== null ? Reflect.get(found, property) : undefined;
}

/** The runtime's user agent, as a browser's navigator tells it; empty where nothing tells one. */
export function runtimeUserAgent(): string {
  const userAgent = runtimeProperty("navigator", "userAgent");
  return typeof userAgent === "string" ? userAgent : "";
}

/** The origin of the page the SDK runs in, as a browser's location tells it; empty outside a page. */
export function runtimeOrigin(): string {
  const origin = runtimeProperty("location", "origin");
  return typeof origin === "string" ? origin : "";
}
