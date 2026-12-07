// SPDX-License-Identifier: MPL-2.0

/**
 * A mouse's wheel over the file browser's rows, in a real browser: it scrolls Choose's list under
 * its bar, and the page under Browse's. The list was a scroll container holding the wheel
 * (`overscroll-behavior: contain`) with nothing of its own to scroll, so a wheel over a row moved
 * nothing, and only one over the scroll bar beside it did (the owner, 2026-12-07).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, expect, it } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

import { ChooseOpener } from "./file-browser-choose.tsx";
import { FileBrowser, type FileRow } from "./file-browser.tsx";
import { mount, servedBy, settleAnswers, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

declare module "vitest/browser" {
  interface BrowserCommands {
    wheelOver: (selector: string, deltaY: number) => Promise<void>;
  }
}

const folders = Array.from({ length: 80 }, (_, index) => `folder ${String(index)}`);

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The element matching selector, which the test drew. */
function drawn(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`nothing matches ${selector}`);
  }
  return found;
}

it("scrolls Choose's list under its bar by a wheel over a row", async () => {
  await page.viewport(1280, 800);
  mounted = await mount(
    withServices(
      <main>
        <ChooseOpener
          opener="Pick…"
          heading="Pick a folder"
          places={[{ nodeName: "nas", path: "/tank/media" }]}
          onChoose={() => undefined}
        />
      </main>,
      servedBy({
        "GET /nodes/nas/folders": [[200, { path: "/tank/media", state: "readable", folders }]],
      }),
    ),
  );
  await userEvent.click(page.getByRole("button", { name: "Pick…" }));
  await settleAnswers();
  const barTop = drawn(".file-browser__bar").getBoundingClientRect().top;
  await commands.wheelOver(".file-browser__row", 300);
  await expect.poll(() => drawn(".file-browser__shown").scrollTop).toBeGreaterThan(0);
  expect(drawn(".file-browser__bar").getBoundingClientRect().top).toBe(barTop);
});

it("scrolls the page by a wheel over a row of Browse", async () => {
  await page.viewport(1280, 800);
  const rows: FileRow[] = folders.map((name) => ({
    key: name,
    kind: "folder",
    name,
    onOpen: () => undefined,
  }));
  mounted = await mount(
    withServices(
      <main>
        <FileBrowser
          use="browse"
          crumbs={[{ key: "here", name: "Films", onOpen: () => undefined }]}
          listLabel="Films"
          shown={{
            kind: "listed",
            groups: [{ key: "here", rows }],
            empty: { kind: "empty", text: "No folders" },
          }}
        />
      </main>,
      servedBy({}),
    ),
  );
  await commands.wheelOver(".file-browser__row", 300);
  await expect.poll(() => window.scrollY).toBeGreaterThan(0);
});
