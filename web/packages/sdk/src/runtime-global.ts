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
