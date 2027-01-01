// SPDX-License-Identifier: MPL-2.0

/**
 * How starved of CPU the machine was over a browser test's measured window, read from the kernel's
 * pressure stall information: whether a missed timing bound was the machine's or the code's (F16).
 */

import { readFileSync } from "node:fs";

/** A reading taken as a window starts: when, and the CPU's stalled time so far. */
export interface LoadMark {
  readonly atMs: number;
  readonly stalledUs: number | undefined;
}

/** The machine's load over a window. */
export interface MachineLoad {
  /** The share of the window some task waited for a CPU; undefined where the kernel keeps none. */
  readonly cpuStalledShare: number | undefined;
  /** The load average over the last minute, as the window ended. */
  readonly loadAverage: number | undefined;
}

/** The microseconds some task has waited for a CPU since boot (/proc/pressure/cpu's "some" total). */
function cpuStalledUs(): number | undefined {
  try {
    const some = readFileSync("/proc/pressure/cpu", "utf8")
      .split("\n")
      .find((line) => line.startsWith("some "));
    const total = /total=(\d+)/u.exec(some ?? "")?.[1];
    return total === undefined ? undefined : Number(total);
  } catch {
    return undefined;
  }
}

/** The last minute's load average (/proc/loadavg's first field). */
function loadAverage(): number | undefined {
  try {
    const first = Number(readFileSync("/proc/loadavg", "utf8").split(" ")[0]);
    return Number.isFinite(first) ? first : undefined;
  } catch {
    return undefined;
  }
}

/** Marks a window's start. */
export function markLoad(): LoadMark {
  return { atMs: Date.now(), stalledUs: cpuStalledUs() };
}

/** The machine's load from mark until now. */
export function loadSince(mark: LoadMark): MachineLoad {
  const stalledUs = cpuStalledUs();
  const windowUs = (Date.now() - mark.atMs) * 1000;
  const cpuStalledShare =
    stalledUs === undefined || mark.stalledUs === undefined || windowUs <= 0
      ? undefined
      : (stalledUs - mark.stalledUs) / windowUs;
  return { cpuStalledShare, loadAverage: loadAverage() };
}
