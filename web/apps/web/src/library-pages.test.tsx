// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import type { JSX } from "react";

import { CreateLibraryPage } from "./create-library.tsx";
import {
  LibrariesReachedContext,
  useLibrariesRead,
  useLibrariesReached,
} from "./libraries-reached.ts";
import { LibraryPage } from "./library-manage.tsx";
import { Libraries } from "./libraries.tsx";
import { useServerSettings } from "./server-config.ts";
import {
  bodyField,
  buttonNamed,
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleAnswers,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import {
  chooseTheFolderItOpensIn,
  leavesLibrary,
  nodesOfOne,
  nothingMoves,
  openInPicker,
  scanSetting,
} from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const films = {
  id: 3,
  name: "Films",
  kind: "film",
  metadataSource: "tmdb",
  changeDetection: "interval",
  checkEveryHours: 6,
  isWritable: false,
  createdAtMs: 1,
  fileCountsByFiling: { listed: 40 },
  rescan: { isScanning: false, itemCount: 40, matchedCount: 12 },
  roots: [
    {
      nodeName: "nas",
      rootPath: "/tank/media/films",
      lastScanOutcome: "unreadable",
      scan: {
        isListed: false,
        listedCount: 0,
        toExamineCount: 0,
        examinedCount: 0,
        isAnotherScanQueued: false,
      },
    },
    { nodeName: "nas", rootPath: "/tank/media/more-films", lastScanOutcome: "complete" },
  ],
} as const;

/** The Libraries page under the shell's reading of the libraries, as the shell draws it (D478). */
function UnderTheShellsReading(): JSX.Element {
  return (
    <LibrariesReachedContext value={useLibrariesRead()}>
      <Libraries />
    </LibrariesReachedContext>
  );
}

/** The names the shell's reading lists, as the banner's Libraries menu shows them. */
function MenuNames(): JSX.Element {
  const libraries = useLibrariesReached();
  const names = libraries.state === "loaded" ? libraries.value.map((each) => each.name) : [];
  return <output className="menu-names">{names.join(",")}</output>;
}

/** A page under the shell's reading of the libraries, beside the menu that lists them. */
function BesideTheMenu(props: { readonly children: JSX.Element }): JSX.Element {
  return (
    <LibrariesReachedContext value={useLibrariesRead()}>
      <MenuNames />
      {props.children}
    </LibrariesReachedContext>
  );
}

/** How many settings the server's settings hold, as the Settings page reads them. */
function SettingCount(): JSX.Element {
  const settings = useServerSettings();
  return (
    <output className="setting-count">
      {settings.state === "loaded" ? String(settings.value.length) : ""}
    </output>
  );
}

describe("the admin's Libraries pages (D361)", () => {
  it("a library just made is in the banner's Libraries menu at once, not after a reload", async () => {
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [
        [200, { libraries: [films] }],
        [200, { libraries: [films, { ...films, id: 7, name: "Shows" }] }],
      ],
      "GET /nodes": nodesOfOne,
      // The offer of a library for each folder (D527 §3) finds none to offer.
      "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
      "GET /config": scanSetting,
      "POST /libraries/preview": [200, nothingMoves],
      "POST /libraries": [201, { id: 7 }],
    });
    services.navigation.go({ screen: "new-library" });
    mounted = await mount(
      withServices(
        <BesideTheMenu>
          <CreateLibraryPage />
        </BesideTheMenu>,
        services,
      ),
    );
    const page = mounted.container;
    await settleAnswers();
    expect(page.querySelector(".menu-names")?.textContent).toBe("Films");
    await enter(page.querySelector("input:not([type])"), "Shows");
    await chooseTheFolderItOpensIn(page);
    await submit(page.querySelector("form"));
    await settleAnswers();
    expect(page.querySelector(".menu-names")?.textContent).toBe("Films,Shows");
  });

  it("the create-library page's form and its offer read the nodes once between them", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /nodes": nodesOfOne,
        // The offer of a library for each folder (D527 §3) finds none to offer.
        "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
        "GET /config": scanSetting,
      },
      heard,
    );
    services.navigation.go({ screen: "new-library" });
    mounted = await mount(withServices(<CreateLibraryPage />, services));
    await settleAnswers();
    expect(mounted.container.querySelector("form")).not.toBeNull();
    expect(heard.filter((each) => each.methodAndPath === "GET /nodes")).toHaveLength(1);
  });

  it("the create-library form and the server's settings, shown together, read the settings once between them", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /nodes": nodesOfOne,
        // The offer of a library for each folder (D527 §3) finds none to offer.
        "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
        "GET /config": scanSetting,
      },
      heard,
    );
    services.navigation.go({ screen: "new-library" });
    mounted = await mount(
      withServices(
        <>
          <SettingCount />
          <CreateLibraryPage />
        </>,
        services,
      ),
    );
    await settleAnswers();
    expect(mounted.container.querySelector("form")).not.toBeNull();
    expect(mounted.container.querySelector(".setting-count")?.textContent).toBe("1");
    expect(heard.filter((each) => each.methodAndPath === "GET /config")).toHaveLength(1);
  });

  it("a library deleted leaves the banner's Libraries menu at once, not after a reload", async () => {
    const services = servedBy({
      // The page's reading with its counts and the shell's are read once each, then both again.
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [
        [200, { libraries: [films] }],
        [200, { libraries: [films] }],
        [200, { libraries: [] }],
        [200, { libraries: [] }],
      ],
      "GET /nodes": [200, { nodes: [] }],
      "POST /libraries/3/removal/preview": [200, nothingMoves],
      "DELETE /libraries/3": [200, { tombstonedFileCount: 40, cancelledJobCount: 2 }],
    });
    mounted = await mount(
      withServices(
        <BesideTheMenu>
          <LibraryPage libraryId={3} />
        </BesideTheMenu>,
        services,
      ),
    );
    const page = mounted.container;
    await settleAnswers();
    expect(page.querySelector(".menu-names")?.textContent).toBe("Films");
    await click(buttonWithText(page, "Delete the library…"));
    await click(buttonWithText(page, "Delete it"));
    await settleAnswers();
    expect(page.querySelector(".menu-names")?.textContent).toBe("");
  });

  it("lists the libraries with their titles counted in a reading of its own, the shell's reading counting none (D723 §5)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /needs-attention": [200, { pages: {} }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /libraries": [200, { libraries: [{ ...films, titleCount: 7 }] }],
      },
      heard,
    );
    mounted = await mount(withServices(<UnderTheShellsReading />, services));
    await settleAnswers();
    const row = mounted.container.querySelector("li.libraries__library");
    expect(row?.querySelector(".libraries__name")?.textContent).toBe("Films");
    expect(row?.textContent).toContain("Titles: 7");
    expect(
      heard
        .filter((each) => each.methodAndPath === "GET /libraries")
        .map((each) => each.query ?? "")
        .sort(),
    ).toEqual(["", "?titleCounts=true"]);
  });

  it("shows a library's page from the Libraries page's reading of them, the shell's counting none (D723 §5)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /needs-attention": [200, { pages: {} }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /libraries": [200, { libraries: [films] }],
        "GET /nodes": [200, { nodes: [] }],
      },
      heard,
    );
    mounted = await mount(
      withServices(
        <BesideTheMenu>
          <LibraryPage libraryId={3} />
        </BesideTheMenu>,
        services,
      ),
    );
    await settleAnswers();
    expect(mounted.container.textContent).toContain("Delete the library…");
    expect(
      heard
        .filter((each) => each.methodAndPath === "GET /libraries")
        .map((each) => each.query ?? "")
        .sort(),
    ).toEqual(["", "?titleCounts=true"]);
  });

  // A row of its name, its titles and how it notices changes; its folders and their filing are on
  // its own page (D832 §1).
  it("lists each library at a glance, leading to its own page to manage it", async () => {
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films] }],
    });
    mounted = await mount(withServices(<Libraries />, services));
    const page = mounted.container;
    const row = page.querySelector("li.libraries__library");
    expect(row?.querySelector(".libraries__name")?.textContent).toBe("Films");
    expect(row?.textContent).toContain("checked every 6 hours");
    expect(row?.textContent).not.toContain("/tank/media/films");
    expect(row?.textContent).not.toContain("Listed: 40");
    expect(row?.textContent).toContain("Rescanning… 12 of 40 films and series matched again.");
    // What changes a library is on its own page, not in the list.
    expect(buttonWithText(page, "Delete the library…")).toBeUndefined();
    expect(buttonWithText(page, "Scan now")).toBeUndefined();
    expect(buttonWithText(page, "Rescan everything")).toBeDefined();
  });

  it("says on its library's page when a folder is not available to its media node", async () => {
    // A library can keep a folder no root of its node holds, on purpose (the owner, 2026-11-13).
    const notGiven = {
      ...films,
      roots: [
        {
          nodeName: "nas",
          rootPath: "/srv/elsewhere",
          lastScanOutcome: "",
          missingMountPaths: [],
          isNotGivenToNode: true,
        },
        { nodeName: "nas", rootPath: "/tank/media/more-films", lastScanOutcome: "complete" },
      ],
    };
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [notGiven] }],
      "GET /nodes": [200, { nodes: [] }],
    });
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    await settleAnswers();
    const signs = mounted.container.querySelectorAll(".library__folder .warning-sign");
    expect(signs).toHaveLength(1);
    const folder = signs[0]?.closest("li");
    expect(folder?.textContent).toContain("nas:/srv/elsewhere");
    const button = signs[0]?.querySelector('[role="button"]');
    expect(button?.getAttribute("aria-label")).toBe(
      "What is wrong: This folder is not available to the media node",
    );
    await click(button);
    expect(signs[0]?.textContent).toContain("This folder is not available to the media node");
  });

  it("names a folder by its path alone, and its repairs' button too, where there is one machine (file-picker.md §8)", async () => {
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films] }],
      "GET /nodes": [200, { nodes: [{ name: "nas", isConnected: true, rootPaths: ["/tank"] }] }],
    });
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    await settleAnswers();
    const folder = mounted.container.querySelector(".library__folder code");
    expect(folder?.textContent).toBe("/tank/media/films");
    expect(
      mounted.container.querySelector('[aria-label="More for /tank/media/films"]'),
    ).not.toBeNull();
  });

  it("says after Scan now which folders it did not scan, not available to the media node", async () => {
    // The server skips a folder its node was not given, which the node could only refuse, and says
    // how many (the owner, 2026-12-07).
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [{ ...films, roots: [] }] }],
      "GET /nodes": [200, { nodes: [] }],
      "POST /libraries/3/scan": [202, { askedRootCount: 1, notGivenRootCount: 1 }],
    });
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    await settleAnswers();
    await click(buttonWithText(mounted.container, "Scan now"));
    expect(mounted.container.querySelector("output")?.textContent).toBe(
      "Asked 1 roots to scan. 1 folders were not scanned: they are not available to the media node.",
    );
  });

  it("leads to creating a library, and to each library's own page", async () => {
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films] }],
    });
    mounted = await mount(withServices(<Libraries />, services));
    const page = mounted.container;
    const create = [...page.querySelectorAll("a")].find(
      (link) => link.textContent === "Create a library",
    );
    expect(create?.getAttribute("href")).toBe("/libraries/new");
    const manage = page.querySelector(".libraries__name");
    expect(manage?.getAttribute("href")).toBe("/libraries/3");
    await click(manage);
    expect(services.navigation.route()).toEqual({ screen: "library", libraryId: 3 });
  });

  it("says so when there is no library yet", async () => {
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [] }],
    });
    mounted = await mount(withServices(<Libraries />, services));
    expect(mounted.container.textContent).toContain("No libraries yet.");
  });

  it("creates a library on its own page, then shows the new library's page in its place", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /nodes": nodesOfOne,
        // The offer of a library for each folder (D527 §3) finds none to offer.
        "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
        "GET /config": [
          200,
          {
            settings: [
              {
                key: "newLibraryDefaultScanEveryHours",
                kind: "integer",
                value: 24,
                startingValue: 24,
                isModified: false,
                isImportant: false,
                section: "libraries",
                description: "",
                setAtMs: 1,
              },
            ],
          },
        ],
        "POST /libraries/preview": [200, nothingMoves],
        "POST /libraries": [201, { id: 7 }],
      },
      heard,
    );
    services.navigation.go({ screen: "libraries" });
    services.navigation.go({ screen: "new-library" });
    mounted = await mount(withServices(<CreateLibraryPage />, services));
    const page = mounted.container;
    await settleAnswers();
    expect(page.querySelector("h1")?.textContent).toBe("Create a library");
    await enter(page.querySelector("input:not([type])"), "Films");
    await chooseTheFolderItOpensIn(page);
    await submit(page.querySelector("form"));
    // Its preview asked first; nothing moves, so it is made with no question (D671 §6).
    expect(
      heard
        .filter((each) => each.methodAndPath.startsWith("POST"))
        .map((each) => each.methodAndPath),
    ).toEqual(["POST /libraries/preview", "POST /libraries"]);
    // Each folder with its machine (file-picker.md §7).
    const sent = heard.filter((each) => each.methodAndPath === "POST /libraries");
    expect(sent.map((each) => bodyField(each, "folders"))).toEqual([
      [{ nodeName: "nas", path: "/tank" }],
    ]);
    expect(sent.map((each) => bodyField(each, "rootPaths"))).toEqual([undefined]);
    expect(services.navigation.route()).toEqual({ screen: "library", libraryId: 7 });
    // The form sent is replaced, so Back from the new library goes to the list.
    services.navigation.back();
    expect(services.navigation.route()).toEqual({ screen: "libraries" });
  });

  it("creates a library whose preview warns only once the admin goes ahead (D671 §6)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /nodes": nodesOfOne,
        // The offer of a library for each folder (D527 §3) finds none to offer.
        "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
        "GET /config": scanSetting,
        "POST /libraries/preview": [200, leavesLibrary(3, "Films", 40)],
        "POST /libraries": [201, { id: 7 }],
      },
      heard,
    );
    services.navigation.go({ screen: "new-library" });
    mounted = await mount(withServices(<CreateLibraryPage />, services));
    const page = mounted.container;
    await settleAnswers();
    await enter(page.querySelector("input:not([type])"), "Inner");
    await chooseTheFolderItOpensIn(page);
    await submit(page.querySelector("form"));
    const created = (): number =>
      heard.filter((each) => each.methodAndPath === "POST /libraries").length;
    expect(page.querySelector("dialog li")?.textContent).toBe("40 videos leave Films.");
    expect(created()).toBe(0);
    await click(buttonWithText(page, "Go ahead"));
    expect(created()).toBe(1);
    expect(services.navigation.route()).toEqual({ screen: "library", libraryId: 7 });
  });

  const notAFolder = [
    400,
    {
      error: {
        code: "invalidRequest",
        message: "the roots; not a folder",
        detail: { problems: [{ location: "body.folders[0].path", message: "not a folder" }] },
      },
    },
  ] as const;

  it("marks the folders invalid while the server's refusal of one shows, until the folders change", async () => {
    const services = servedBy({
      "GET /nodes": nodesOfOne,
      // The offer of a library for each folder (D527 §3) finds none to offer.
      "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
      "GET /config": [
        200,
        {
          settings: [
            {
              key: "newLibraryDefaultScanEveryHours",
              kind: "integer",
              value: 24,
              startingValue: 24,
              isModified: false,
              isImportant: false,
              section: "libraries",
              description: "",
              setAtMs: 1,
            },
          ],
        },
      ],
      // The preview refuses what creating would (D671 §6), so the create is never sent.
      "POST /libraries/preview": notAFolder,
      "POST /libraries": notAFolder,
    });
    mounted = await mount(withServices(<CreateLibraryPage />, services));
    const page = mounted.container;
    await settleAnswers();
    await enter(page.querySelector("input:not([type])"), "Films");
    await chooseTheFolderItOpensIn(page);
    await submit(page.querySelector("form"));
    const line = page.querySelector('[role="alert"]');
    const remove = (): Element | null => page.querySelector(".create-library__folder button");
    expect(line?.textContent).toContain("Folders");
    expect(remove()?.getAttribute("aria-invalid")).toBe("true");
    expect(remove()?.getAttribute("aria-describedby")).toBe(line?.id);
    expect(page.querySelector("input:not([type])")?.hasAttribute("aria-invalid")).toBe(false);
    await click(remove());
    await chooseTheFolderItOpensIn(page);
    expect(remove()?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("says in the picker a folder already chosen, or inside one, each time it is used (file-picker.md §7)", async () => {
    const services = servedBy({
      "GET /nodes": nodesOfOne,
      "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: ["media"] }],
      "GET /config": scanSetting,
    });
    mounted = await mount(withServices(<CreateLibraryPage />, services));
    const page = mounted.container;
    await settleAnswers();
    await chooseTheFolderItOpensIn(page);
    expect(page.querySelector(".create-library__folder code")?.textContent).toBe("/tank");
    await click(buttonWithText(page, "Add a folder…"));
    await settleAnswers();
    const refusal = (): string | null | undefined =>
      page.querySelector('dialog[role="alertdialog"]')?.textContent;
    await click(page.querySelector(".file-picker__use"));
    expect(refusal()).toContain("Not added: /tank is already chosen.");
    await click(page.querySelector(".file-picker__ok"));
    expect(refusal()).toBeUndefined();
    // The same words again: the picker says them anew, not only once they change.
    await click(page.querySelector(".file-picker__use"));
    expect(refusal()).toContain("Not added: /tank is already chosen.");
    await click(page.querySelector(".file-picker__ok"));
    await openInPicker(page, ["media"]);
    await click(page.querySelector(".file-picker__use"));
    expect(refusal()).toContain("Not added: /tank/media is inside /tank, which is already chosen.");
    expect(page.querySelectorAll(".create-library__folder")).toHaveLength(1);
  });

  it("names the machine not connected when nothing was made for it (file-picker.md §7)", async () => {
    const away = [
      422,
      {
        error: {
          code: "invalidRequest",
          message: "not connected",
          detail: {
            problems: [{ location: "body.folders[0].nodeName", message: "not connected" }],
          },
        },
      },
    ] as const;
    const services = servedBy({
      "GET /nodes": nodesOfOne,
      "GET /nodes/nas/folders": [200, { path: "/tank", state: "readable", folders: [] }],
      "GET /config": scanSetting,
      "POST /libraries/preview": away,
    });
    mounted = await mount(withServices(<CreateLibraryPage />, services));
    const page = mounted.container;
    await settleAnswers();
    await enter(page.querySelector("input:not([type])"), "Films");
    await chooseTheFolderItOpensIn(page);
    await submit(page.querySelector("form"));
    expect(page.querySelector('[role="alert"]')?.textContent).toBe(
      "Nothing was made: nas is not connected. Start it, or remove its folders, and try again.",
    );
  });

  /** The server's refusal of a folder at body.path. */
  const refusedAtPath = (message: string): readonly [number, unknown] => [
    422,
    {
      error: {
        code: "invalidRequest",
        message,
        detail: { problems: [{ location: "body.path", message }] },
      },
    },
  ];

  // The first beta install, 2026-11-19, #17: a folder inside one the library reads was refused in
  // the general words, which named neither folder.
  it("names the library's folder a folder added is inside, when the server refuses it", async () => {
    const listing = (path: string, folders: readonly string[]): readonly [number, unknown] => [
      200,
      { path, state: "readable", folders },
    ];
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films] }],
      "GET /nodes": nodesOfOne,
      "GET /nodes/nas/folders": [
        listing("/tank", ["media"]),
        listing("/tank/media", ["films"]),
        listing("/tank/media/films", ["extras"]),
        listing("/tank/media/films/extras", []),
      ],
      // The preview refuses what adding would (D671 §6).
      "POST /libraries/3/roots/preview": refusedAtPath("covered"),
      "POST /libraries/3/roots": refusedAtPath("covered"),
    });
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    const page = mounted.container;
    await settleAnswers();
    await click(buttonWithText(page, "Add a folder…"));
    await settleAnswers();
    // Since the file picker (file-picker.md §3): it opens in the one machine's one folder, and says
    // the refusal over its buttons, staying open to choose again.
    await openInPicker(page, ["media", "films", "extras"]);
    expect(page.querySelector(".file-picker__path")).toHaveProperty(
      "value",
      "/tank/media/films/extras",
    );
    await click(page.querySelector(".file-picker__use"));
    await settleAnswers();
    expect(page.textContent).toContain(
      "Not added: /tank/media/films/extras is inside /tank/media/films, which this library already reads.",
    );
    expect(page.querySelector('dialog[role="alertdialog"] h2')?.textContent).toContain("Not added");
  });

  // A person knows a folder by its files (file-picker.md §4): Add a folder's picker asks for its
  // videos (D884 §7), and a folder holding a video alone is not said to hold nothing.
  it("shows a folder's videos in Add a folder's picker, a folder of one video not called empty", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /needs-attention": [200, { pages: {} }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /libraries": [200, { libraries: [films] }],
        "GET /nodes": nodesOfOne,
        "GET /nodes/nas/folders": [
          [200, { path: "/tank", state: "readable", folders: ["media"] }],
          [200, { path: "/tank/media", state: "readable", folders: [], files: ["a.mkv"] }],
        ],
      },
      heard,
    );
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    const page = mounted.container;
    await settleAnswers();
    await click(buttonWithText(page, "Add a folder…"));
    await settleAnswers();
    await openInPicker(page, ["media"]);
    const asked = heard.filter((each) => each.methodAndPath === "GET /nodes/nas/folders");
    expect(asked.map((each) => each.query)).toEqual([
      "?path=%2Ftank&includesFiles=true&fileKind=video",
      "?path=%2Ftank%2Fmedia&includesFiles=true&fileKind=video",
    ]);
    expect(page.querySelector('.file-picker [data-row-key="a.mkv"]')).not.toBeNull();
    expect(page.querySelector(".file-picker")?.textContent).not.toContain("is empty");
    expect(page.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media");
    expect(page.querySelector(".file-picker__use")).toHaveProperty("disabled", false);
  });

  /** A library of shows, whose one folder is /tank/media/shows on nas. */
  const shows = {
    ...films,
    id: 5,
    name: "Shows",
    kind: "series",
    roots: [{ nodeName: "nas", rootPath: "/tank/media/shows", lastScanOutcome: "complete" }],
  } as const;

  it("names the library that has a folder already, when the server refuses it there (D671 §2)", async () => {
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films, shows] }],
      "GET /nodes": nodesOfOne,
      "GET /nodes/nas/folders": [
        [200, { path: "/tank", state: "readable", folders: ["media"] }],
        [200, { path: "/tank/media", state: "readable", folders: ["shows"] }],
        [200, { path: "/tank/media/shows", state: "readable", folders: [] }],
      ],
      "POST /libraries/3/roots/preview": refusedAtPath("taken"),
    });
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    const page = mounted.container;
    await settleAnswers();
    await click(buttonWithText(page, "Add a folder…"));
    await settleAnswers();
    await openInPicker(page, ["media", "shows"]);
    expect(page.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media/shows");
    await click(page.querySelector(".file-picker__use"));
    await settleAnswers();
    expect(page.textContent).toContain(
      "Not added: /tank/media/shows is already a folder of Shows.",
    );
  });

  it('gives a folder to another library from its "…", through its preview (D671 §8)', async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /needs-attention": [200, { pages: {} }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /libraries": [200, { libraries: [films, shows] }],
        "GET /nodes": [200, { nodes: [] }],
        "POST /libraries/3/roots/give/preview": [200, nothingMoves],
        "POST /libraries/3/roots/give": [204, undefined],
      },
      heard,
    );
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    const page = mounted.container;
    await settleAnswers();
    await click(buttonNamed(page, "More for nas:/tank/media/more-films"));
    // The submenu's opener names the library the folder is of now (D538 §3).
    await click(page.querySelector(".list-box__submenu-entry"));
    expect(page.querySelector(".list-box__submenu-entry")?.textContent).toContain(
      "Give this folder to another library: Films",
    );
    await click(buttonWithText(page, "Shows"));
    await settleAnswers();
    const given = { nodeName: "nas", path: "/tank/media/more-films", toLibraryId: 5 };
    expect(heard.filter((each) => each.methodAndPath.startsWith("POST"))).toEqual([
      { methodAndPath: "POST /libraries/3/roots/give/preview", body: given },
      { methodAndPath: "POST /libraries/3/roots/give", body: given },
    ]);
    expect(page.textContent).toContain("Gave /tank/media/more-films to Shows.");
  });

  it("says of a folder inside another library's folder, and of the outer one, which lists what (D671 §11)", async () => {
    const outer = {
      ...films,
      id: 9,
      name: "Everything",
      changeDetection: "watch",
      roots: [{ nodeName: "nas", rootPath: "/tank/media", lastScanOutcome: "complete" }],
    } as const;
    const services = servedBy({
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films, outer] }],
      "GET /nodes": [200, { nodes: [] }],
    });
    mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
    await settleAnswers();
    expect(mounted.container.textContent).toContain(
      "It is inside /tank/media, a folder of Everything.",
    );
    mounted.unmount();
    mounted = await mount(withServices(<LibraryPage libraryId={9} />, services));
    await settleAnswers();
    expect(mounted.container.textContent).toContain(
      "Inside it, /tank/media/films is a folder of Films, which lists what is under that.",
    );
  });
});
