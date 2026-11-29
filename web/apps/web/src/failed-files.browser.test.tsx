// SPDX-License-Identifier: MPL-2.0

/**
 * The files that failed as a real browser lays them out (failed-files.css, folded-text.css): a row's
 * error folded to its first four lines, with a button that shows it whole, so a remote's Down passes
 * a row in a press or two however long FFmpeg's account of the file (the walk of VQ440 on the test
 * Fire TV); and a short error whole, with no button.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { FailedFileList, type FailedFile } from "./failed-files.tsx";
import { click, mount, type Mounted } from "./test-dom.tsx";

/** File 7's play, which failed with a short error; changed below to fail with a long one. */
const played: FailedFile = {
  fileId: 7,
  path: "/m/a.mkv",
  what: "play",
  kind: "make_chunks",
  error: "ffmpeg: /m/a.mkv: Invalid data found",
  version: "v0.9.0",
  firstAt: Date.UTC(2026, 10, 17, 8, 0),
  lastAt: Date.UTC(2026, 10, 17, 9, 29),
  count: 1,
  isUnseen: false,
  report: "File 7: play (make_chunks) failed\nError: ffmpeg: path:1: Invalid data found",
};

/** An FFmpeg's account of a file, as long as one runs: many lines, thousands of characters. */
const longError = Array.from(
  { length: 120 },
  (_, index) =>
    `[matroska @ 0x1] line ${String(index + 1)}: Invalid data found when processing input`,
).join("\n");

describe("a file's error, as a browser lays it out", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("is folded to its first four lines, and its button shows it whole", async () => {
    await page.viewport(1280, 800);
    mounted = await mount(
      <FailedFileList files={[{ ...played, fileId: 8, error: longError }, played]} />,
    );
    const [long, short] = [
      ...mounted.container.querySelectorAll<HTMLElement>(".failed-files__error"),
    ];
    const longText = long?.querySelector("pre");
    const shortText = short?.querySelector("pre");
    const more = long?.querySelector("button");
    if (!(
      longText instanceof HTMLElement &&
      shortText instanceof HTMLElement &&
      more instanceof HTMLElement
    )) {
      throw new Error("no error drawn, or no button to show the whole of the long one");
    }
    // The short error is one line, laid out whole: the height of a line.
    const line = shortText.clientHeight;
    expect(line).toBeGreaterThan(0);
    expect(shortText.parentElement?.querySelector("button")).toBeNull();
    const folded = longText.clientHeight;
    expect(folded).toBeGreaterThan(line * 3.5);
    expect(folded).toBeLessThan(line * 4.5);
    expect(longText.scrollHeight).toBeGreaterThan(folded);
    await click(more);
    await expect.poll(() => longText.clientHeight).toBeGreaterThan(line * 100);
    expect(more.getAttribute("aria-expanded")).toBe("true");
  });
});
