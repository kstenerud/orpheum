// SPDX-License-Identifier: MPL-2.0

/** A point of a run: where its line stands from seconds after the run's start, in the picture's shares. */
export interface RunPoint {
  readonly seconds: number;
  readonly x: number;
  readonly y: number;
}

/**
 * A line's place in a run (D704): lines of the same words and look that follow each other with no
 * gap, each at its own point, as a sign set one frame of the film at a time is. The lines of one run
 * share points, the same array, which tells a run from another.
 */
export interface LineInRun {
  /** The point of each of the run's lines, in their order. */
  readonly points: readonly RunPoint[];
  /** When this line starts, in seconds after the run's start. */
  readonly startsAt: number;
}

/** Where a run stands seconds after its start: at the last of its points due by then, its first before. */
export function ranAt<Place extends { readonly x: number; readonly y: number }>(
  place: Place,
  points: readonly RunPoint[],
  seconds: number,
): Place {
  const due = points.findLast((point) => point.seconds <= seconds) ?? points[0];
  return due === undefined ? place : { ...place, x: due.x, y: due.y };
}

/** What a run reads of a line Simple draws: its point, and whether anything of it changes over its time. */
interface ReadLine {
  readonly kind: string;
  readonly at?:
    | {
        readonly x: number;
        readonly y: number;
        readonly alignment: number;
        readonly move?: unknown;
        readonly isByAlignment?: boolean;
      }
    | undefined;
  readonly shown?: unknown;
  readonly look?: { readonly karaoke?: unknown } | undefined;
  readonly shape?: unknown;
  readonly turn?: unknown;
  readonly fade?: unknown;
  readonly grow?: unknown;
  readonly recolour?: unknown;
}

/** A line Simple read, and its time in the file, in centiseconds. */
interface TimedLine<Drawn extends ReadLine> {
  readonly words: string;
  readonly start: number;
  readonly end: number;
  readonly drawn: Drawn | undefined;
}

/**
 * What a line shares with the others of its run: its words and everything of how it is drawn but
 * its point. Undefined for a line no run takes: one not drawn at a point its file gives, or one that
 * moves, turns, fades, shows in a part of its time or is sung, whose changes go by its own start.
 */
function sharedOf(line: TimedLine<ReadLine>): string | undefined {
  const { drawn } = line;
  const at = drawn?.kind === "drawn" ? drawn.at : undefined;
  if (drawn === undefined || at === undefined || at.isByAlignment === true) {
    return undefined;
  }
  const changing = [
    at.move,
    drawn.turn,
    drawn.fade,
    drawn.shown,
    drawn.look?.karaoke,
    drawn.grow,
    drawn.recolour,
  ];
  return changing.every((one) => one === undefined)
    ? JSON.stringify([line.words, at.alignment, drawn.look, drawn.shape])
    : undefined;
}

/** A run being gathered: its lines' places among all, and the end of its last. */
interface OpenRun {
  readonly members: number[];
  end: number;
}

/** The line at each of members in its run: its place in the run beside its own point. */
function inRun<Drawn extends ReadLine>(
  lines: readonly TimedLine<Drawn>[],
  members: readonly number[],
): Map<number, Drawn> {
  const start = lines[members[0] ?? 0]?.start ?? 0;
  const joined = new Map<number, Drawn>();
  const points: RunPoint[] = [];
  for (const member of members) {
    const line = lines[member];
    const drawn = line?.drawn;
    if (line === undefined || drawn?.kind !== "drawn" || drawn.at === undefined) {
      continue;
    }
    const startsAt = (line.start - start) / 100;
    points.push({ seconds: startsAt, x: drawn.at.x, y: drawn.at.y });
    joined.set(member, { ...drawn, at: { ...drawn.at, run: { points, startsAt } } });
  }
  return joined;
}

/**
 * lines, in the order of their starts, those of a run marked with their place in it (D704 §1): a
 * line belongs with the one before it of the same words and look that ends as it starts. A line
 * with none before or after it stays as it is.
 */
export function joinedRuns<Drawn extends ReadLine, Line extends TimedLine<Drawn>>(
  lines: readonly Line[],
): Line[] {
  const open = new Map<string, OpenRun>();
  const runs: OpenRun[] = [];
  lines.forEach((line, index) => {
    const shared = sharedOf(line);
    if (shared === undefined) {
      return;
    }
    const before = open.get(shared);
    if (before?.end === line.start) {
      before.members.push(index);
      before.end = line.end;
      return;
    }
    const run = { members: [index], end: line.end };
    open.set(shared, run);
    runs.push(run);
  });
  const joined = new Map<number, Drawn>();
  for (const run of runs.filter((one) => one.members.length > 1)) {
    for (const [member, drawn] of inRun(lines, run.members)) {
      joined.set(member, drawn);
    }
  }
  return lines.map((line, index) => {
    const drawn = joined.get(index);
    return drawn === undefined ? line : { ...line, drawn };
  });
}
