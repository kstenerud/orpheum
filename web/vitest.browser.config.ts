// SPDX-License-Identifier: MPL-2.0

import { availableParallelism } from "node:os";

import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig, type ViteUserConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

import { chromiumArguments, firefoxUserPrefs, pagesAtOnce } from "./e2e/browsers.ts";
import { servedFolders } from "./e2e/served-folders.ts";
import { VitestTimings } from "./e2e/vitest-timings.ts";

/**
 * The browser-mode tests (*.browser.test.tsx): what only a real engine does (layout, a stylesheet,
 * WebRTC), in Chromium and Firefox on the pinned Playwright, with no server, each a component or a
 * module alone (the owner, 2026-10-18). The browser tier keeps what needs the server, the loader or
 * two clients. `make test-web-browser` runs them; vitest.config.ts runs every other test.
 */
/** Where a failure's screenshot goes, beside the browser tier's results and ignored by git. */
const attachmentsDir = "../.dev/browser-mode-results";

/**
 * What a frame kept by `keeper` (keepTheFrameFocused's source, e2e/frame-focus.ts) has after other
 * pages open: the blurs its focused field heard (one page opens while the field has the focus, then
 * the focus moves to its button: a kept frame's field hears the move alone), and the button's `:focus`
 * and `:focus-visible` and the clicks an Enter on it makes after a second page opens. The frame is in
 * a page of the command's own, opened last, as Firefox takes the focus only from the page opened
 * before the new one. The scripts are strings: this file is type-checked without the DOM.
 */
const focusAfterAPageOpens: BrowserCommand<[keeper: string]> = async ({ page }, keeper) => {
  const browser = page.context().browser();
  if (browser === null) {
    throw new Error("the test page has no browser to open another page in");
  }
  const own = await browser.newContext();
  const other = await browser.newContext();
  try {
    const tab = await own.newPage();
    await tab.setContent(
      `<iframe name="kept" srcdoc="<input id=field><button>focused</button>"></iframe>`,
    );
    const frame = tab.frame("kept");
    if (frame === null) {
      throw new Error("the command's page has no frame");
    }
    await frame.evaluate(`(${keeper})(window)`);
    await frame.evaluate(`{
      const count = (name) => {
        document.body.dataset[name] = String(Number(document.body.dataset[name] ?? 0) + 1);
      };
      document.querySelector("#field").addEventListener("blur", () => count("blurs"));
      document.querySelector("button").addEventListener("click", () => count("clicks"));
      window.focus();
      document.querySelector("#field").focus();
    }`);
    await other.newPage();
    await frame.evaluate(`document.querySelector("button").focus({ focusVisible: true })`);
    const blurs = await frame.evaluate<number>(`Number(document.body.dataset.blurs ?? 0)`);
    await other.newPage();
    const isFocused = await frame.evaluate<boolean>(`document.activeElement.matches(":focus")`);
    const isFocusShown = await frame.evaluate<boolean>(
      `document.activeElement.matches(":focus-visible")`,
    );
    await tab.keyboard.press("Enter");
    const clicks = await frame.evaluate<number>(`Number(document.body.dataset.clicks ?? 0)`);
    return { blurs, isFocused, isFocusShown, clicks };
  } finally {
    await other.close();
    await own.close();
  }
};

/**
 * Turns the mouse's wheel by deltaY over the middle of the test page's element matching selector, as
 * a hand does: a wheel event a test dispatches scrolls nothing, and only the browser decides which
 * scroll container a real one moves.
 */
const wheelOver: BrowserCommand<[selector: string, deltaY: number]> = async (
  { page, iframe },
  selector,
  deltaY,
) => {
  const box = await iframe.locator(selector).first().boundingBox();
  if (box === null) {
    throw new Error(`nothing drawn matches ${selector}`);
  }
  await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 100));
  await page.mouse.wheel(0, deltaY);
};

const config: ViteUserConfig = defineConfig({
  // The compiler the build runs (apps/web/vite.config.ts), so a test meets the code that ships.
  // Not over the tests' own files: it lifts a callback out of a component, and one written inside
  // a test's function would lose what it closes over there.
  plugins: [
    react({
      compiler: true,
      exclude: [/\/node_modules\//, /\.test\.tsx?$/, /\/test-[^/]*\.tsx?$/],
    }),
  ],
  // Vite's own deny list but for its "**/.git/**": revert-red's worktrees and check-pr's tree live
  // under .git/, where it refused every test file, so each browser-mode probe there failed before a
  // test ran and passed as red (2026-10-26). The repository's own .git keeps its objects and its
  // top-level files (config, index, HEAD) refused.
  // A failure's screenshot is written through the server too, and its folder is outside web/, the
  // workspace root Vite serves alone by default: every one was refused, on CI as here (2026-11-11).
  // A worktree's linked packages are served too (e2e/served-folders.ts).
  server: {
    fs: {
      allow: [...servedFolders(import.meta.dirname), attachmentsDir],
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/objects/**", "**/.git/*"],
    },
  },
  test: {
    include: ["{packages,apps}/*/src/**/*.browser.test.{ts,tsx}", "e2e/*.browser.test.ts"],
    // Each test file's frame keeps its focus while other pages open (e2e/frame-focus.ts), and has a
    // sessionStorage and a localStorage of its own, so what one file leaves or chooses holds no other
    // (e2e/frame-storage.ts).
    setupFiles: [
      "./e2e/frame-focus-setup.ts",
      "./e2e/frame-storage-setup.ts",
      // A tree a failed test left drawn is taken down before the next test (test-mounts.ts).
      "./apps/web/src/test-mounts.setup.ts",
    ],
    allowOnly: false,
    passWithNoTests: false,
    // The repository's test lock, taken however the run was started (e2e/test-lock.ts).
    globalSetup: ["./e2e/test-lock.ts"],
    // A walk presses keys through the browser one round trip at a time: 3 to 4 s alone, past 15 s on
    // a machine other gates load (test-weight.md §26). Its polls wait as long as it may need.
    testTimeout: 30_000,
    expect: { poll: { timeout: 10_000 } },
    // One page per two cores in each browser, not vitest's one per core but one (e2e/browsers.ts).
    maxWorkers: pagesAtOnce(availableParallelism()),
    fsModuleCache: true,
    // The list as it runs, and every test's and file's timings kept (e2e/vitest-timings.ts).
    reporters: ["default", new VitestTimings({ suite: "vitest-browser" })],
    attachmentsDir,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      commands: { focusAfterAPageOpens, wheelOver },
      // The browser tier's own launch options, so a page meets what it meets there.
      instances: [
        {
          browser: "chromium",
          provider: playwright({ launchOptions: { args: chromiumArguments } }),
        },
        { browser: "firefox", provider: playwright({ launchOptions: { firefoxUserPrefs } }) },
      ],
    },
  },
});

export default config;
