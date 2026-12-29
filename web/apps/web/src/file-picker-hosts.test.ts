// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { pickerHost, pickerHosts } from "./file-picker-hosts.ts";
import type { LibraryNode } from "./nodes-read.ts";
import { failOnUnexpectedRequests, servedBy, type Heard } from "./test-dom.tsx";

afterEach(failOnUnexpectedRequests);

// file-picker.md §3 and §4: the media machines as the picker's hosts.

const nas: LibraryNode = {
  name: "nas",
  isConnected: true,
  rootPaths: ["/tank/media", "/tank/system", "/tank/old"],
  roots: [
    { path: "/tank/media", isOpen: true, isSystem: false },
    { path: "/tank/system", isOpen: true, isSystem: true },
    { path: "/tank/old", isOpen: false, isSystem: false },
  ],
};
const away: LibraryNode = { name: "attic", isConnected: false, rootPaths: [], roots: null };

describe("the media machines as hosts", () => {
  it("give their folders without the system folder, one not opened saying so", () => {
    const { api } = servedBy({});
    const hosts = pickerHosts(api, [nas, away], { isListingFiles: false });
    expect(hosts.map(({ name, isAnswering, roots }) => ({ name, isAnswering, roots }))).toEqual([
      {
        name: "nas",
        isAnswering: true,
        roots: [{ path: "/tank/media" }, { path: "/tank/old", problem: "notOpened" }],
      },
      { name: "attic", isAnswering: false, roots: [] },
    ]);
  });

  it("say the user a machine reads its folders as, where it says (§3.4)", () => {
    const { api } = servedBy({});
    const [said, unsaid] = pickerHosts(api, [{ ...nas, uid: 1000 }, away], {
      isListingFiles: false,
    });
    expect(said?.userId).toBe(1000);
    expect(unsaid?.userId).toBeUndefined();
  });

  it("list a folder whole, in one ask, its files where the page wants them, with what the node may not use, leaves out and mounts there (D884 §5–§6)", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy(
      {
        "GET /nodes/nas/folders": [
          200,
          {
            path: "/tank/media",
            state: "readable",
            folders: ["a"],
            files: ["b.bak"],
            hiddenCount: 1,
            linkCount: 2,
            unreadableNameCount: 3,
            isFilesCut: false,
            isStillWaiting: false,
            ownVideoCount: 4,
            notAllowedFolders: ["c"],
            notAllowedFiles: ["b.bak"],
            unlistedFileCount: 5,
            volume: {
              isMountPoint: false,
              unmountedSource: "/dev/sdb1",
              unmountedFileSystem: "ext4",
            },
          },
        ],
      },
      heard,
    );
    const host = pickerHost(api, nas, { isListingFiles: true });
    const listing = await host.list("/tank/media", new AbortController().signal);
    expect(listing).toEqual({
      state: "readable",
      isStillWaiting: false,
      folders: ["a"],
      files: ["b.bak"],
      hiddenCount: 1,
      linkCount: 2,
      unreadableNameCount: 3,
      isFilesCut: false,
      ownVideoCount: 4,
      notAllowedFolders: ["c"],
      notAllowedFiles: ["b.bak"],
      unlistedFileCount: 5,
      volume: { isMountPoint: false, unmountedSource: "/dev/sdb1", unmountedFileSystem: "ext4" },
    });
    expect(heard.map((each) => `${each.methodAndPath}${each.query ?? ""}`)).toEqual([
      "GET /nodes/nas/folders?path=%2Ftank%2Fmedia&includesFiles=true",
    ]);
  });

  it("ask for the kinds and extensions of file a page lists, and for every file when it names none (D884 §7)", async () => {
    const heard: Heard[] = [];
    const answer = {
      path: "/tank/media",
      state: "readable",
      folders: [],
      hiddenCount: 0,
      linkCount: 0,
      unreadableNameCount: 0,
      unlistedFileCount: 0,
      isFilesCut: false,
      isStillWaiting: false,
    };
    const { api } = servedBy({ "GET /nodes/nas/folders": [200, answer] }, heard);
    const signal = new AbortController().signal;
    await pickerHost(api, nas, {
      isListingFiles: true,
      fileKinds: ["video"],
      fileExtensions: ["nfo", "srt"],
    }).list("/tank/media", signal);
    await pickerHost(api, nas, { isListingFiles: true, fileKinds: [], fileExtensions: [] }).list(
      "/tank/media",
      signal,
    );
    expect(heard.map((each) => each.query)).toEqual([
      "?path=%2Ftank%2Fmedia&includesFiles=true&fileKind=video&fileExtension=nfo,srt",
      "?path=%2Ftank%2Fmedia&includesFiles=true",
    ]);
  });

  it("tell which files a listing asked for, so a folder showing none says what kind it lacks (D884 §6)", async () => {
    const answer = {
      path: "/tank/media",
      state: "readable",
      folders: [],
      hiddenCount: 0,
      linkCount: 0,
      unreadableNameCount: 0,
      unlistedFileCount: 1,
      isFilesCut: false,
      isStillWaiting: false,
    };
    const { api } = servedBy({ "GET /nodes/nas/folders": [200, answer] });
    const signal = new AbortController().signal;
    const asked = async (options: Parameters<typeof pickerHost>[2]): Promise<unknown> =>
      (await pickerHost(api, nas, options).list("/tank/media", signal)).filesAskedFor;
    expect(await asked({ isListingFiles: false })).toBe("none");
    expect(await asked({ isListingFiles: true })).toBeUndefined();
    expect(await asked({ isListingFiles: true, fileKinds: ["video"] })).toBe("videos");
    expect(
      await asked({ isListingFiles: true, fileKinds: ["video"], fileExtensions: ["nfo"] }),
    ).toBe("some");
  });

  it("read a folder a node cannot, and no names, as empty lists", async () => {
    const { api } = servedBy({
      "GET /nodes/nas/folders": [
        200,
        {
          path: "/tank/media/x",
          state: "failed",
          failureKind: "notAllowed",
          failure: "permission denied",
          folders: null,
          hiddenCount: 0,
          linkCount: 0,
          unreadableNameCount: 0,
          isFilesCut: false,
          isStillWaiting: false,
        },
      ],
    });
    const host = pickerHost(api, nas, { isListingFiles: false });
    expect(await host.list("/tank/media/x", new AbortController().signal)).toEqual({
      state: "failed",
      failureKind: "notAllowed",
      failure: "permission denied",
      isStillWaiting: false,
      folders: [],
      files: [],
      hiddenCount: 0,
      linkCount: 0,
      unreadableNameCount: 0,
      notAllowedFolders: [],
      notAllowedFiles: [],
      filesAskedFor: "none",
      isFilesCut: false,
    });
  });
});

