// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { SignIn } from "./sign-in.tsx";
import {
  buttonWithText,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const setupCode = "ABCD-EFGH";
const backupName = "orpheum-backup-20261201T020000Z.tar.gz";

const places = {
  places: [{ place: "backups", directory: "/srv/orpheum/backups" }],
  backupEndings: [".tar.gz", ".sqlite"],
};

/** The backups folder, as the server lists it for the restore's picker. */
const backupsListed = {
  path: "/srv/orpheum/backups",
  state: "readable",
  folders: [],
  files: [backupName],
  hiddenCount: 0,
  linkCount: 0,
  unreadableNameCount: 0,
  unlistedFileCount: 0,
  isFilesCut: false,
};

/** The check's answer: a backup this server made, not sealed, restarting by itself. */
const checked = {
  checkId: "check-1",
  isDatabaseOnly: false,
  isCertificateNewWithoutKeys: false,
  isReachChanged: false,
  madeBy: "This server, by itself",
  mayLockOutFromAway: false,
  name: backupName,
  path: `/srv/orpheum/backups/${backupName}`,
  madeAtMs: 1_796_000_000_000,
  needsKeysPassword: false,
  restartsBySelf: true,
  restoredAddress: "",
  schemaVersion: 1,
  sizeBytes: 2_500_000,
  summary: {},
};

/** A new server's first page, the setup code typed and Restore from a backup… pressed. */
async function pressRestoreWithTheCode(
  answers: Answers,
  heard: Heard[] = [],
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <SignIn />,
      servedBy({ "GET /setup": [200, { isRequired: true }], ...answers }, heard),
    ),
  );
  const body = document.body;
  await enter(body.querySelector('input[name="setupCode"]'), setupCode);
  await click(buttonWithText(body, "Restore from a backup…"));
  return body;
}

/** The question, after the backup is marked in the picker and Use this backup pressed. */
async function askAboutTheBackup(answers: Answers, heard: Heard[]): Promise<HTMLElement> {
  const body = await pressRestoreWithTheCode(
    {
      "POST /setup/backups/places": [200, places],
      "POST /setup/backups/folder": [200, backupsListed],
      "POST /setup/backups/check": [200, checked],
      "POST /setup/backups/cancel": [204, null],
      ...answers,
    },
    heard,
  );
  await settleUntil(() => body.querySelector(`[data-row-key="${backupName}"]`) !== null);
  await click(body.querySelector(`[data-row-key="${backupName}"]`));
  await click(body.querySelector(".file-picker__use"));
  await settleUntil(() => buttonWithText(body, "Restore") !== undefined);
  return body;
}

const bodiesPosted = (heard: readonly Heard[], path: string): unknown[] =>
  heard.filter((each) => each.methodAndPath === `POST ${path}`).map((each) => each.body);

describe("a new server restored from a backup on its first page (file-picker.md §9.4)", () => {
  it("says a wrong setup code at its field, and opens no picker", async () => {
    const body = await pressRestoreWithTheCode({
      "POST /setup/backups/places": refusal(403, "forbidden"),
    });
    const code = body.querySelector('input[name="setupCode"]');
    const line = body.querySelector('[role="alert"]');
    expect(line?.textContent).toContain("That setup code is wrong");
    expect(code?.getAttribute("aria-invalid")).toBe("true");
    expect(code?.getAttribute("aria-describedby")).toBe(line?.id);
    expect(body.querySelector(".file-picker__use")).toBeNull();
  });

  it("asks nothing with the code empty, and says so at its field", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(<SignIn />, servedBy({ "GET /setup": [200, { isRequired: true }] }, heard)),
    );
    await click(buttonWithText(document.body, "Restore from a backup…"));
    expect(bodiesPosted(heard, "/setup/backups/places")).toEqual([]);
    const code = document.body.querySelector('input[name="setupCode"]');
    expect(code?.getAttribute("aria-invalid")).toBe("true");
  });

  it("says too many tries plainly", async () => {
    const body = await pressRestoreWithTheCode({
      "POST /setup/backups/places": refusal(429, "rateLimited"),
    });
    expect(body.querySelector('[role="alert"]')?.textContent).toContain("Too many");
  });

  it("says, where the server already has an account, to go back and sign in", async () => {
    const body = await pressRestoreWithTheCode({
      "POST /setup/backups/places": refusal(409, "conflict"),
    });
    expect(body.querySelector('[role="alert"]')?.textContent).toContain(
      "This server already has an admin. Go back and sign in.",
    );
  });

  it("asks the setup's calls with the code in each body, and no own password", async () => {
    const heard: Heard[] = [];
    const body = await askAboutTheBackup(
      {
        "POST /setup/backups/restore": [202, { restoreId: "restore-1" }],
        "GET /health": [200, { status: "ok" }],
      },
      heard,
    );
    expect(body.querySelector('.restore-question__fields input[type="password"]')).toBeNull();
    await click(buttonWithText(body, "Restore"));
    await settleUntil(() => bodiesPosted(heard, "/setup/backups/restore").length > 0);
    expect(bodiesPosted(heard, "/setup/backups/places")[0]).toEqual({ setupCode });
    expect(bodiesPosted(heard, "/setup/backups/folder")[0]).toEqual({
      setupCode,
      path: "/srv/orpheum/backups",
    });
    expect(bodiesPosted(heard, "/setup/backups/check")).toEqual([
      { setupCode, path: `/srv/orpheum/backups/${backupName}` },
    ]);
    expect(bodiesPosted(heard, "/setup/backups/restore")).toEqual([
      { setupCode, checkId: "check-1" },
    ]);
    expect(heard.some((each) => each.methodAndPath.includes("/backups/restore/check"))).toBe(false);
  });

  it("says, where an account was made meanwhile, that it can't be restored from here", async () => {
    const body = await askAboutTheBackup(
      { "POST /setup/backups/restore": refusal(409, "conflict") },
      [],
    );
    await click(buttonWithText(body, "Restore"));
    await settleUntil(() => body.textContent.includes("already has an account"));
    expect(body.textContent).toContain("Go back and sign in");
  });
});
