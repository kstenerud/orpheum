// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { usePickerHosts } from "./file-picker-hosts.ts";
import type { LibraryNode } from "./nodes-read.ts";
import { RepointDialog } from "./repoint-root.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
  type Answer,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { Place } from "./node-folders.ts";

let mounted: Mounted | undefined;

// The picker is its own chunk, loaded as it opens: loaded here once, so no test's wait holds the
// module's first load under a full run's load (flakes.md F40).
beforeAll(async () => {
  await import("./file-picker.tsx");
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A likeness: how many of the known names a folder holds, nothing inside or above it said. */
function likeness(matchCount: number, knownCount = 4): Record<string, unknown> {
  return { knownCount, matchCount, missingNames: [], extraCount: 0, isComplete: true };
}

/** A dry run of a repoint that would move two files and refuses nothing. */
const cleanReport = {
  livePlaceCount: 2,
  removedPlaceCount: 0,
  examples: [],
  roots: [],
  libraries: [],
  isCrossNode: false,
  targetState: "readable",
  targetFolders: [],
  conflictCount: 0,
  conflictExamples: [],
  lookAlikeCount: 0,
  likeness: likeness(3),
  refusals: [],
};

/** A connected node giving the folders at paths. */
function node(name: string, paths: readonly string[]): LibraryNode {
  return {
    name,
    isConnected: true,
    rootPaths: [...paths],
    roots: paths.map((path) => ({ path, isOpen: true, isSystem: false })),
  };
}

const nodes = [node("devnas", ["/media/films", "/mnt/films"]), node("attic", ["/films"])];

/** The dialog with the nodes as the picker's hosts, read through the page's api (usePickerHosts). */
function HostedDialog(props: Omit<Parameters<typeof RepointDialog>[0], "hosts">): JSX.Element {
  const hosts = usePickerHosts(nodes, { isListingFiles: false });
  return <RepointDialog {...props} hosts={hosts} />;
}

/** The folders the picker lists: /media/films holding classics, the others empty. */
function devnasListing(query: URLSearchParams): Answer {
  const path = query.get("path") ?? "";
  return [200, { path, state: "readable", folders: path === "/media/films" ? ["classics"] : [] }];
}

const listings: Answers = {
  "GET /nodes/devnas/folders": devnasListing,
  "GET /nodes/attic/folders": [200, { path: "/films", state: "readable", folders: [] }],
};

/**
 * Mounts saying /media/films on devnas, of the library Cinema, moved: the server answering each
 * likeness by the folder asked about and the dry runs from preview.
 */
async function mountDialog(given: {
  readonly likenessOf: (path: string) => Record<string, unknown>;
  readonly preview: Answers[string];
  readonly moves?: Place[];
  readonly heard?: Heard[];
  readonly onClose?: () => void;
  readonly from?: Place;
}): Promise<Mounted> {
  const likenessAnswer = (query: URLSearchParams): Answer => [
    200,
    given.likenessOf(query.get("path") ?? ""),
  ];
  return await mount(
    withServices(
      <HostedDialog
        from={given.from ?? { nodeName: "devnas", path: "/media/films" }}
        libraryName="Cinema"
        onRepoint={(to) => given.moves?.push(to)}
        onClose={given.onClose ?? (() => undefined)}
      />,
      servedBy(
        {
          ...listings,
          "GET /nodes/devnas/folders/likeness": likenessAnswer,
          "GET /nodes/attic/folders/likeness": likenessAnswer,
          "POST /repoints/preview": given.preview,
        },
        given.heard,
      ),
    ),
  );
}

/** The picker, drawn at once, and what its evidence panel says once it is told. */
function pickerIn(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>(".file-picker");
}

async function evidenceSaid(container: HTMLElement, words: string): Promise<void> {
  await vi.waitFor(() => {
    expect(container.querySelector(".file-picker__evidence")?.textContent).toBe(words);
  });
}

/** Opens devnas:/mnt/films from the folder that moved, devnas:/media/films: up to the machine, then in. */
async function openMntFilms(container: HTMLElement): Promise<void> {
  await click(pickerIn(container)?.querySelector('.file-picker__up [role="button"]'));
  await click(pickerIn(container)?.querySelector('[data-row-key="/mnt/films"]'));
  await settleAnswers();
}

/** The Use button in the picker, null where there is none. */
function theUseButtonIn(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>(".file-picker__use");
}

/** The requestor over the picker (D884 §1). */
function requestorIn(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('dialog[role="alertdialog"]');
}

/** A dry run moving Cinema's folder and a removed one inside it, for the folder attic:/films. */
const reportWithFolders = {
  ...cleanReport,
  likeness: likeness(0),
  roots: [
    { libraryId: 1, libraryName: "Cinema", path: "/media/films", newPath: "/films", isLive: true },
    {
      libraryId: 2,
      libraryName: "Extra",
      path: "/media/films/shorts",
      newPath: "/films/shorts",
      isLive: false,
    },
  ],
};

/** The dry run of the move to attic, its folders moving; any other folder is the one that moved. */
function previewByTarget(_query: URLSearchParams, body: unknown): Answer {
  const target = (body as { newNodeName?: string } | undefined)?.newNodeName;
  return [
    200,
    target === "attic" ? reportWithFolders : { ...cleanReport, refusals: ["sameFolder"] },
  ];
}

/** The move's one question to attic:/films: its likeness and report the body, Cancel then the red Use. */
function expectTheOneQuestion(asked: HTMLElement): void {
  expect(asked.getAttribute("aria-label")).toBe("Move this folder to attic:/films?");
  expect(asked.textContent).toContain("None of the 4 names that were in the folder are there.");
  expect(asked.textContent).toContain("2 files and folders move there");
  const lines = [...asked.querySelectorAll("output li")].map((line) => line.textContent);
  expect(lines).toEqual([
    "Cinema's folder /media/films becomes /films",
    "Extra's removed folder /media/films/shorts becomes /films/shorts, and stays removed",
  ]);
  const choices = [...asked.querySelectorAll("button")].map((button) => [
    button.textContent,
    button.className,
  ]);
  expect(choices).toEqual([
    ["Cancel", ""],
    ["Use the new place", "irreversible"],
  ]);
}

describe("saying a folder moved (D429 §2, file-picker.md §5)", () => {
  it("opens the file picker at once at the folder's own place, with no dialog before it", async () => {
    const heard: Heard[] = [];
    mounted = await mountDialog({
      likenessOf: () => likeness(4),
      preview: [200, cleanReport],
      heard,
    });
    const container = mounted.container;
    await vi.waitFor(() => {
      expect(pickerIn(container)?.querySelector(".file-picker__path")).toHaveProperty(
        "value",
        "devnas:/media/films",
      );
    });
    expect(container.querySelectorAll("dialog")).toHaveLength(1);
    expect(container.textContent).not.toContain("Check what moves");
    // The folder that moved itself: a note, Use kept, nothing asked of the server (D887 §4).
    await evidenceSaid(
      container,
      "This is the original folder. Choosing this would have no effect.",
    );
    expect(container.querySelector(".file-picker__note svg")).not.toBeNull();
    expect(theUseButtonIn(container)?.disabled).toBe(false);
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /repoints/preview");
  });

  it("closes the picker with nothing changed on Use at the folder that moved, asking nothing (D887 §5)", async () => {
    const heard: Heard[] = [];
    const moves: Place[] = [];
    let closed = 0;
    mounted = await mountDialog({
      likenessOf: () => likeness(4),
      preview: [200, cleanReport],
      heard,
      moves,
      onClose: () => {
        closed += 1;
      },
    });
    const container = mounted.container;
    await evidenceSaid(
      container,
      "This is the original folder. Choosing this would have no effect.",
    );
    await click(theUseButtonIn(container));
    await settleAnswers();
    expect(closed).toBe(1);
    expect(moves).toEqual([]);
    expect(requestorIn(container)).toBeNull();
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /repoints/preview");
  });

  it("says a folder above the one that moved is a parent of it, its Use kept (D887 §4)", async () => {
    mounted = await mountDialog({
      from: { nodeName: "devnas", path: "/media/films/classics" },
      likenessOf: () => likeness(0),
      preview: [200, { ...cleanReport, refusals: ["targetHoldsKnown"] }],
    });
    const container = mounted.container;
    await evidenceSaid(
      container,
      "This is the original folder. Choosing this would have no effect.",
    );
    await click(pickerIn(container)?.querySelector('.file-picker__up [role="button"]'));
    await settleAnswers();
    await evidenceSaid(
      container,
      "This is a parent folder of classics. Choosing this would expand the library's reach.",
    );
    expect(theUseButtonIn(container)?.disabled).toBe(false);
    expect(container.querySelector(".file-picker__cannot")).toBeNull();
  });

  // The owner, 2026-12-30: the picker never refuses a folder on sight; the server's refusal is told
  // on Use (D887 §2).
  it("asks to make a folder above the one that moved the library's folder, its files staying, saying no file moves (D887 §5)", async () => {
    const moves: Place[] = [];
    mounted = await mountDialog({
      from: { nodeName: "devnas", path: "/media/films/classics" },
      likenessOf: () => likeness(4),
      preview: [200, { ...cleanReport, livePlaceCount: 0 }],
      moves,
    });
    const container = mounted.container;
    await click(pickerIn(container)?.querySelector('.file-picker__up [role="button"]'));
    await settleAnswers();
    await click(theUseButtonIn(container));
    await settleAnswers();
    const asked = requestorIn(container) ?? container;
    expect(asked.textContent).toContain("this library's folder?");
    expect(asked.textContent).toContain("Its files stay where they are");
    expect(asked.textContent).not.toContain("Move this folder");
    expect(asked.textContent).not.toContain("files and folders move there");
    await click(buttonWithText(asked, "Use the new place"));
    expect(moves).toEqual([{ nodeName: "devnas", path: "/media/films" }]);
  });

  it("keeps Use on a folder the dry run would refuse, telling the refusal only once it is pressed", async () => {
    mounted = await mountDialog({
      likenessOf: () => likeness(3),
      preview: [200, { ...cleanReport, refusals: ["targetHoldsKnown"] }],
    });
    const container = mounted.container;
    await openMntFilms(container);
    await evidenceSaid(
      container,
      "This looks like Cinema. 3 of the 4 names that were in films are in here.",
    );
    expect(container.querySelector(".file-picker__cannot")).toBeNull();
    expect(theUseButtonIn(container)?.disabled).toBe(false);
    await click(theUseButtonIn(container));
    await settleAnswers();
    expect(requestorIn(container)?.textContent).toContain(
      "It cannot move: files are already known at the new place, and a move never merges into them.",
    );
  });

  it("calls a folder holding a quarter of the names part of the library, fewer probably not in a note, and notes a parent holding more, offering no button to open it", async () => {
    const counts: Readonly<Record<string, number>> = { "/media/films/classics": 1 };
    mounted = await mountDialog({
      likenessOf: (path) =>
        path === "/mnt/films"
          ? { ...likeness(0), above: { path: "/mnt", matchCount: 3 } }
          : likeness(counts[path] ?? 0),
      preview: [200, cleanReport],
    });
    const container = mounted.container;
    await click(pickerIn(container)?.querySelector('[data-row-key="classics"]'));
    await settleAnswers();
    await evidenceSaid(
      container,
      "This looks like part of Cinema. 1 of the 4 names that were in films are in here. Use this folder now, then add the other one to Cinema.",
    );
    expect(theUseButtonIn(container)?.classList.contains("main")).toBe(false);
    await click(pickerIn(container)?.querySelector('.file-picker__up [role="button"]'));
    await openMntFilms(container);
    await evidenceSaid(
      container,
      "This is probably not the right folder. 0 of the 4 things that were in films are available from here." +
        "The parent folder has 3 of the 4 things that were in films.",
    );
    const notes = [...container.querySelectorAll(".file-picker__evidence .file-picker__note")];
    expect(notes).toHaveLength(2);
    expect(notes.every((note) => note.querySelector("svg") !== null)).toBe(true);
    expect(container.querySelector(".file-picker__evidence button")).toBeNull();
    expect(theUseButtonIn(container)?.classList.contains("main")).toBe(false);
    expect(theUseButtonIn(container)?.disabled).toBe(false);
  });

  it("calls a folder holding half the names the library, its Use the main one", async () => {
    mounted = await mountDialog({
      likenessOf: () => likeness(2),
      preview: [200, cleanReport],
    });
    await openMntFilms(mounted.container);
    await evidenceSaid(
      mounted.container,
      "This looks like Cinema. 2 of the 4 names that were in films are in here.",
    );
    expect(mounted.container.querySelector(".file-picker__use")?.classList.contains("main")).toBe(
      true,
    );
  });

  it("says that a scan under way stops the move, keeping the button", async () => {
    mounted = await mountDialog({
      likenessOf: () => likeness(0, 0),
      preview: [[200, { ...cleanReport, refusals: ["scanInProgress"] }]],
    });
    await openMntFilms(mounted.container);
    await evidenceSaid(
      mounted.container,
      "It cannot move: a scan of one of the folders is under way; try when it ends.",
    );
    expect(theUseButtonIn(mounted.container)?.classList.contains("main")).toBe(true);
  });

  it("asks the dry run on Use, telling its refusal or its failure in the picker's requestor, the picker staying open", async () => {
    const moves: Place[] = [];
    let closed = 0;
    const refused = {
      ...cleanReport,
      refusals: ["targetNotReadable"],
      conflictCount: 7,
      conflictExamples: ["/media/films/Arkon.mkv"],
    };
    mounted = await mountDialog({
      likenessOf: () => likeness(4),
      preview: [
        [200, cleanReport],
        [200, refused],
        [500, { title: "Internal Server Error", status: 500 }],
      ],
      moves,
      onClose: () => {
        closed += 1;
      },
    });
    const container = mounted.container;
    await openMntFilms(container);
    await evidenceSaid(
      container,
      "This looks like Cinema. 4 of the 4 names that were in films are in here.",
    );
    await click(container.querySelector(".file-picker__use"));
    await settleAnswers();
    const requestor = requestorIn(container);
    expect(requestor?.textContent).toContain(
      "It cannot move: the new place cannot be read now. Already known at the new place, 7 in all, among them: /media/films/Arkon.mkv",
    );
    await click(requestor?.querySelector(".file-picker__ok"));
    expect(requestorIn(container)).toBeNull();
    await click(container.querySelector(".file-picker__use"));
    await settleAnswers();
    expect(requestorIn(container)?.textContent).not.toContain("It cannot move");
    expect(requestorIn(container)?.querySelector("h2")?.textContent).not.toBe("");
    expect(pickerIn(container)).not.toBeNull();
    expect(moves).toEqual([]);
    expect(closed).toBe(0);
  });

  // The owner, 2026-12-24: moving a folder's records is destructive, so its Move is red, and the
  // confirm is the one confirm, with the dry run's report as its body (D822 §6).
  it("asks the one question over the picker once the dry run refuses nothing, the likeness and report its body, Cancel back to the picker, Use the new place red", async () => {
    const moves: Place[] = [];
    const heard: Heard[] = [];
    let closed = 0;
    mounted = await mountDialog({
      likenessOf: () => likeness(0),
      preview: previewByTarget,
      moves,
      heard,
      onClose: () => {
        closed += 1;
      },
    });
    const container = mounted.container;
    const picker = pickerIn(container);
    await click(picker?.querySelector('.file-picker__up [role="button"]'));
    await click(picker?.querySelector('.file-picker__up [role="button"]'));
    await click(picker?.querySelector('[data-row-key="attic"]'));
    await settleAnswers();
    await evidenceSaid(
      container,
      "This is probably not the right folder. 0 of the 4 things that were in films are available from here.",
    );
    await click(container.querySelector(".file-picker__use"));
    await settleAnswers();
    const asked = requestorIn(container) ?? container;
    expectTheOneQuestion(asked);
    // Stacked over the picker, which stays (D885 §1).
    expect(pickerIn(container)).not.toBeNull();
    await click(buttonWithText(asked, "Cancel"));
    expect(requestorIn(container)).toBeNull();
    expect(pickerIn(container)).not.toBeNull();
    expect(closed).toBe(0);
    await click(container.querySelector(".file-picker__use"));
    await settleAnswers();
    expect(moves).toEqual([]);
    await click(buttonWithText(requestorIn(container) ?? container, "Use the new place"));
    expect(moves).toEqual([{ nodeName: "attic", path: "/films" }]);
    expect(closed).toBe(1);
    const previews = heard.filter((each) => each.methodAndPath === "POST /repoints/preview");
    expect(previews.at(-1)?.body).toEqual({
      nodeName: "devnas",
      path: "/media/films",
      newNodeName: "attic",
      newPath: "/films",
    });
  });

  it("calls the folder that moved by its last name where its library's is not given", async () => {
    mounted = await mount(
      withServices(
        <HostedDialog
          from={{ nodeName: "devnas", path: "/media/films" }}
          onRepoint={() => undefined}
          onClose={() => undefined}
        />,
        servedBy({
          ...listings,
          "GET /nodes/devnas/folders/likeness": [200, likeness(4)],
          "POST /repoints/preview": [200, cleanReport],
        }),
      ),
    );
    await openMntFilms(mounted.container);
    await evidenceSaid(
      mounted.container,
      "This looks like films. 4 of the 4 names that were in films are in here.",
    );
  });
});
