// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { RestoreBackup, RestoreWait } from "./restore-backup.tsx";
import {
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleUntil,
  unanswered,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const backupsFolder = "/srv/orpheum/backups";
const backupName = "orpheum-backup-20261201T020000Z.tar.gz";

const places = {
  places: [
    {
      place: "backups",
      directory: backupsFolder,
      files: [{ name: backupName, sizeBytes: 2_500_000, madeAtMs: 1_796_000_000_000 }],
    },
  ],
};

/** The check's answer: a backup this server made, sealed or not, restarting by itself or not. */
function checked(
  shape: { readonly isSealed?: boolean; readonly isRestartedBySelf?: boolean } = {},
): Record<string, unknown> {
  return {
    checkId: "check-1",
    isDatabaseOnly: false,
    madeBy: "This server, by itself",
    name: backupName,
    needsKeysPassword: shape.isSealed === true,
    restartsBySelf: shape.isRestartedBySelf !== false,
    schemaVersion: 1,
    sizeBytes: 2_500_000,
    summary: {},
  };
}

/** The answers the restore reads before Use this backup, the check's and Restore's given. */
function answers(more: Record<string, unknown>): Record<string, unknown> {
  return {
    "GET /backups/files": [200, places],
    "GET /me": [200, { id: 1, name: "admin", role: "admin", isAdmin: true, rights: [] }],
    "GET /system/update": [200, { installRoute: "docker" }],
    "DELETE /backups/restore/check/check-1": [204, null],
    ...more,
  };
}

/** The restore mounted, the backup marked in the picker and Use this backup pressed. */
async function pressUseOnTheBackup(
  served: Record<string, unknown>,
  heard: Heard[],
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <RestoreBackup onClose={() => undefined} />,
      servedBy(answers(served) as never, heard),
    ),
  );
  const body = document.body;
  await settleUntil(() => body.querySelector(`[data-row-key="${backupName}"]`) !== null);
  await click(body.querySelector(`[data-row-key="${backupName}"]`));
  await click(body.querySelector(".file-picker__use"));
  return body;
}

const posted = (heard: readonly Heard[], path: string): Heard[] =>
  heard.filter((each) => each.methodAndPath === `POST ${path}`);

/** The question's password input named name. */
const passwordNamed = (body: HTMLElement, name: string): HTMLInputElement | null =>
  body.querySelector<HTMLInputElement>(`input[name="${name}"]`);

/** The invalidRequest refusal of a field at location. */
function refusedAt(location: string): readonly [number, unknown] {
  return [
    422,
    {
      error: {
        code: "invalidRequest",
        message: "a note for developers",
        detail: { problems: [{ location, message: "wrong" }] },
      },
    },
  ];
}

describe("a restore from the web (file-picker.md §9.1)", () => {
  it("says a wrong password at its field and keeps the question, what was typed in it", async () => {
    const heard: Heard[] = [];
    const body = await pressUseOnTheBackup(
      {
        "POST /backups/restore/check": [200, checked()],
        "POST /backups/restore": refusedAt("body.ownPassword"),
      },
      heard,
    );
    await settleUntil(() => buttonWithText(body, "Restore") !== undefined);
    await enter(passwordNamed(body, "password"), "not-it");
    await click(buttonWithText(body, "Restore"));
    await settleUntil(() => body.textContent.includes("That isn't your password"));
    expect(posted(heard, "/backups/restore")).toHaveLength(1);
    expect(buttonWithText(body, "Restore")).toBeDefined();
    expect(passwordNamed(body, "password")?.value).toBe("not-it");
  });

  it("refuses a sealed backup with no backups password unless the tick is set", async () => {
    const heard: Heard[] = [];
    const body = await pressUseOnTheBackup(
      {
        "POST /backups/restore/check": [200, checked({ isSealed: true })],
        "POST /backups/restore": [202, { restoreId: "restore-1" }],
        "GET /health": [200, { status: "ok" }],
      },
      heard,
    );
    await settleUntil(() => passwordNamed(body, "backups-password") !== null);
    await enter(passwordNamed(body, "password"), "mine");
    await click(buttonWithText(body, "Restore"));
    expect(posted(heard, "/backups/restore")).toEqual([]);
    expect(body.textContent).toContain("Type the backups password");
    const tick = [...body.querySelectorAll("label")].find((label) =>
      label.textContent.includes("without"),
    );
    await click(tick?.querySelector("input"));
    await click(buttonWithText(body, "Restore"));
    expect(posted(heard, "/backups/restore").map((each) => each.body)).toEqual([
      { checkId: "check-1", ownPassword: "mine", withoutKeys: true },
    ]);
  });

  it("stops reading the backup at Cancel, back in the picker", async () => {
    const heard: Heard[] = [];
    const body = await pressUseOnTheBackup({ "POST /backups/restore/check": [unanswered] }, heard);
    await settleUntil(() => body.textContent.includes("Reading the backup…"));
    await click(buttonWithText(body, "Cancel"));
    const [check] = posted(heard, "/backups/restore/check");
    expect(check?.signal?.aborted).toBe(true);
    expect(body.textContent).not.toContain("Reading the backup…");
    expect(body.querySelector(".file-picker__use")).not.toBeNull();
  });

  it("says, where nothing starts the server again, that it must be started by hand", async () => {
    const body = await pressUseOnTheBackup(
      { "POST /backups/restore/check": [200, checked({ isRestartedBySelf: false })] },
      [],
    );
    await settleUntil(() => buttonWithText(body, "Restore") !== undefined);
    expect(body.textContent).toContain(
      "Nothing starts this server again by itself: once it stops, start it again by hand to finish the restore.",
    );
  });
});

describe("the wait after Restore (file-picker.md §9.3)", () => {
  async function waitWith(status: string, isRestartedBySelf = true): Promise<HTMLElement> {
    mounted = await mount(
      withServices(
        <RestoreWait restoreId="restore-1" isRestartedBySelf={isRestartedBySelf} />,
        servedBy({
          "GET /health": [200, { status: "ok", restore: { restoreId: "restore-1", status } }],
        } as never),
      ),
    );
    return document.body;
  }

  it("says the backup's server came back, and offers Sign in", async () => {
    const body = await waitWith("restored");
    await settleUntil(() => buttonWithText(body, "Sign in") !== undefined);
    expect(body.textContent).toContain("The backup is restored");
  });

  it("says the server came back as it was, and offers Sign in", async () => {
    const body = await waitWith("notRestored");
    await settleUntil(() => buttonWithText(body, "Sign in") !== undefined);
    expect(body.textContent).toContain("the backup was not restored");
  });

  it("says the server waits to be started, and offers no Sign in yet", async () => {
    const body = await waitWith("waitingForAStart");
    await settleUntil(() => body.textContent.includes("Start it again by hand"));
    expect(buttonWithText(body, "Sign in")).toBeUndefined();
  });

  it("says, before /health answers, that the server must be started by hand where nothing starts it", async () => {
    mounted = await mount(
      withServices(
        <RestoreWait restoreId="restore-1" isRestartedBySelf={false} />,
        servedBy({ "GET /health": [unanswered] } as never),
      ),
    );
    expect(document.body.textContent).toContain("start it again by hand to finish the restore");
  });
});
