// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import type { HostFolders } from "./file-picker-path.ts";
import {
  canGoUp,
  pickerReducer,
  startPicker,
  stillWaitingMilliseconds,
  type PickerAction,
  type PickerListing,
  type PickerState,
} from "./file-picker-state.ts";
import { pickerChoice, pickerRows } from "./file-picker-rows.ts";

// file-picker.md §3, §3.2, §3.4 and §11's reducer tests: up and down with levels of one choice
// skipped, a folder gone, a machine that goes away and comes back, a late answer to an older move.

const nas: HostFolders = {
  name: "nas",
  isAnswering: true,
  roots: [{ path: "/tank/media" }, { path: "/tank/backups" }],
};
const nas2: HostFolders = { name: "nas2", isAnswering: true, roots: [{ path: "/srv/films" }] };
const attic: HostFolders = { name: "attic", isAnswering: false, roots: [{ path: "/attic" }] };

function listing(change: Partial<PickerListing> = {}): PickerListing {
  return {
    state: "readable",
    isStillWaiting: false,
    folders: [],
    files: [],
    hiddenCount: 0,
    linkCount: 0,
    unreadableNameCount: 0,
    isFilesCut: false,
    notAllowedFolders: [],
    notAllowedFiles: [],
    unlistedFileCount: 0,
    ...change,
  };
}

const missing = listing({ state: "missing" });

/** state after each of actions. */
function after(state: PickerState, ...actions: PickerAction[]): PickerState {
  return actions.reduce(pickerReducer, state);
}

/** The answer to what state is asking. */
function answer(state: PickerState, answered: PickerListing, at = 0): PickerState {
  return pickerReducer(state, {
    kind: "listed",
    seq: state.asking?.seq ?? -1,
    listing: answered,
    at,
  });
}

/** The path state asks for, if it asks. */
function askedPath(state: PickerState): string | undefined {
  return state.asking?.place.path;
}

/** A path typed. */
function typedTo(text: string, isToUse = false): PickerAction {
  return { kind: "typed", text, at: 0, isToUse };
}

const top = (hosts: readonly HostFolders[]): PickerState =>
  startPicker({ hosts, isFileWanted: false, at: 0 });

describe("a level of one choice skipped going down", () => {
  it("opens the one folder of the one machine", () => {
    const state = top([nas2]);
    expect(state.view).toEqual({ kind: "folder", place: { hostName: "nas2", path: "/srv/films" } });
    expect(askedPath(state)).toBe("/srv/films");
    expect(canGoUp(state)).toBe(false);
  });

  it("opens the one machine on its folders where it gives several", () => {
    const state = top([nas]);
    expect(state.view).toEqual({ kind: "roots", hostName: "nas" });
    expect(state.asking).toBeUndefined();
    expect(pickerRows(state, { isShownAtFirst: () => true }).rows.map((row) => row.key)).toEqual([
      "/tank/backups",
      "/tank/media",
    ]);
  });

  it("lists several machines, those answering first, and opens a machine's one folder", () => {
    const state = top([nas2, attic, nas]);
    expect(state.view).toEqual({ kind: "machines" });
    expect(pickerRows(state, { isShownAtFirst: () => true }).rows.map((row) => row.key)).toEqual([
      "nas",
      "nas2",
      "attic",
    ]);
    const opened = after(state, { kind: "openMachine", hostName: "nas2", at: 0 });
    expect(askedPath(opened)).toBe("/srv/films");
  });
});

