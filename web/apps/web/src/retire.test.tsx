// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { LibraryPage } from "./library-manage.tsx";
import { System, type SystemReport } from "./system.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { leavesLibrary, nothingMoves } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

/** The backups section's answer when there are none (D242 §5). */
const noBackups = [200, { directory: "/srv/orpheum/backups", backups: [] }] as const;
const noDiscovery = [
  200,
  {
    issuer: "",
    published: [],
    probe: [],
    claimExpiresAtMs: 0,
    lastHeartbeatAtMs: 0,
    portMapping: { isWanted: false, checkedAtMs: 0, mappings: [], problems: [] },
  },
] as const;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const films = {
  id: 3,
  name: "Films",
  kind: "film",
  metadataSource: "nfo",
  changeDetection: "manual",
  isWritable: false,
  createdAtMs: 1,
  roots: [{ nodeName: "local", rootPath: "/media/films", lastScanOutcome: "unreadable" }],
} as const;

const report: SystemReport = {
  server: {
    build: { name: "v0.3.0", version: "v0.3.0", hasUncommittedChanges: false },
    host: { platform: "linux/amd64" },
    goVersion: "go1.26.1",
    startedAtMs: 1_790_000_000_000,
    wrongLinkSecretsLastHour: 0,
    isMultipathTcpOn: false,
    addressAtHome: { address: "", origin: "", isGuessDoubted: false },
    disks: [],
    databases: [],
  },
  findings: [],
  nodes: [
    {
      name: "attic",
      connection: "awaitingHello",
      isConnected: false,
      isServersBuild: false,
      uid: 0,
      gid: 0,
      confinement: [],
      disks: [],
      devices: [],
      stuck: [],
    },
  ],
  destinations: [],
  providers: [],
  queue: [],
};

it("retires a root only once the admin confirms its preview, asked once, and Cancel sends nothing (D231 §7)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [
        [200, { libraries: [films] }],
        [200, { libraries: [{ ...films, roots: [] }] }],
      ],
      "GET /nodes": [200, { nodes: [] }],
      "POST /libraries/3/roots/retire/preview": [200, nothingMoves],
      "POST /libraries/3/roots/retire": [200, { tombstonedFileCount: 40, cancelledJobCount: 2 }],
    },
    heard,
  );
  mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
  const container = mounted.container;
  // Removing it reads as removal, first under its "…" (the first beta install, 2026-11-19, #18).
  // Under the folder's own "…" (ui-audit-2026-11-04.md §3), its dialog's action marked dangerous, so
  // focus arrives on Cancel (D421, D538 §4; dangerous-choices.browser.test.tsx).
  const repairs = (): HTMLElement | undefined =>
    buttonNamed(container, "More for local: /media/films");
  const retires = (): Heard[] =>
    heard.filter((each) => each.methodAndPath === "POST /libraries/3/roots/retire");
  await click(repairs());
  await click(buttonWithText(container, "Remove this folder from the library…"));
  await settleAnswers();
  // Its preview is asked first and is the one question, even where nothing moves to another library
  // (the owner, 2026-12-11: the preview is the confirmation).
  expect(container.querySelectorAll("dialog")).toHaveLength(1);
  expect(container.querySelector("dialog")?.textContent).toContain(
    "it is never scanned again; what was watched is kept. If the folder only moved, say where it is now instead.",
  );
  expect(container.querySelector("dialog [data-dangerous-action]")?.textContent).toBe(
    "Remove the folder",
  );
  // The safe choice first in the row, too (D421).
  expect([...container.querySelectorAll("dialog footer button")].map((b) => b.textContent)).toEqual(
    ["Cancel", "Remove the folder"],
  );
  await click(buttonWithText(container, "Cancel"));
  expect(container.querySelector("dialog")).toBeNull();
  expect(retires()).toEqual([]);
  await click(repairs());
  await click(buttonWithText(container, "Remove this folder from the library…"));
  await settleAnswers();
  await click(buttonWithText(container, "Remove the folder"));
  await settleAnswers();
  // The confirm's own button retires it: no other question follows.
  expect(container.querySelector("dialog")).toBeNull();
  const preview = {
    methodAndPath: "POST /libraries/3/roots/retire/preview",
    body: { nodeName: "local", path: "/media/films" },
  };
  expect(heard.filter((each) => each.methodAndPath.startsWith("POST"))).toEqual([
    preview,
    preview,
    {
      methodAndPath: "POST /libraries/3/roots/retire",
      body: { nodeName: "local", path: "/media/films" },
    },
  ]);
  expect(container.textContent).not.toContain("local: /media/films");
});

