// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { attentionLine } from "./attention-lines.ts";
import type { FailedFile } from "./failed-files-read.ts";
import { FailedFiles } from "./failed-files.tsx";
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
  firstFailedAtMs: Date.UTC(2026, 10, 17, 8, 0),
  lastFailedAtMs: Date.UTC(2026, 10, 17, 9, 29),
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
  firstFailedAtMs: 0,
  lastFailedAtMs: 0,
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
          "PUT /failed-files/last-look": [200, { lastLookAtMs: 1 }],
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
    // Headed by the file's name; its id is only in what Copy gives (D832 §7).
    expect(first).toContain("a.mkv (new)");
    expect(first).not.toContain("File 7");
    expect(first).toContain("/m/a.mkv");
    expect(first).toContain("Playing (Making a film's chunks)");
    expect(first).toContain("3 times.");
    expect(first).toContain("First failed");
    expect(first).toContain("Orpheum v0.9.0.");
    expect(first).toContain("ffmpeg: /m/a.mkv: Invalid data found");
    expect(second).toContain("b.mkv");
    expect(second).not.toContain("(new)");
    expect(second).toContain("Scrub-bar pictures");
    expect(second).toContain("The time it failed was not kept.");
    expect(second).toContain("Once.");
    expect(second).toContain("The version was not kept.");
  });

  // A file that cannot be played, or scanned, comes before one whose pictures failed later (D832 §7).
  it("lists a play failure before a newer pictures one", async () => {
    mounted = await mountList([
      { ...pictures, lastFailedAtMs: Date.UTC(2026, 10, 30, 8, 0) },
      { ...played, isUnseen: false },
    ]);
    const [first, second] = rows(mounted);
    expect(first).toContain("a.mkv");
    expect(second).toContain("b.mkv");
  });

  // D583 §2: pictures that failed since the server keeps their time and version show both.
  it("shows the time and version a pictures failure kept, as any other row's", async () => {
    mounted = await mountList([
      {
        ...pictures,
        version: "v0.9.1",
        firstFailedAtMs: Date.UTC(2026, 10, 29, 8, 0),
        lastFailedAtMs: Date.UTC(2026, 10, 29, 9, 0),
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
    expect(asked(heard, "PUT /failed-files/last-look")).toBe(1);
  });

  it("tells the server nothing while every file listed is already looked at", async () => {
    const heard: Heard[] = [];
    mounted = await mountList([pictures], heard);
    await settleUntil(() => asked(heard, "GET /needs-attention") >= 1);
    expect(asked(heard, "PUT /failed-files/last-look")).toBe(0);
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

/** An FFmpeg's account of a file, as long as one runs: many lines, thousands of characters. */
const longError = Array.from(
  { length: 120 },
  (_, index) =>
    `[matroska @ 0x1] line ${String(index + 1)}: Invalid data found when processing input`,
).join("\n");

/** File 7's play, failed with the long error, its report holding it whole. */
const playedLong: FailedFile = {
  ...played,
  error: longError,
  report: `File 7: play (make_chunks) failed\nError: ${longError}`,
};

/** The button of that text, where the page draws one. */
function drawnButton(root: HTMLElement, text: string): HTMLElement {
  const button = buttonWithText(root, text);
  if (button === undefined) {
    throw new Error(`no button "${text}"`);
  }
  return button;
}

/** The dialog open on the page, where one is. */
function openDialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("dialog[open]");
}

/** Copies into writes, as a browser that allows the copy does. */
function copiesInto(writes: string[]): void {
  vi.stubGlobal("isSecureContext", true);
  vi.spyOn(globalThis.navigator.clipboard, "writeText").mockImplementation((text: string) =>
    Promise.resolve(void writes.push(text)),
  );
}

// The owner, 2026-11-30: "for problems we should just have a short summary per line and a button to
// pop up the details rather than fold a huge chunk of data out on the page."
describe("a file's error, summed up in its row and whole in a dialog", () => {
  it("shows the error's first line in its row, and no more of it", async () => {
    mounted = await mountList([playedLong]);
    const summary = mounted.container.querySelector(".failed-files__summary");
    expect(summary?.textContent).toBe(
      "[matroska @ 0x1] line 1: Invalid data found when processing input",
    );
    expect(mounted.container.textContent).not.toContain("line 2:");
    expect(openDialog()).toBeNull();
  });

  it("shows a short one-line error whole in its row, with no button for a dialog of the same line", async () => {
    mounted = await mountList([played, { ...played, fileId: 9, error: "x".repeat(201) }]);
    const rows = [...mounted.container.querySelectorAll<HTMLElement>(".failed-files__file")];
    const [short, long] = rows;
    if (short === undefined || long === undefined) {
      throw new Error("two rows expected");
    }
    expect(short.querySelector(".failed-files__summary--whole")?.textContent).toBe(played.error);
    expect(buttonWithText(short, "Show the whole error")).toBeUndefined();
    expect(buttonWithText(short, "Copy for the report")).toBeDefined();
    expect(long.querySelector(".failed-files__summary--whole")).toBeNull();
    expect(buttonWithText(long, "Show the whole error")).toBeDefined();
  });

  it("opens the whole error in a labelled dialog, focus on the error, and gives focus back to its button as it closes", async () => {
    mounted = await mountList([playedLong]);
    const show = drawnButton(mounted.container, "Show the whole error");
    expect(show.getAttribute("aria-haspopup")).toBe("dialog");
    show.focus();
    await click(show);
    const dialog = openDialog();
    expect(dialog?.getAttribute("aria-label")).toBe("a.mkv: the error");
    const error = dialog?.querySelector<HTMLElement>(".failed-files__error");
    expect(error?.textContent).toBe(longError);
    expect(error?.tagName).toBe("SECTION");
    expect(error?.getAttribute("aria-label")).toBe("The whole error");
    await settleUntil(() => document.activeElement === error);
    if (dialog === null) {
      throw new Error("no dialog");
    }
    await click(drawnButton(dialog, "Done"));
    expect(openDialog()).toBeNull();
    await settleUntil(() => document.activeElement === show);
  });

  it("copies the whole error for the report from its row and from its dialog", async () => {
    const writes: string[] = [];
    copiesInto(writes);
    mounted = await mountList([playedLong]);
    await click(drawnButton(mounted.container, "Copy for the report"));
    await click(drawnButton(mounted.container, "Show the whole error"));
    const dialog = openDialog();
    if (dialog === null) {
      throw new Error("no dialog");
    }
    await click(drawnButton(dialog, "Copy for the report"));
    expect(writes).toEqual([playedLong.report, playedLong.report]);
    expect(dialog.textContent).toContain("Copied.");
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