describe("a level of one choice skipped going up", () => {
  it("goes from a folder to its parent, focus on the folder it came out of", () => {
    const start = startPicker({
      hosts: [nas2],
      startAt: { hostName: "nas2", path: "/srv/films/a/b" },
      isFileWanted: false,
      at: 0,
    });
    const upped = after(answer(start, listing()), { kind: "up", at: 0 });
    expect(askedPath(upped)).toBe("/srv/films/a");
    expect(upped.cameFrom).toBe("b");
  });

  it("goes from a machine's one folder to the machines, past the level of its folders", () => {
    const state = after(top([nas, nas2]), { kind: "openMachine", hostName: "nas2", at: 0 });
    const upped = after(state, { kind: "up", at: 0 });
    expect(upped.view).toEqual({ kind: "machines" });
    expect(upped.cameFrom).toBe("nas2");
  });

  it("goes from one of a machine's folders to its folders, then to the machines", () => {
    const state = after(
      top([nas, nas2]),
      { kind: "openMachine", hostName: "nas", at: 0 },
      { kind: "go", place: { hostName: "nas", path: "/tank/media" }, at: 0 },
    );
    const roots = after(state, { kind: "up", at: 0 });
    expect(roots.view).toEqual({ kind: "roots", hostName: "nas" });
    expect(roots.cameFrom).toBe("/tank/media");
    const machines = after(roots, { kind: "up", at: 0 });
    expect(machines.view).toEqual({ kind: "machines" });
    expect(canGoUp(machines)).toBe(false);
  });

  it("has nowhere to go above one machine's folders", () => {
    const state = after(top([nas]), {
      kind: "go",
      place: { hostName: "nas", path: "/tank/media" },
      at: 0,
    });
    expect(canGoUp(after(state, { kind: "up", at: 0 }))).toBe(false);
  });
});