// ui-audit-2026-11-04.md §3, A library: what is done most is first, and the folders' repairs wait
// under their "…".
it("puts Scan now first on a library's page, focus arriving on it, its folders' repairs under a \"…\"", async () => {
  const services = servedBy({
    "GET /needs-attention": [200, { pages: {} }],
    "GET /filing-reports": [200, { reports: [] }],
    "GET /libraries": [200, { libraries: [films] }],
    "GET /nodes": [200, { nodes: [] }],
  });
  mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
  const page = mounted.container.querySelector("article.page");
  const firstControl = [...(page?.querySelectorAll("button, a, select, input") ?? [])].find(
    (control) => control.closest(".up-trail") === null,
  );
  expect(firstControl?.textContent).toBe("Scan now");
  expect(firstControl?.getAttribute("data-focus-start")).toBe("arrival");
  expect(page?.textContent).not.toContain("Remove this folder from the library…");
  expect(buttonNamed(mounted.container, "More for local: /media/films")).toBeDefined();
});

it("deletes a library only once the admin confirms (D231 §7)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [
        [200, { libraries: [films] }],
        [200, { libraries: [] }],
      ],
      "GET /nodes": [200, { nodes: [] }],
      "POST /libraries/3/removal/preview": [200, nothingMoves],
      "DELETE /libraries/3": [200, { tombstonedFileCount: 40, cancelledJobCount: 2 }],
    },
    heard,
  );
  mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
  await click(buttonWithText(mounted.container, "Delete the library…"));
  expect(heard.map((each) => each.methodAndPath)).not.toContain("DELETE /libraries/3");
  // The confirmation says what deleting does: nothing of the media or of what was watched goes (D363 §10).
  expect(mounted.container.textContent).toContain("Nothing is deleted");
  await click(buttonWithText(mounted.container, "Delete it"));
  expect(heard.map((each) => each.methodAndPath)).toContain("DELETE /libraries/3");
  // Deleted from its own page, the admin is back at the list (D361 §2).
  expect(services.navigation.route()).toEqual({ screen: "libraries" });
});

/** A preview's library line in which the library "Everything" (id 5) gains count videos. */
function joinsEverything(count: number, isReaching: boolean): typeof nothingMoves {
  return {
    ...nothingMoves,
    gainsReach: isReaching,
    libraries: [
      { libraryId: 3, libraryName: "Films", losesCount: count, gainsCount: 0, gainsReach: false },
      {
        libraryId: 5,
        libraryName: "Everything",
        losesCount: 0,
        gainsCount: count,
        gainsReach: isReaching,
      },
    ],
  };
}

it("retiring a folder whose videos would go to another library says so in its one question, loudly where people gain reach, and Cancel sends nothing (D671 §6)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [200, { libraries: [films] }],
      "GET /nodes": [200, { nodes: [] }],
      "POST /libraries/3/roots/retire/preview": [200, joinsEverything(40, true)],
      "POST /libraries/3/roots/retire": [200, { tombstonedFileCount: 0, cancelledJobCount: 0 }],
    },
    heard,
  );
  mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
  const container = mounted.container;
  const retire = async (): Promise<void> => {
    await click(buttonNamed(container, "More for local: /media/films"));
    await click(buttonWithText(container, "Remove this folder from the library…"));
    await settleAnswers();
  };
  const retired = (): number =>
    heard.filter((each) => each.methodAndPath === "POST /libraries/3/roots/retire").length;
  await retire();
  const dialog = container.querySelector("dialog");
  expect(container.querySelectorAll("dialog")).toHaveLength(1);
  expect(dialog?.textContent).toContain("Remove this folder from the library?");
  expect(
    [...(dialog?.querySelectorAll("li") ?? [])].map((li) => [li.textContent, li.className]),
  ).toEqual([
    ["40 videos leave Films.", ""],
    [
      "40 videos join Everything, and everyone who has Everything can watch them.",
      "irreversible-words",
    ],
  ]);
  // A loud line makes the action the irreversible red; focus starts on Cancel (D538 §4).
  expect(dialog?.querySelector("[data-dangerous-action]")?.className).toBe("irreversible");
  expect(retired()).toBe(0);
  await click(buttonWithText(container, "Cancel"));
  expect(container.querySelector("dialog")).toBeNull();
  expect(retired()).toBe(0);
  await retire();
  await click(buttonWithText(container, "Remove the folder"));
  await settleAnswers();
  expect(retired()).toBe(1);
});

