// SPDX-License-Identifier: MPL-2.0

/** A choice's or a roster's ms, the server omitting a zero. */
export function msIn(value: unknown): number {
  return typeof value === "number" ? value : 0;
}
