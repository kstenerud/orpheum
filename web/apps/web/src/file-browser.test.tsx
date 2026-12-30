// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AddRoot } from "./add-root.tsx";
import { usePickerHosts } from "./file-picker-hosts.ts";
import type { PickerHost } from "./file-picker-state.ts";
import type { LibraryFolders } from "./folder-nesting.ts";
import type { Settled } from "./library-actions.ts";
import { RepointDialog } from "./repoint-root.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { folderAbove, folderInside, type Place } from "./node-folders.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A node's answer: the folders in a folder, readable, with the videos counted in some. */
function readable(
  path: string,
  folders: readonly string[],
  videoCounts: Readonly<Record<string, number>> = {},
): readonly [number, unknown] {
  return [200, { path, state: "readable", folders, videoCounts }];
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
  likeness: { knownCount: 0, matchCount: 0, missingNames: [], extraCount: 0, isComplete: true },
  refusals: [],
};

/** No other library, and none of this one's folders read yet. */
const noLibraries: readonly LibraryFolders[] = [];

/** Series (2), another library, reads /tank/media/series on nas. */
const seriesElsewhere: readonly LibraryFolders[] = [
  {
    id: 2,
    name: "Series",
    roots: [
      {
        nodeName: "nas",
        rootPath: "/tank/media/series",
        lastScanOutcome: "complete",
        missingMountPaths: [],
      },
    ],
  },
];

/** The node nas, giving the folders at paths, as the file picker's hosts (usePickerHosts). */
function WithHosts(props: {
  readonly paths?: readonly string[];
  readonly children: (hosts: readonly PickerHost[]) => JSX.Element;
}): JSX.Element {
  const paths = props.paths ?? ["/tank/media"];
  const [nodes] = useState(() => [
    {
      name: "nas",
      isConnected: true,
      rootPaths: [...paths],
      roots: paths.map((path) => ({ path, isOpen: true, isSystem: false })),
    },
  ]);
  return props.children(usePickerHosts(nodes, { isListingFiles: false }));
}