it("deleting a library whose videos would join another says so plainly, and goes ahead when asked (D671 §6)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /needs-attention": [200, { pages: {} }],
      "GET /filing-reports": [200, { reports: [] }],
      "GET /libraries": [
        [200, { libraries: [films] }],
        [200, { libraries: [] }],
      ],
      "GET /nodes": [200, { nodes: [] }],
      "POST /libraries/3/removal/preview": [200, leavesLibrary(3, "Films", 40)],
      "DELETE /libraries/3": [200, { tombstonedFileCount: 40, cancelledJobCount: 2 }],
    },
    heard,
  );
  mounted = await mount(withServices(<LibraryPage libraryId={3} />, services));
  const container = mounted.container;
  await click(buttonWithText(container, "Delete the library…"));
  await click(buttonWithText(container, "Delete it"));
  expect(heard.map((each) => each.methodAndPath)).not.toContain("DELETE /libraries/3");
  const dialog = container.querySelector("dialog");
  expect(dialog?.querySelector("li")?.textContent).toBe("40 videos leave Films.");
  // Nothing loud: said plainly and no louder.
  expect(dialog?.querySelector("[data-dangerous-action]")?.className).toBe("");
  await click(buttonWithText(container, "Go ahead"));
  expect(heard.map((each) => each.methodAndPath)).toContain("DELETE /libraries/3");
});

// Beneath the folder, on its library's page, never on System (D41, D832 §5).
it("the library's page says since when each folder and disk is offline", async () => {
  const offline = {
    ...films,
    roots: [
      {
        ...films.roots[0],
        offline: [
          { mountPath: "/media/films/disk1", offlineAtMs: 1_790_000_000_000 },
          { offlineAtMs: 1_790_000_000_000 },
        ],
      },
    ],
  };
  mounted = await mount(
    withServices(
      <LibraryPage libraryId={3} />,
      servedBy({
        "GET /needs-attention": [200, { pages: {} }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /libraries": [200, { libraries: [offline] }],
        "GET /nodes": [200, { nodes: [] }],
      }),
    ),
  );
  const text = mounted.container.textContent;
  expect(text).toContain("Offline since");
  expect(text).toContain("What was mounted at /media/films/disk1 is missing since");
});

it("the System page retires a machine once confirmed, and says nothing of what is offline (D231 §7, D832 §5)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /backups": noBackups,
      "GET /problem-reports": [200, { reports: [] }],
      "GET /system/resource-use": [200, { summaries: [], hours: [] }],
      "GET /config/unused": [200, { unusedSettings: [] }],
      "GET /system/discovery": noDiscovery,
      "GET /system/update": [200, { version: "dev", checkedAtMs: 0 }],
      "GET /system/network": [409, { error: { code: "conflict", message: "no network settings" } }],
      "GET /system": [
        [200, report],
        [200, { ...report, nodes: [] }],
      ],
      "POST /nodes/attic/retire": [200, { tombstonedFileCount: 3, cancelledJobCount: 1 }],
    },
    heard,
  );
  mounted = await mount(withServices(<System />, services));
  expect(mounted.container.textContent).not.toContain("ffline since");
  await click(buttonWithText(mounted.container, "This machine is gone for good…"));
  await click(buttonWithText(mounted.container, "Retire the machine"));
  expect(heard.filter((each) => each.methodAndPath.startsWith("POST"))).toEqual([
    { methodAndPath: "POST /nodes/attic/retire", body: undefined },
  ]);
  expect(mounted.container.textContent).not.toContain("Machine: attic");
});
