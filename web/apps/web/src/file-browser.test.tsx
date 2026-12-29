// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { AddRoot } from "./add-root.tsx";
import { usePickerHosts } from "./file-picker-hosts.ts";
import type { PickerHost } from "./file-picker-state.ts";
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
  refusals: [],
};

const places: readonly Place[] = [{ nodeName: "nas", path: "/tank/media" }];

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

  it("moves a folder to one chosen inside a root, once checked and confirmed (D429 §2, D359 §3)", async () => {
    const moves: Place[] = [];
    const services = servedBy({
      "GET /nodes/nas/folders": [
        [200, { path: "/tank/movies", state: "missing", folders: [] }],
        readable("/tank/media", ["films"]),
        readable("/tank/media/films", []),
      ],
      "POST /repoints/preview": [[200, cleanReport]],
    });
    mounted = await mount(
      withServices(
        <WithHosts paths={["/tank/media", "/tank/movies"]}>
          {(hosts) => (
            <RepointDialog
              from={{ nodeName: "nas", path: "/tank/movies" }}
              places={[...places, { nodeName: "nas", path: "/tank/movies" }]}
              hosts={hosts}
              onRepoint={(to) => moves.push(to)}
              onClose={() => undefined}
            />
          )}
        </WithHosts>,
        services,
      ),
    );
    expect(mounted.container.querySelector("select")).toBeNull();
    expect(mounted.container.textContent).toContain("nas:/tank/media");
    await click(buttonWithText(mounted.container, "Choose a folder inside one…"));
    await settleAnswers();
    // Since the file picker (file-picker.md §3): it opens at the folder's own place, which has gone,
    // and says so; up is the machine's folders.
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
    expect(mounted.container.textContent).toContain("nas:/tank/media/films");
    expect(moves).toEqual([]);
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    await click(buttonWithText(mounted.container, "Use the new place"));
    expect(moves).toEqual([{ nodeName: "nas", path: "/tank/media/films" }]);
  });
});
