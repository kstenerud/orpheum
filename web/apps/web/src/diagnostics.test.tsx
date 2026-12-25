// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it, vi } from "vitest";

import { Diagnostics } from "./diagnostics.tsx";
import { IsAdminContext } from "./is-admin.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const details = "Orpheum v0.4.0 (go1.26.1)\nMachines: 1\nChecks: 1 warns";

/** Diagnostics' reads: one check warning, no problem report, no unexplained failure, one machine. */
function served(isDeveloper: boolean): Answers {
  return {
    "GET /client-settings": [200, isDeveloper ? { shouldShowDeveloperPages: true } : {}],
    "GET /system": [
      200,
      {
        server: {
          build: {
            name: "v0.4.0",
            version: "v0.4.0",
            commit: "0f6c5cc1",
            hasUncommittedChanges: false,
          },
          host: { platform: "linux/amd64", kernel: "6.12.107" },
          goVersion: "go1.26.1",
          startedAtMs: 1_790_000_000_000,
          isMultipathTcpOn: false,
        },
        findings: [
          { check: "database", verdict: "ok", sentence: "The database is up to date." },
          { check: "disk space", verdict: "warn", sentence: "A disk is nearly full." },
        ],
        nodes: [
          {
            name: "attic",
            connection: "connected",
            isConnected: true,
            isServersBuild: true,
            uid: 1000,
            gid: 1000,
            confinement: [],
            disks: [],
            devices: [],
            stuck: [],
          },
        ],
      },
    ],
    "GET /diagnostics": [200, { sections: { problemReports: { reports: [] } } }],
    "GET /unknown-failures": [
      200,
      { madeAtMs: 1_790_000_000_000, version: "v0.4.0", startId: "start 1", kinds: [] },
    ],
    "GET /diagnostics/details": [200, { text: details }],
  };
}

async function mountIndex(isDeveloper = false): Promise<Mounted> {
  return await mount(
    withServices(
      <IsAdminContext value={true}>
        <Diagnostics />
      </IsAdminContext>,
      servedBy(served(isDeveloper)),
    ),
  );
}

/** The index's rows: each page's name, where it leads, and its one-line summary. */
function rowsOf(page: Mounted): readonly (readonly (string | null | undefined)[])[] {
  return [...page.container.querySelectorAll(".diagnostics__index > li")].map((row) => [
    row.querySelector("a")?.textContent,
    row.querySelector("a")?.getAttribute("href"),
    row.querySelector("p")?.textContent,
  ]);
}

it("is an index of its pages, each with its one-line summary (K60)", async () => {
  mounted = await mountIndex();
  const shown = mounted;
  await settleUntil(() => shown.container.textContent.includes("1 check needs a look"));
  expect(rowsOf(shown)).toEqual([
    ["Checks", "/diagnostics/checks", "1 check needs a look"],
    ["Activity", "/jobs", "The work the server does: what runs, what waits and what failed."],
    ["Problem reports", "/diagnostics/problem-reports", "No reports"],
    ["Unexplained failures", "/diagnostics/unexplained-failures", "None"],
    [
      "Resource use",
      "/diagnostics/resource-use",
      "What the server and each machine used of their computers, over the last day.",
    ],
    ["This machine", "/system", "The server and 1 machine"],
    ["Debug tools", "/diagnostics/debug-tools", "This device's debug tools, for finding a fault."],
  ]);
});

it("lists the UI gallery while the developer's pages are shown (K60)", async () => {
  mounted = await mountIndex(true);
  const shown = mounted;
  await settleUntil(() => rowsOf(shown).length === 8);
  expect(rowsOf(shown).at(-1)?.slice(0, 2)).toEqual(["UI gallery", "/ui-gallery"]);
});

it("copies the details, the shareable report of now, with its main button (K61)", async () => {
  const writes: string[] = [];
  vi.stubGlobal("isSecureContext", true);
  vi.spyOn(globalThis.navigator.clipboard, "writeText").mockImplementation((text: string) =>
    Promise.resolve(void writes.push(text)),
  );
  mounted = await mountIndex();
  const shown = mounted;
  await settleUntil(
    () => buttonWithText(shown.container, "Copy details")?.hasAttribute("disabled") === false,
  );
  await click(buttonWithText(shown.container, "Copy details"));
  expect(writes).toEqual([details]);
  expect(shown.container.textContent).toContain("Copied. Paste it where you report the problem.");
});

it("shows the details to select where the browser refuses the copy (K61)", async () => {
  vi.stubGlobal("isSecureContext", false);
  mounted = await mountIndex();
  const shown = mounted;
  await settleUntil(
    () => buttonWithText(shown.container, "Copy details")?.hasAttribute("disabled") === false,
  );
  await click(buttonWithText(shown.container, "Copy details"));
  await settleUntil(() => shown.container.querySelector("textarea") !== null);
  expect(shown.container.querySelector("textarea")?.value).toBe(details);
});
