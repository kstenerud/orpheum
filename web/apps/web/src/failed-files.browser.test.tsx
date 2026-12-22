// SPDX-License-Identifier: MPL-2.0

/**
 * The files that failed as a real browser lays them out (failed-files.css): a row's error summed up in
 * one line however long FFmpeg's account of the file, so a remote's Down passes a row in a press (the
 * owner, 2026-11-30); and the whole error in a dialog, scrolled inside it, the dialog within the
 * screen.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import type { FailedFile } from "./failed-files-read.ts";
import { FailedFileList } from "./failed-files.tsx";
import { click, mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** File 7's play, which failed with a short error; changed below to fail with a long one. */
const played: FailedFile = {
  fileId: 7,
  path: "/m/a.mkv",
  what: "play",
  kind: "make_chunks",
  error: "ffmpeg: /m/a.mkv: Invalid data found",
  version: "v0.9.0",
  firstFailedAtMs: Date.UTC(2026, 10, 17, 8, 0),
  lastFailedAtMs: Date.UTC(2026, 10, 17, 9, 29),
  count: 1,
  isUnseen: false,
  report: "File 7: play (make_chunks) failed\nError: ffmpeg: path:1: Invalid data found",
};

/**
 * An FFmpeg's account of a file, as long as one runs: many lines, thousands of characters, the first
 * of them longer than a screen is wide.
 */
const longError = [
  `[matroska @ 0x1] ${"Invalid data found when processing input; ".repeat(60)}`,
  ...Array.from(
    { length: 120 },
    (_, index) =>
      `[matroska @ 0x1] line ${String(index + 1)}: Invalid data found when processing input`,
  ),
].join("\n");

describe("a file's error, as a browser lays it out", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("is one line high in its row however long, and scrolls inside its dialog within the screen", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      withServices(<FailedFileList files={[{ ...played, fileId: 8, error: longError }, played]} />),
    );
    const [long, short] = [
      ...mounted.container.querySelectorAll<HTMLElement>(".failed-files__summary"),
    ];
    if (long === undefined || short === undefined) {
      throw new Error("no summary drawn");
    }
    // The short error is one line: the height of a line; the long one's summary no higher.
    const line = short.clientHeight;
    expect(line).toBeGreaterThan(0);
    expect(long.clientHeight).toBe(line);
    expect(long.scrollWidth).toBeGreaterThan(long.clientWidth);
    const show = [...mounted.container.querySelectorAll("button")].find(
      (button) => button.textContent === "Show the whole error",
    );
    if (show === undefined) {
      throw new Error("no button to show the whole error");
    }
    await click(show);
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    const body = dialog?.querySelector<HTMLElement>(".modal-dialog__body");
    if (dialog === null || body === null || body === undefined) {
      throw new Error("no dialog drawn");
    }
    const box = dialog.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(dialog.querySelector("pre")?.textContent).toBe(longError);
    // Laid out whole, not one line of it wider than the dialog.
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth);
  });
});