describe("a folder gone", () => {
  const opened = after(top([nas2]), {
    kind: "go",
    place: { hostName: "nas2", path: "/srv/films/a" },
    at: 0,
  });

  it("says a folder opened from a row is gone, open at the folder above it (D884 §1–§2)", () => {
    const above = answer(opened, missing);
    expect(askedPath(above)).toBe("/srv/films");
    const arrived = answer(above, listing({ folders: ["b"] }));
    expect(arrived.view).toEqual({
      kind: "folder",
      place: { hostName: "nas2", path: "/srv/films" },
    });
    expect(arrived.shown).toEqual({ kind: "listed", listing: listing({ folders: ["b"] }) });
    expect(arrived.note).toEqual({
      kind: "missing",
      name: "a",
      in: { hostName: "nas2", path: "/srv/films" },
      similar: undefined,
    });
  });

  it("opens at the nearest folder above the start that is there", () => {
    const start = startPicker({
      hosts: [nas2],
      startAt: { hostName: "nas2", path: "/srv/films/a/b" },
      isFileWanted: false,
      at: 0,
    });
    const first = answer(start, missing);
    expect(askedPath(first)).toBe("/srv/films/a");
    const second = answer(first, missing);
    expect(askedPath(second)).toBe("/srv/films");
    const arrived = answer(second, listing({ folders: ["c"] }));
    expect(arrived.view).toEqual({
      kind: "folder",
      place: { hostName: "nas2", path: "/srv/films" },
    });
    expect(arrived.shown).toEqual({ kind: "listed", listing: listing({ folders: ["c"] }) });
    expect(arrived.note).toBeUndefined();
  });

  it("says what a typed path misses, where, and a name spelled alike", () => {
    const state = after(opened, { kind: "typed", text: "/srv/films/cafe/x", at: 0 });
    const arrived = answer(answer(answer(state, missing), missing), listing({ folders: ["Café"] }));
    expect(arrived.note).toEqual({
      kind: "missing",
      name: "cafe",
      in: { hostName: "nas2", path: "/srv/films" },
      similar: "Café",
    });
    expect(arrived.view).toEqual({
      kind: "folder",
      place: { hostName: "nas2", path: "/srv/films" },
    });
    expect(arrived.asking).toBeUndefined();
  });

  it("stays at the deepest folder of a missing path it can read, the note going alone (D884 §2)", () => {
    const listed = after(
      answer(startPicker({ hosts: [nas2], isFileWanted: true, at: 0 }), listing({ files: ["a"] })),
      { kind: "mark", name: "a" },
      { kind: "showAll" },
    );
    const typed = after(listed, { kind: "typed", text: "/srv/films/d/b/c", at: 0 });
    expect(typed.view).toEqual({
      kind: "folder",
      place: { hostName: "nas2", path: "/srv/films/d/b/c" },
    });
    const deepest = { kind: "folder", place: { hostName: "nas2", path: "/srv/films/d" } };
    const arrived = answer(answer(answer(typed, missing), missing), listing({ folders: ["B"] }));
    expect(arrived.view).toEqual(deepest);
    expect(arrived.shown).toEqual({ kind: "listed", listing: listing({ folders: ["B"] }) });
    expect(arrived.asking).toBeUndefined();
    expect(arrived.note).toEqual({
      kind: "missing",
      name: "b",
      in: { hostName: "nas2", path: "/srv/films/d" },
      similar: "B",
    });
    const dismissed = after(arrived, { kind: "dismissNote" });
    expect(dismissed.note).toBeUndefined();
    expect(dismissed.view).toEqual(deepest);
    expect(dismissed.shown).toEqual(arrived.shown);
  });

  it("goes back where it was where not even the path's machine folder can be read (D884 §2)", () => {
    const listed = after(
      answer(startPicker({ hosts: [nas], isFileWanted: true, at: 0 }), listing({ files: ["a"] })),
      { kind: "mark", name: "a" },
    );
    const typed = after(listed, { kind: "typed", text: "/tank/backups", at: 0 });
    const refused = answer(typed, listing({ state: "failed", failureKind: "notAllowed" }));
    expect(refused.view).toEqual(listed.view);
    expect(refused.marked).toBe("a");
    expect(refused.note).toEqual({
      kind: "unreadable",
      place: { hostName: "nas", path: "/tank/backups" },
      why: "notAllowed",
    });
  });

  it("uses a typed path once it opens where it was opened to be used (D884 §4)", () => {
    const listed = answer(top([nas2]), listing({ folders: ["a"] }));
    const typed = after(listed, typedTo("/srv/films/a", true));
    expect(typed.readyToUse).toBeUndefined();
    const arrived = answer(typed, listing());
    expect(arrived.readyToUse).toBe(arrived.seq);
    const missed = answer(after(listed, typedTo("/srv/films/b", true)), missing);
    expect(answer(missed, listing({ folders: ["a"] })).readyToUse).toBeUndefined();
    expect(answer(after(listed, typedTo("/srv/films/a")), listing()).readyToUse).toBeUndefined();
  });

  it("says a typed folder that is there but can't be read, open at the folder above it (D884 §1–§2)", () => {
    const listed = answer(top([nas2]), listing({ folders: ["a"] }));
    const typed = after(listed, typedTo("/srv/films/a/b"));
    const refused = answer(typed, listing({ state: "failed", failureKind: "notAllowed" }));
    expect(askedPath(refused)).toBe("/srv/films/a");
    const failed = answer(refused, listing({ state: "failed", failure: "broke" }));
    expect(askedPath(failed)).toBe("/srv/films");
    const arrived = answer(failed, listing({ folders: ["a"] }));
    expect(arrived.view).toEqual({
      kind: "folder",
      place: { hostName: "nas2", path: "/srv/films" },
    });
    expect(arrived.shown).toEqual({ kind: "listed", listing: listing({ folders: ["a"] }) });
    expect(arrived.note).toEqual({
      kind: "unreadable",
      place: { hostName: "nas2", path: "/srv/films/a" },
      why: "failed",
    });
  });

  it("is shown gone at the folder a machine gives", () => {
    expect(answer(top([nas2]), missing).shown).toEqual({ kind: "gone" });
  });
});

