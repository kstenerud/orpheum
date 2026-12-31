// SPDX-License-Identifier: MPL-2.0

/**
 * A failure the page meets reaches the core's log, not only the browser's console, which no one
 * reads on a phone (staging, 2026-10-14). The page uploads what it met every 30 s (D901 §3): each test
 * waits past one upload.
 */

import { expect } from "@playwright/test";

import { test } from "./browser-map.ts";
import { oneBrowserTag } from "./only-these-tests.ts";
import { serverUrl, signIn } from "./pages.ts";

/** How long a test waits for the page's upload: past one 30 s round (D901 §3). */
const uploadWithinMs = 45_000;

/** A test's whole time: its sign-in and its wait for the upload. */
const testWithinMs = 120_000;

test(
  "a failure the page meets is sent to the core, with the page's path",
  { tag: oneBrowserTag },
  async ({ page }) => {
    test.setTimeout(testWithinMs);
    await signIn(page);
    // The film page's own: Firefox also reports the home page's requests the navigation cut off.
    const sent = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        request.url().endsWith("/api/v1/client-log-archives") &&
        request.postData()?.includes('"page":"/play/999999"') === true,
      { timeout: uploadWithinMs },
    );
    // A film no library holds: the decision fails, and the page reports it.
    await page.goto(`${serverUrl()}/play/999999`);
    const body: unknown = (await sent).postDataJSON();
    expect(body).toMatchObject({
      entries: expect.arrayContaining([expect.objectContaining({ page: "/play/999999" })]),
    });
  },
);

// Nothing the page did not catch reached the server (D590 §2).
test(
  "a failure the page does not catch is sent to the core, an error thrown and a rejection alike",
  { tag: oneBrowserTag },
  async ({ page }) => {
    test.setTimeout(testWithinMs);
    await signIn(page);
    const sentWith = async (words: string): Promise<unknown> =>
      (
        await page.waitForRequest(
          (request) =>
            request.method() === "POST" &&
            request.url().endsWith("/api/v1/client-log-archives") &&
            request.postData()?.includes(words) === true,
          { timeout: uploadWithinMs },
        )
      ).postDataJSON();
    const thrown = sentWith("thrown and not caught");
    const rejected = sentWith("rejected and not handled");
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error("thrown and not caught");
      }, 0);
      void Promise.reject(new Error("rejected and not handled"));
    });
    expect(await thrown).toMatchObject({
      entries: expect.arrayContaining([
        expect.objectContaining({ message: "Error: thrown and not caught" }),
      ]),
    });
    expect(await rejected).toMatchObject({
      entries: expect.arrayContaining([
        expect.objectContaining({ message: "Error: rejected and not handled" }),
      ]),
    });
  },
);
