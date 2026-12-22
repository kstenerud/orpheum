// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { SystemBackups } from "./system-backups.tsx";
import {
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const made = {
  name: "backup-20261003T120000Z.tar.gz",
  sizeBytes: 2_500_000,
  madeAtMs: 1_790_000_000_000,
};

it("asks for a backup now, the key only when asked, and lists the backup once made (D242 §5, D243 §11)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /backups": [
        [200, { directory: "/srv/orpheum/backups", backups: [] }],
        [200, { directory: "/srv/orpheum/backups", backups: [made] }],
      ],
      "POST /backups": [202, { includesKey: false }],
    },
    heard,
  );
  mounted = await mount(withServices(<SystemBackups />, services));
  const container = mounted.container;
  expect(container.textContent).toContain("There is no backup yet.");
  expect(container.textContent).toContain("/srv/orpheum/backups");
  await click(buttonWithText(container, "Back up now"));
  expect(heard.filter((each) => each.methodAndPath === "POST /backups")).toEqual([]);
  await click(buttonWithText(container, "Create backup"));
  expect(heard.filter((each) => each.methodAndPath === "POST /backups")).toEqual([
    { methodAndPath: "POST /backups", body: { includesKey: false } },
  ]);
  expect(container.querySelector("dialog")).toBeNull();
  expect(container.textContent).toContain("A backup is on its way");
  expect(container.textContent).toContain("backup-20261003T120000Z.tar.gz, 2.5 MB");
});

it("puts Back up now in the heading's row and folds the list of backups, closed (ui-audit-2026-11-04.md §3)", async () => {
  const services = servedBy({
    "GET /backups": [200, { directory: "/srv/orpheum/backups", backups: [made] }],
  });
  mounted = await mount(withServices(<SystemBackups />, services));
  const container = mounted.container;
  const row = container.querySelector("#system-backups")?.parentElement;
  expect(row?.contains(buttonWithText(container, "Back up now") ?? null)).toBe(true);
  expect(row?.querySelector("p, label")).toBeNull();
  // The key's checkbox is not on the page: it is in the dialog the button opens (2026-11-04).
  expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  expect(container.querySelector("dialog")).toBeNull();
  await click(buttonWithText(container, "Back up now"));
  const dialog = container.querySelector("dialog");
  expect(dialog?.querySelector('input[type="checkbox"]')).not.toBeNull();
  expect(buttonWithText(dialog as HTMLElement, "Create backup")).toBeDefined();
  const fold = container.querySelector("details");
  expect(fold?.open).toBe(false);
  expect(fold?.querySelector("summary")?.textContent).toBe("The backups kept (1)");
  expect(fold?.textContent).toContain("backup-20261003T120000Z.tar.gz");
});

it("warns what a backup with the key holds, and says why one was refused", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "GET /backups": [200, { directory: "/srv/orpheum/backups", backups: [] }],
      "POST /backups": refusal(409, "conflict"),
    },
    heard,
  );
  mounted = await mount(withServices(<SystemBackups />, services));
  const container = mounted.container;
  await click(buttonWithText(container, "Back up now"));
  await click(container.querySelector('dialog input[type="checkbox"]'));
  expect(container.textContent).toContain("Whoever has a backup with the key");
  await click(buttonWithText(container, "Create backup"));
  expect(heard.filter((each) => each.methodAndPath === "POST /backups")).toEqual([
    { methodAndPath: "POST /backups", body: { includesKey: true } },
  ]);
  expect(container.querySelector('dialog [role="alert"]')?.textContent ?? "").not.toBe("");
});

it("says each backup is also copied, with the keys, to the folder beside the compose file, only when it is (D595 §8)", async () => {
  const services = servedBy({
    "GET /backups": [
      200,
      { directory: "/srv/orpheum/backups", copiesDirectory: "/backups", backups: [made] },
    ],
  });
  mounted = await mount(withServices(<SystemBackups />, services));
  const container = mounted.container;
  expect(container.textContent).toContain(
    "A copy of each backup, with the server's keys, is also written to the backups folder beside the compose file (inside the server it is /backups). Keep that folder as private as the PC.",
  );
  expect(container.querySelector(".status-line--problem")).toBeNull();
});

it("says nothing of a copies folder when there is none", async () => {
  const services = servedBy({
    "GET /backups": [200, { directory: "/srv/orpheum/backups", backups: [made] }],
  });
  mounted = await mount(withServices(<SystemBackups />, services));
  expect(mounted.container.textContent).not.toContain("compose file");
  expect(mounted.container.querySelector(".status-line--problem")).toBeNull();
});

it("warns first that the last copy could not be written, with why, and that the backup was made (D595 §8)", async () => {
  const services = servedBy({
    "GET /backups": [
      200,
      {
        directory: "/srv/orpheum/backups",
        copiesDirectory: "/backups",
        lastCopyFailure: "open /backups: permission denied",
        backups: [made],
      },
    ],
  });
  mounted = await mount(withServices(<SystemBackups />, services));
  const container = mounted.container;
  const warning = container.querySelector(".status-line--problem");
  expect(warning?.textContent).toContain(
    "The last copy could not be written to the backups folder: open /backups: permission denied. The backup itself was made.",
  );
  // A failure from before, a polite status, not an alert; and ahead of the section's other lines.
  expect(warning?.getAttribute("role")).toBeNull();
  const where = [...container.querySelectorAll("p")].find((each) =>
    each.textContent.startsWith("Backups are kept in"),
  );
  expect(
    warning !== null &&
      where !== undefined &&
      Boolean(warning.compareDocumentPosition(where) & Node.DOCUMENT_POSITION_FOLLOWING),
  ).toBe(true);
});
