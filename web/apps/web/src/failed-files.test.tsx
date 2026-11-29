// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { attentionLine } from "./attention-lines.ts";
import { FailedFiles, type FailedFile } from "./failed-files.tsx";
import { i18n } from "./i18n.ts";
import { parseRoute, routeHref } from "./router.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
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

/** File 7's play, failed three times and not yet looked at, and file 8's pictures, which keep no time. */
const played: FailedFile = {
  fileId: 7,
  path: "/m/a.mkv",
  what: "play",
  kind: "make_chunks",
  error: "ffmpeg: /m/a.mkv: Invalid data found",
  version: "v0.9.0",
  firstAt: Date.UTC(2026, 10, 17, 8, 0),
  lastAt: Date.UTC(2026, 10, 17, 9, 29),
  count: 3,
  isUnseen: true,
  report: "File 7: play (make_chunks) failed\nError: ffmpeg: path:1: Invalid data found",
};
const pictures: FailedFile = {
  fileId: 8,
  path: "/m/b.mkv",
  what: "pictures",
  kind: "",
  error: "no frame",
  version: "",
  firstAt: 0,
  lastAt: 0,
  count: 1,
  isUnseen: false,
  report: "File 8: pictures failed\nError: no frame",
};

async function mountList(files: readonly FailedFile[], heard: Heard[] = []): Promise<Mounted> {
  return await mount(
    withServices(
      <FailedFiles />,
      servedBy(
        {
          "GET /failed-files": [200, { files }],
          "PUT /failed-files/looked-at": [200, { lookedAt: 1 }],
          "GET /needs-attention": [200, { pages: {} }],
        },
        heard,
      ),
    ),
  );
}

function rows(page: Mounted): string[] {
  return [...page.container.querySelectorAll(".failed-files__file")].map((row) => row.textContent);
}

function asked(heard: readonly Heard[], methodAndPath: string): number {
  return heard.filter((request) => request.methodAndPath === methodAndPath).length;
}

// D583: the admin's list of files that failed, each with what failed, when, how often and on which
// version; opening it is looking at it; each row copies the server's text for a report.
describe("the files that failed", () => {
  it("lists each file with what failed, when, how often and on which version, the new ones marked", async () => {
    mounted = await mountList([played, pictures]);
    const [first, second] = rows(mounted);
    expect(first).toContain("File 7 (new)");
    expect(first).toContain("/m/a.mkv");
    expect(first).toContain("Playing (Making a film's chunks)");
    expect(first).toContain("3 times.");
    expect(first).toContain("First failed");
    expect(first).toContain("Orpheum v0.9.0.");
    expect(first).toContain("ffmpeg: /m/a.mkv: Invalid data found");
    expect(second).toContain("File 8");
    expect(second).not.toContain("(new)");
    expect(second).toContain("Scrub-bar pictures");
    expect(second).toContain("The time it failed was not kept.");
    expect(second).toContain("Once.");
    expect(second).toContain("The version was not kept.");
  });

  // D583 §2: pictures that failed since the server keeps their time and version show both.
  it("shows the time and version a pictures failure kept, as any other row's", async () => {
    mounted = await mountList([
      {
        ...pictures,
        version: "v0.9.1",
        firstAt: Date.UTC(2026, 10, 29, 8, 0),
        lastAt: Date.UTC(2026, 10, 29, 9, 0),
      },
    ]);
    const [only] = rows(mounted);
    expect(only).toContain("Scrub-bar pictures");
    expect(only).toContain("Orpheum v0.9.1.");
    expect(only).not.toContain("The version was not kept.");
    expect(only).not.toContain("The time it failed was not kept.");
  });

  it("says so when no file has failed", async () => {
    mounted = await mountList([]);
    expect(mounted.container.textContent).toContain("No file has failed.");
  });

  it("tells the server the admin looked once a file is unseen, and reads what needs them again", async () => {
    const heard: Heard[] = [];
    mounted = await mountList([played, pictures], heard);
    await settleUntil(() => asked(heard, "GET /needs-attention") >= 2);
    expect(asked(heard, "PUT /failed-files/looked-at")).toBe(1);
  });

  it("tells the server nothing while every file listed is already looked at", async () => {
    const heard: Heard[] = [];
    mounted = await mountList([pictures], heard);
    await settleUntil(() => asked(heard, "GET /needs-attention") >= 1);
    expect(asked(heard, "PUT /failed-files/looked-at")).toBe(0);
  });

  it("copies the server's text for a report, which is not the row's own words", async () => {
    const writes: string[] = [];
    vi.stubGlobal("isSecureContext", true);
    vi.spyOn(globalThis.navigator.clipboard, "writeText").mockImplementation((text: string) =>
      Promise.resolve(void writes.push(text)),
    );
    mounted = await mountList([played]);
    await click(buttonWithText(mounted.container, "Copy for the report"));
    expect(writes).toEqual([played.report]);
    expect(mounted.container.textContent).toContain("Copied.");
  });

  it("shows the text to select when the browser refuses the copy", async () => {
    vi.stubGlobal("isSecureContext", false);
    mounted = await mountList([played]);
    const shown = mounted;
    await click(buttonWithText(shown.container, "Copy for the report"));
    await settleUntil(() => shown.container.textContent.includes("path:1"));
    expect(shown.container.textContent).toContain("Your browser did not allow the copy.");
  });
});

// D583 §2: what needs the admin says how many files failed since they last looked, and leads to the
// list, which has its own address.
describe("the line of files that failed", () => {
  it("counts them and leads to the list", () => {
    const t = i18n.getFixedT("en");
    expect(attentionLine(t, { kind: "failedFiles", isProblem: false, count: 3 }, "en")).toEqual({
      text: "3 files failed since you last looked.",
      to: { screen: "failed-files" },
    });
    expect(attentionLine(t, { kind: "failedFiles", isProblem: false, count: 1 }, "en")?.text).toBe(
      "1 file failed since you last looked.",
    );
    expect(routeHref({ screen: "failed-files" })).toBe("/failed-files");
    expect(parseRoute("/failed-files", "")).toEqual({ screen: "failed-files" });
  });
});