describe("choosing a folder inside a root (D539 §1, §2)", () => {
  it("goes no higher than the place it began at", () => {
    expect(folderAbove("/tank/media", "/tank/media")).toBeUndefined();
    expect(folderAbove("/tank/media/video/movies", "/tank/media")).toBe("/tank/media/video");
    expect(folderAbove("/media", "/")).toBe("/");
    expect(folderInside("/", "media")).toBe("/media");
    expect(folderInside("/tank/media", "video")).toBe("/tank/media/video");
  });

  it("adds a folder chosen inside a root to a library (D359 §3)", async () => {
    const added: Place[] = [];
    const services = servedBy({
      "GET /nodes/nas/folders": [
        readable("/tank/media", ["anime"]),
        readable("/tank/media/anime", []),
      ],
    });
    // Since the file picker (file-picker.md §3): the picker, not Choose, and it waits for the add.
    let settle: Settled = () => undefined;
    mounted = await mount(
      withServices(
        <WithHosts>
          {(hosts) => (
            <AddRoot
              hosts={hosts}
              libraryId={1}
              libraries={noLibraries}
              onAdd={(place, settled) => {
                added.push(place);
                settle = settled;
              }}
            />
          )}
        </WithHosts>,
        services,
      ),
    );
    await click(buttonWithText(mounted.container, "Add a folder…"));
    await settleAnswers();
    await click(mounted.container.querySelector('[data-row-key="anime"]'));
    await settleAnswers();
    expect(mounted.container.querySelector(".file-picker__path")).toHaveProperty(
      "value",
      "/tank/media/anime",
    );
    await click(mounted.container.querySelector(".file-picker__use"));
    expect(added).toEqual([{ nodeName: "nas", path: "/tank/media/anime" }]);
    // A refusal is said in the picker's requestor (D884 §1), the picker staying open to choose again; an add closes it.
    settle({ isRefused: true, refusal: "That folder is already in a library." });
    await settleAnswers();
    expect(mounted.container.querySelector('dialog[role="alertdialog"] h2')?.textContent).toBe(
      "That folder is already in a library.",
    );
    expect(mounted.container.querySelector(".file-picker__path")).toHaveProperty(
      "value",
      "/tank/media/anime",
    );
    await click(mounted.container.querySelector(".file-picker__use"));
    settle({ isRefused: false });
    await settleAnswers();
    expect(mounted.container.querySelector(".file-picker")).toBeNull();
  });

  it("says on the folder open whether the add would be refused, in a note beside a plain Use, and which library keeps a folder inside it (D671, D890 §4)", async () => {
    const services = servedBy({
      "GET /nodes/nas/folders": [
        readable("/tank/media", ["series"]),
        readable("/tank/media/series", []),
      ],
    });
    mounted = await mount(
      withServices(
        <WithHosts>
          {(hosts) => (
            <AddRoot
              hosts={hosts}
              libraryId={1}
              libraries={seriesElsewhere}
              onAdd={() => undefined}
            />
          )}
        </WithHosts>,
        services,
      ),
    );
    const { container } = mounted;
    await click(buttonWithText(container, "Add a folder…"));
    await vi.waitFor(() => {
      expect(container.querySelector(".file-picker__evidence")?.textContent).toBe(
        "Series has a folder inside this one. Its videos stay in Series.",
      );
    });
    await click(container.querySelector('[data-row-key="series"]'));
    await vi.waitFor(() => {
      expect(
        container.querySelector(".file-picker__evidence .file-picker__note")?.textContent,
      ).toBe("This is already a folder of Series.");
    });
    // No folder is refused on sight (D890 §4): Use stays, plain and working; the server refuses on it.
    const use = container.querySelector(".file-picker__use");
    expect(use).toBeInstanceOf(HTMLButtonElement);
    expect((use as HTMLButtonElement).disabled).toBe(false);
    expect(use?.classList.contains("main")).toBe(false);
    expect(container.textContent).not.toContain("Can't be used");
  });

  it("moves a folder to one chosen inside a root, the picker open at once, once the dry run is asked and confirmed (D429 §2, D359 §3)", async () => {
    const moves: Place[] = [];
    const services = servedBy({
      "GET /nodes/nas/folders": [
        [200, { path: "/tank/movies", state: "missing", folders: [] }],
        readable("/tank/media", ["films"]),
        readable("/tank/media/films", []),
      ],
      "GET /nodes/nas/folders/likeness": [
        200,
        { knownCount: 0, matchCount: 0, missingNames: [], extraCount: 0, isComplete: true },
      ],
      "POST /repoints/preview": [200, cleanReport],
    });
    mounted = await mount(
      withServices(
        <WithHosts paths={["/tank/media", "/tank/movies"]}>
          {(hosts) => (
            <RepointDialog
              from={{ nodeName: "nas", path: "/tank/movies" }}
              hosts={hosts}
              onRepoint={(to) => moves.push(to)}
              onClose={() => undefined}
            />
          )}
        </WithHosts>,
        services,
      ),
    );
    await settleAnswers();
    // Since the file picker (file-picker.md §3, §5): it opens at once at the folder's own place,
    // which has gone, and says so; up is the machine's folders.
    expect(mounted.container.querySelector(".file-picker")?.textContent).toContain(
      "movies isn't there any more",
    );
    await click(mounted.container.querySelector('.file-picker__up [role="button"]'));
    await click(mounted.container.querySelector('[data-row-key="/tank/media"]'));
    await settleAnswers();
    await click(mounted.container.querySelector('[data-row-key="films"]'));
    await settleAnswers();
    expect(mounted.container.querySelector(".file-picker__path")).toHaveProperty(
      "value",
      "/tank/media/films",
    );
    await click(mounted.container.querySelector(".file-picker__use"));
    await settleAnswers();
    expect(moves).toEqual([]);
    await click(buttonWithText(mounted.container, "Use the new place"));
    expect(moves).toEqual([{ nodeName: "nas", path: "/tank/media/films" }]);
  });
});
