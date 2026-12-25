// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { LibraryPage } from "./library-manage.tsx";
import { buttonWithText, click, mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A path the scan could not read: its code, where it is, and its mode in `ls -l`'s words. */
const unreadPath = (
  code: string,
  path: string,
  { modeText, text = "it failed" }: { readonly modeText: string; readonly text?: string },
): unknown => ({
  path,
  code,
  foundAtMs: 1,
  errorDetail: { text, ownerUid: 0, groupGid: 0, modeText, occurrenceCount: 1 },
});

const root = {
  nodeName: "sandbox",
  rootPath: "/media/shows",
  lastScanOutcome: "withheld",
  withheldReason: "the scan would remove 7 of the root's 95 files",
  nodeUid: 1000,
  nodeGid: 100,
  waiting: {
    waitingAtMs: Date.UTC(2026, 9, 11, 10, 45),
    fileCount: 12,
    firstPaths: ["/media/shows/Gus Doyle/S04E01.mkv", "/media/shows/Gus Doyle/S04E02.mkv"],
  },
  unread: [
    unreadPath("permissionDenied", "/media/shows/Gus Doyle/S04", {
      modeText: "drwxr-x---",
      text: "open Gus Doyle/S04: permission denied",
    }),
  ],
};

const series = (roots: readonly unknown[]): unknown => ({
  id: 5,
  name: "Series",
  kind: "series",
  metadataSource: "nfo",
  changeDetection: "manual",
  isWritable: false,
  createdAtMs: 1,
  roots,
});

async function libraryPage(roots: readonly unknown[], heard?: Heard[]): Promise<Mounted> {
  return await mount(
    withServices(
      <LibraryPage libraryId={5} />,
      servedBy(
        {
          "GET /needs-attention": [200, { pages: {} }],
          "GET /filing-reports": [200, { reports: [] }],
          "GET /libraries": [200, { libraries: [series(roots)] }],
          "GET /nodes": [200, { nodes: [] }],
          "POST /libraries/5/roots/removals": [204, undefined],
        },
        heard,
      ),
    ),
  );
}

// Beneath the folder on its library's page, the names read before the one button (K23, D832 §4).
it("names what a held-back scan would remove before its button, and removes it on the admin's word (D277 §2)", async () => {
  const heard: Heard[] = [];
  mounted = await libraryPage([root], heard);
  const text = mounted.container.textContent;
  expect(text).toContain("would remove 12 files");
  expect(text).toContain("and 10 more");
  const name = text.indexOf("/media/shows/Gus Doyle/S04E01.mkv");
  expect(name).toBeGreaterThan(-1);
  expect(name).toBeLessThan(text.indexOf("Remove these 12 files"));
  await click(buttonWithText(mounted.container, "Remove these 12 files"));
  // It cannot be undone: it is asked again (D278 §4).
  await click(buttonWithText(mounted.container, "Remove them"));
  expect(
    heard.find((each) => each.methodAndPath === "POST /libraries/5/roots/removals")?.body,
  ).toEqual({ nodeName: "sandbox", path: "/media/shows" });
});

it("says what could not be read, whose it is, and how to make it readable to the node (D277 §3)", async () => {
  mounted = await libraryPage([{ ...root, lastScanOutcome: "unreadable", waiting: undefined }]);
  const text = mounted.container.textContent;
  expect(text).toContain("/media/shows/Gus Doyle/S04");
  expect(text).toContain("It belongs to user 0 and group 0, with mode drwxr-x---.");
  expect(text).toContain("The node reads as user 1000 and group 100");
  expect(text).toContain("chown -R 1000:100");
});

it("sends the admin to This machine for the node's user while the node has not said it", async () => {
  mounted = await libraryPage([
    {
      ...root,
      lastScanOutcome: "unreadable",
      waiting: undefined,
      nodeUid: undefined,
      nodeGid: undefined,
    },
  ]);
  expect(mounted.container.textContent).toContain(
    "Make it readable to the user the node runs as, which This machine shows once it connects",
  );
});

// The first beta install, 2026-11-19, #19b: a world-readable file FFmpeg could not read was given
// the advice on ownership and mode, as every failure was.
it("advises on ownership and mode only for what the node may not read, a damaged file otherwise", async () => {
  mounted = await libraryPage([
    {
      ...root,
      lastScanOutcome: "unreadable",
      waiting: undefined,
      unread: [
        unreadPath("probeFailed", "/media/shows/a.mkv", { modeText: "-rw-r--r--" }),
        unreadPath("probeFailed", "/media/shows/b.mkv", { modeText: "-rw-------" }),
        unreadPath("ioError", "/media/shows/c.mkv", { modeText: "-rw-r--r--" }),
      ],
    },
  ]);
  const advice = [...mounted.container.querySelectorAll(".root-states__unread li")].map(
    (item) => item.querySelectorAll("p")[1]?.textContent ?? "",
  );
  expect(advice[0]).toContain("the file looks damaged, or is in a format FFmpeg cannot read");
  expect(advice[0]).not.toContain("chown");
  // Its mode lets only its owner, root, read it: the node, user 1000, cannot.
  expect(advice[1]).toContain("chown -R 1000:100");
  expect(advice[2]).toContain("Check that the disk or share it is on is connected");
  expect(advice[2]).not.toContain("chown");
});