describe("a machine that goes away and comes back", () => {
  const away = { ...nas2, isAnswering: false, roots: [] };
  const inside = after(top([nas, nas2]), { kind: "openMachine", hostName: "nas2", at: 0 });
  const listedInside = answer(inside, listing({ folders: ["a"] }));

  it("shows the open folder not answering, keeps its folders, and drops the answer it waited for", () => {
    const gone = after(inside, { kind: "hostsChanged", hosts: [nas, away], at: 0 });
    expect(gone.shown).toEqual({ kind: "notAnswering" });
    expect(gone.hosts[1]?.roots).toEqual(nas2.roots);
    expect(
      pickerReducer(gone, {
        kind: "listed",
        seq: inside.asking?.seq ?? -1,
        listing: listing(),
        at: 0,
      }),
    ).toBe(gone);
  });

  it("heals by itself when the machine answers again", () => {
    const gone = after(listedInside, { kind: "hostsChanged", hosts: [nas, away], at: 0 });
    const back = after(gone, { kind: "hostsChanged", hosts: [nas, nas2], at: 5 });
    expect(askedPath(back)).toBe("/srv/films");
    expect(answer(back, listing({ folders: ["a"] })).shown?.kind).toBe("listed");
  });

  it("goes to the top when the open machine is gone, and into the one left", () => {
    const left = after(inside, { kind: "hostsChanged", hosts: [nas], at: 0 });
    expect(left.view).toEqual({ kind: "roots", hostName: "nas" });
  });

  it("opens a machine as not answering and heals it", () => {
    const state = after(top([nas, attic]), { kind: "openMachine", hostName: "attic", at: 0 });
    expect(state.shown).toEqual({ kind: "notAnswering" });
    const back = after(state, {
      kind: "hostsChanged",
      hosts: [nas, { ...attic, isAnswering: true }],
      at: 0,
    });
    expect(askedPath(back)).toBe("/attic");
  });
});

describe("a late answer to an older move", () => {
  it("draws only the latest listing asked for", () => {
    const first = after(top([nas2]), {
      kind: "go",
      place: { hostName: "nas2", path: "/srv/films/a" },
      at: 0,
    });
    const second = after(first, {
      kind: "go",
      place: { hostName: "nas2", path: "/srv/films/b" },
      at: 0,
    });
    const late = pickerReducer(second, {
      kind: "listed",
      seq: first.asking?.seq ?? -1,
      listing: listing({ folders: ["from a"] }),
      at: 0,
    });
    expect(late).toBe(second);
    expect(answer(late, listing({ folders: ["from b"] })).shown).toEqual({
      kind: "listed",
      listing: listing({ folders: ["from b"] }),
    });
  });

  it("drops a failed ask of an older move", () => {
    const first = after(top([nas2]), {
      kind: "go",
      place: { hostName: "nas2", path: "/srv/films/a" },
      at: 0,
    });
    const second = after(first, { kind: "up", at: 0 });
    const late = pickerReducer(second, {
      kind: "listFailed",
      seq: first.asking?.seq ?? -1,
      failure: "gone away",
      at: 0,
    });
    expect(late).toBe(second);
  });
});

describe("a disk waking", () => {
  it("asks again while the node goes on reading, up to its window, then says it isn't answering", () => {
    const start = top([nas2]);
    const waiting = answer(start, listing({ isStillWaiting: true }), 5_000);
    expect(waiting.asking?.seq).not.toBe(start.asking?.seq);
    expect(askedPath(waiting)).toBe("/srv/films");
    expect(waiting.shown).toEqual({ kind: "asking", since: 0 });
    const given = answer(waiting, listing({ isStillWaiting: true }), stillWaitingMilliseconds);
    expect(given.shown).toEqual({ kind: "notAnswering" });
    expect(given.asking).toBeUndefined();
  });
});

describe("a folder's states", () => {
  it("says a folder the node's user may not read", () => {
    const state = answer(
      top([nas2]),
      listing({ state: "failed", failureKind: "notAllowed", failure: "no" }),
    );
    expect(state.shown).toEqual({ kind: "notAllowed", failure: "no" });
  });

  it("asks nothing of a folder the machine could not open at its start", () => {
    const state = top([{ ...nas2, roots: [{ path: "/srv/films", problem: "notOpened" }] }]);
    expect(state.shown).toEqual({ kind: "notOpened" });
    expect(state.asking).toBeUndefined();
  });

  it("says a failed ask", () => {
    const state = top([nas2]);
    expect(
      pickerReducer(state, {
        kind: "listFailed",
        seq: state.asking?.seq ?? -1,
        failure: "broke",
        at: 0,
      }).shown,
    ).toEqual({ kind: "failed", failure: "broke" });
  });
});

