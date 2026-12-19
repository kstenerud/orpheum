// SPDX-License-Identifier: MPL-2.0

/**
 * The trees a test drew (test-dom.tsx's mount, test-walk.tsx's) that are still up, each by what
 * takes it down. A test takes its own down at its end; one that fails first never reaches that
 * line, and its tree, effects and timers running on, failed the tests after it in the same file
 * (one guest test's failure read as eight; app.test.tsx's tests timing out together,
 * check-pr-time-2026-12-18.md §3 item 4). test-mounts.setup.ts takes down whatever is left after
 * each test. Not imported by the app: this module exists for its tests' helpers.
 */
const leftUp = new Set<() => void>();

/**
 * Keeps takeDown, a drawn tree's, until it runs: returns what a test calls to take the tree down,
 * which runs takeDown as it did before and forgets it.
 */
export function heldUntilTakenDown(takeDown: () => void): () => void {
  leftUp.add(takeDown);
  return () => {
    leftUp.delete(takeDown);
    takeDown();
  };
}

/**
 * Takes down every tree a test left up, each even when one before it threw, then throws the first
 * thing one threw: a tree left up with a request no stand-in server answered fails its test, as
 * taking it down at its end would have.
 */
export function takeDownLeftMounts(): void {
  const left = [...leftUp];
  leftUp.clear();
  const thrown: unknown[] = [];
  for (const takeDown of left) {
    try {
      takeDown();
    } catch (error) {
      thrown.push(error);
    }
  }
  if (thrown.length > 0) {
    throw thrown[0];
  }
}