describe("a media machine's folders for search (file-picker.md §6)", () => {
  /** Every page of host's walk, in order. */
  async function walked(host: ReturnType<typeof pickerHost>): Promise<unknown[]> {
    const pages: unknown[] = [];
    for await (const page of host.folders?.(new AbortController().signal) ?? []) {
      pages.push(page);
    }
    return pages;
  }

  it("walks them a page at a time from the cursor each page gave, a page without its turn asked again", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy(
      {
        "GET /nodes/nas/folder-names": [
          [
            200,
            {
              paths: ["/tank/media", "/tank/media/Arkon"],
              nextCursor: "/tank/media/Arkon",
              unreadCount: 1,
              isDone: false,
              isWaiting: false,
            },
          ],
          [
            200,
            {
              paths: [],
              nextCursor: "/tank/media/Arkon",
              unreadCount: 0,
              isDone: false,
              isWaiting: true,
            },
          ],
          [
            200,
            { paths: ["/tank/media/Metropolis"], unreadCount: 2, isDone: true, isWaiting: false },
          ],
        ],
      },
      heard,
    );
    expect(await walked(pickerHost(api, nas, { isListingFiles: false }))).toEqual([
      { paths: ["/tank/media", "/tank/media/Arkon"], unreadCount: 1, isDone: false },
      { paths: ["/tank/media/Metropolis"], unreadCount: 2, isDone: true },
    ]);
    expect(heard.map((each) => `${each.methodAndPath}${each.query ?? ""}`)).toEqual([
      "GET /nodes/nas/folder-names",
      "GET /nodes/nas/folder-names?cursor=%2Ftank%2Fmedia%2FArkon",
      "GET /nodes/nas/folder-names?cursor=%2Ftank%2Fmedia%2FArkon",
    ]);
  });

  it("fails the walk where the node isn't answering", async () => {
    const { api } = servedBy({
      "GET /nodes/nas/folder-names": [503, { title: "Service Unavailable", code: "nodeSilent" }],
    });
    await expect(walked(pickerHost(api, nas, { isListingFiles: false }))).rejects.toThrow();
  });
});
