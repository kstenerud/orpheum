// SPDX-License-Identifier: MPL-2.0

/**
 * Gives a browser test's frame a sessionStorage and a localStorage of its own. Every test file runs in
 * a frame of the one test page, and the frames share that tab's storage. A mark one file's page kept
 * in sessionStorage outlived the file: a cast received (D383 §2) held each later file's Play page in
 * doubt, drawing nothing, and the failure moved from file to file with the order they ran in
 * (2026-11-23). In localStorage, a controller's OK chosen as the right face button by one file's test
 * of This device reaches every other frame by the storage event the choice listens for
 * (controller-choice.ts), and there a controller's bottom button is Back: input-walk's controller
 * walks in Firefox under the gate's load failed at their OK presses alone, after that test, and each
 * passed alone (2026-12-20). A frame's own storage fires no storage event in any other.
 * Self-contained, like frame-focus.ts.
 */
export function giveTheFrameItsOwnStorage(view: Window): void {
  for (const name of ["sessionStorage", "localStorage"] as const) {
    const own = storageOfItsOwn();
    Object.defineProperty(view, name, { configurable: true, get: () => own });
  }
}

/** A Storage that keeps what it is given in memory, for this frame alone. */
function storageOfItsOwn(): Storage {
  const kept = new Map<string, string>();
  return {
    get length() {
      return kept.size;
    },
    clear: () => {
      kept.clear();
    },
    getItem: (key) => kept.get(key) ?? null,
    key: (index) => [...kept.keys()][index] ?? null,
    removeItem: (key) => {
      kept.delete(key);
    },
    setItem: (key, value) => {
      kept.set(key, value);
    },
  };
}