describe("a typed path", () => {
  const wantingFiles = startPicker({ hosts: [nas2], isFileWanted: true, at: 0 });

  it("opens a file's folder and marks it where a file is wanted", () => {
    const state = after(wantingFiles, { kind: "typed", text: "/srv/films/a.bak", at: 0 });
    const arrived = answer(
      answer(state, listing({ state: "failed" })),
      listing({ files: ["a.bak"] }),
    );
    expect(arrived.marked).toBe("a.bak");
    expect(arrived.note).toBeUndefined();
    expect(pickerChoice(arrived, { isChoosable: () => true })).toEqual({
      hostName: "nas2",
      path: "/srv/films/a.bak",
    });
    expect(pickerChoice(arrived, { isChoosable: () => false })).toBeUndefined();
  });

  it("opens a file's folder without marking it where a folder is wanted", () => {
    const state = after(top([nas2]), { kind: "typed", text: "/srv/films/a.bak", at: 0 });
    const arrived = answer(
      answer(state, listing({ state: "failed" })),
      listing({ files: ["a.bak"] }),
    );
    expect(arrived.marked).toBeUndefined();
    expect(pickerChoice(arrived, "folder")).toEqual({ hostName: "nas2", path: "/srv/films" });
  });

  it("says what it answered where it opens nothing", () => {
    const state = after(top([nas, nas2]), { kind: "typed", text: "nas:films", at: 0 });
    expect(state.note).toEqual({
      kind: "typed",
      reading: { kind: "refused", refusal: { kind: "needsSlash", hostName: "nas" } },
    });
    expect(state.view).toEqual({ kind: "machines" });
  });

  it("opens a machine's folders for its name and a colon", () => {
    const state = after(top([nas, nas2]), { kind: "typed", text: "nas:", at: 0 });
    expect(state.view).toEqual({ kind: "roots", hostName: "nas" });
  });
});

describe("a folder's rows", () => {
  it("keeps the host's order of its files where asked, a restore's backups newest first", () => {
    const state = answer(
      startPicker({ hosts: [nas2], isFileWanted: true, at: 0 }),
      listing({ folders: ["b"], files: ["c.bak", "a.bak", "b.bak"] }),
    );
    const files = { isShownAtFirst: () => true };
    expect(pickerRows(state, files).rows.map((row) => row.key)).toEqual([
      "b",
      "a.bak",
      "b.bak",
      "c.bak",
    ]);
    expect(
      pickerRows(state, { ...files, isHostOrderKept: true }).rows.map((row) => row.key),
    ).toEqual(["b", "c.bak", "a.bak", "b.bak"]);
  });

  it("lists folders, then the files shown at first, the rest counted until all are shown", () => {
    const state = answer(
      startPicker({ hosts: [nas2], isFileWanted: true, at: 0 }),
      listing({ folders: ["b 10", "b 2"], files: ["x.bak", "y.txt", "a.bak"] }),
    );
    const isBackup = (file: { readonly name: string }): boolean => file.name.endsWith(".bak");
    const first = pickerRows(state, { isShownAtFirst: isBackup });
    expect(first.rows.map((row) => row.key)).toEqual(["b 2", "b 10", "a.bak", "x.bak"]);
    expect(first.hiddenFileCount).toBe(1);
    const all = pickerRows(after(state, { kind: "showAll" }), { isShownAtFirst: isBackup });
    expect(all.rows.map((row) => row.key)).toEqual(["b 2", "b 10", "a.bak", "x.bak", "y.txt"]);
    expect(all.hiddenFileCount).toBe(0);
    const marked = pickerRows(after(state, { kind: "mark", name: "y.txt" }), {
      isShownAtFirst: isBackup,
    });
    expect(marked.rows.at(-1)).toEqual({
      kind: "file",
      key: "y.txt",
      name: "y.txt",
      isMarked: true,
      isNotAllowed: false,
    });
  });
});
