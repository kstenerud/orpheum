// SPDX-License-Identifier: MPL-2.0

/**
 * A failure the page meets reaches the core's log, not only the browser's console, which no one
 * reads on a phone (staging, 2026-10-14). The page keeps what it met in the browser's storage and
 * uploads it every 30 s (D901 §3): each test sees its entry wait there, the upload taken, and the
 * entry gone. The page's clock is Playwright's, run forward past the 30 s at once, so a test waits
 * for the upload's real request and answer, not for the round. The upload's body is not read off the request: a keyed POST is sent as a copy kept
 * for its resend (D891 §3), whose body the browser does not show to the test.
 */

import { expect, type Page } from "@playwright/test";

import { test } from "./browser-map.ts";
import { oneBrowserTag } from "./only-these-tests.ts";
import { serverUrl, signIn } from "./pages.ts";

/** The page's round between uploads (D901 §3; log-archive.ts uploadEveryMs). */
const uploadEveryMs = 30_000;

/** The entries waiting in the page's storage for the next upload (D901 §3). */
async function entriesWaiting(page: Page): Promise<unknown[]> {
  return await page.evaluate((): unknown[] => {
    const stored: unknown = JSON.parse(
      localStorage.getItem("orpheum.log.entriesWaiting") ?? "null",
    );
    const entries: unknown =
      typeof stored === "object" && stored !== null ? Reflect.get(stored, "entries") : undefined;
    return Array.isArray(entries) ? Array.from(entries, (entry: unknown): unknown => entry) : [];
  });
}

/** The page's next upload of its waiting entries, its clock run forward a round to it: its answer. */
async function uploadTaken(page: Page): Promise<number> {
  const answer = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/v1/client-log-archives"),
  );
  await page.clock.fastForward(uploadEveryMs);
  return (await answer).status();
}

test(
  "a failure the page meets is sent to the core, with the page's path",
  { tag: oneBrowserTag },
  async ({ page }) => {
    await page.clock.install();
    await signIn(page);
    // A film no library holds: the decision fails, and the page reports it.
    await page.goto(`${serverUrl()}/play/999999`);
    const ofThisPage = expect.arrayContaining([expect.objectContaining({ page: "/play/999999" })]);
    await expect.poll(async () => await entriesWaiting(page)).toEqual(ofThisPage);
    expect(await uploadTaken(page)).toBe(204);
    await expect.poll(async () => await entriesWaiting(page)).not.toEqual(ofThisPage);
  },
);

// Nothing the page did not catch reached the server (D590 §2).
test(
  "a failure the page does not catch is sent to the core, an error thrown and a rejection alike",
  { tag: oneBrowserTag },
  async ({ page }) => {
    await page.clock.install();
    await signIn(page);
    await page.evaluate(() => {
      // A microtask, not a timer: the page's clock is Playwright's, which keeps what its timers throw.
      queueMicrotask(() => {
        throw new Error("thrown and not caught");
      });
      void Promise.reject(new Error("rejected and not handled"));
    });
    const bothMet = expect.arrayContaining([
      expect.objectContaining({ message: "Error: thrown and not caught" }),
      expect.objectContaining({ message: "Error: rejected and not handled" }),
    ]);
    await expect.poll(async () => await entriesWaiting(page)).toEqual(bothMet);
    expect(await uploadTaken(page)).toBe(204);
    await expect.poll(async () => await entriesWaiting(page)).not.toEqual(bothMet);
  },
);
