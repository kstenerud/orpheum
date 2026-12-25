// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { focusStartAttribute } from "./focus-navigation.ts";
import {
  buttonWithText,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  settleUntil,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { UpdateBackups } from "./update-backups.tsx";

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

const listed = {
  directory: "/srv/orpheum/backups",
  backups: [made],
  lastBackupAtMs: made.madeAtMs,
};
const none = { directory: "/srv/orpheum/backups", backups: [] };

/** Nothing needs the admin. */
const nothingNeeded = {
  rootCount: 0,
  diskCount: 0,
  waitingRootCount: 0,
  unreadCount: 0,
  matchCount: 0,
  seriesReadWronglyCount: 0,
  filmsWithoutSoundCount: 0,
  unknownFailureAlertCount: 0,
};

/** A backup setting as the server lists it. */
function backupSetting(key: string, value: number): Record<string, unknown> {
  return {
    key,
    kind: "integer",
    description: "",
    value,
    startingValue: value,
    isModified: false,
    isImportant: false,
    section: "backups",
    setAtMs: 0,
    minimum: 1,
    maximum: 10_000,
  };
}

/** The answers the Backups part reads, the backups' given. */
function answers(
  backups: readonly (readonly [number, unknown])[],
  attention: unknown = nothingNeeded,
): Record<string, unknown> {
  return {
    "GET /backups": backups,
    "GET /needs-attention": [200, attention],
    "GET /config": [
      200,
      {
        settings: [
          backupSetting("backupsKeptWeekly", 8),
          backupSetting("backupEveryHours", 1),
          backupSetting("backupAgeWarningHours", 168),
          backupSetting("timeZone", 0),
        ],
      },
    ],
  };
}

async function mountBackups(
  served: Record<string, unknown>,
  heard: Heard[] = [],
  isArrival = false,
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(<UpdateBackups isArrival={isArrival} />, servedBy(served as never, heard)),
  );
  const container = mounted.container;
  await settleUntil(() => buttonWithText(container, "Back up now") !== undefined);
  return container;
}

const posted = (heard: readonly Heard[]): Heard[] =>
  heard.filter((each) => each.methodAndPath === "POST /backups");

it("starts a backup at once without the keys at Back up now, and lists it once made (D242 §5, D835 §4)", async () => {
  const heard: Heard[] = [];
  const container = await mountBackups(
    {
      ...answers([
        [200, none],
        [200, listed],
      ]),
      "POST /backups": [202, { includesKey: false }],
    },
    heard,
  );
  expect(container.textContent).toContain("There is no backup yet.");
  expect(container.textContent).toContain("/srv/orpheum/backups");
  expect(posted(heard)).toEqual([]);
  await click(buttonWithText(container, "Back up now"));
  expect(container.querySelector("dialog")).toBeNull();
  expect(posted(heard)).toEqual([{ methodAndPath: "POST /backups", body: { includesKey: false } }]);
  await settleUntil(() => container.textContent.includes("backup-20261003T120000Z.tar.gz, 2.5 MB"));
  expect(container.textContent).toContain("A backup is on its way: Activity shows it");
  expect(container.textContent).toContain("The newest backup was made ");
});

it("puts Back up now in the heading's row, the settings of how often and how many in the part, and folds the list, closed (K47)", async () => {
  const container = await mountBackups(answers([[200, listed]]));
  const heading = [...container.querySelectorAll("h2")].find(
    (each) => each.textContent === "Backups",
  );
  const header = heading?.parentElement;
  expect(header?.contains(buttonWithText(container, "Back up now") ?? null)).toBe(true);
  await settleUntil(() => container.textContent.includes("Back up every"));
  // How often, how old the newest may get beside it, then a kept count; nothing else of Settings.
  const text = container.textContent;
  expect(text.indexOf("Back up every")).toBeLessThan(text.indexOf("Warn when the last backup"));
  expect(text.indexOf("Warn when the last backup")).toBeLessThan(text.indexOf("Weekly backups"));
  expect(text.indexOf("Back up every")).toBeGreaterThan(text.indexOf("as often as the setting"));
  expect(container.textContent).not.toContain("Time zone");
  expect(container.textContent).toContain("Backups stay on this server.");
  expect(container.textContent).not.toContain("same disk");
  const fold = container.querySelector("details");
  expect(fold?.open).toBe(false);
  expect(fold?.querySelector("summary")?.textContent).toBe("The backups kept (1)");
  expect(fold?.textContent).toContain("backup-20261003T120000Z.tar.gz");
});

it("makes the backup with the server's keys behind Move to another machine, its warning first, and says why one was refused", async () => {
  const heard: Heard[] = [];
  const container = await mountBackups(
    { ...answers([[200, none]]), "POST /backups": refusal(409, "conflict") },
    heard,
  );
  expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  await click(buttonWithText(container, "Move to another machine"));
  const dialog = container.querySelector("dialog");
  expect(dialog?.textContent).toContain("Whoever has a backup with the keys");
  expect(posted(heard)).toEqual([]);
  await click(buttonWithText(dialog as HTMLElement, "Create backup"));
  expect(posted(heard)).toEqual([{ methodAndPath: "POST /backups", body: { includesKey: true } }]);
  expect(container.querySelector('dialog [role="alert"]')?.textContent ?? "").not.toBe("");
});

it("says each backup is also copied, without the keys, to the folder beside the compose file, only when it is (D595 §8, D861 §4)", async () => {
  const container = await mountBackups(
    answers([[200, { ...listed, copiesDirectory: "/backups", isKeysPasswordSet: false }]]),
  );
  expect(container.textContent).toContain(
    "A copy of each backup, without the server's keys, is also written to the backups folder beside the compose file (inside the server it is /backups). Keep that folder as private as the PC.",
  );
  expect(container.querySelector(".status-line--problem")).toBeNull();
});

it("says the keys are not copied until an admin chooses their password, and chooses it there (D861 §4)", async () => {
  const heard: Heard[] = [];
  const copied = { ...listed, copiesDirectory: "/backups" };
  const container = await mountBackups(
    {
      ...answers([
        [200, { ...copied, isKeysPasswordSet: false }],
        [200, { ...copied, isKeysPasswordSet: true }],
      ]),
      "PUT /backups/keys-password": [204, undefined],
    },
    heard,
  );
  const notCopied = container.querySelector(".needs-fixing");
  expect(notCopied?.textContent).toContain("The server's keys are not copied yet");
  const field = container.querySelector<HTMLInputElement>('input[autocomplete="new-password"]');
  expect(field).not.toBeNull();
  await enter(field, "a long keys password");
  await submit(field?.closest("form"));
  expect(heard.filter((each) => each.methodAndPath === "PUT /backups/keys-password")).toEqual([
    {
      methodAndPath: "PUT /backups/keys-password",
      body: { password: "a long keys password" },
    },
  ]);
  await settleUntil(() => buttonWithText(container, "Change password") !== undefined);
  expect(container.textContent).toContain(
    "The server's keys are copied beside the backups, locked with the password you chose.",
  );
  expect(container.querySelector(".needs-fixing")).toBeNull();
  expect(field?.value).toBe("");
});

it("asks no keys' password where there is no copies folder (D861 §4)", async () => {
  const container = await mountBackups(answers([[200, { ...listed, isKeysPasswordSet: false }]]));
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(container.textContent).not.toContain("keys are not copied");
});

it("says nothing of a copies folder when there is none", async () => {
  const container = await mountBackups(answers([[200, listed]]));
  expect(container.textContent).not.toContain("compose file");
  expect(container.querySelector(".status-line--problem")).toBeNull();
});

it("warns first that the last copy could not be written, with why, and that the backup was made (D595 §8)", async () => {
  const container = await mountBackups(
    answers([
      [
        200,
        {
          ...listed,
          copiesDirectory: "/backups",
          lastCopyFailure: "open /backups: permission denied",
        },
      ],
    ]),
  );
  const warning = container.querySelector(".status-line--problem");
  expect(warning?.textContent).toContain(
    "The last copy could not be written to the backups folder: open /backups: permission denied. The backup itself was made.",
  );
  // A failure from before, a polite status, not an alert; and ahead of the part's other lines.
  expect(warning?.getAttribute("role")).toBeNull();
  const where = [...container.querySelectorAll("p")].find((each) =>
    each.textContent.startsWith("The newest backup was made"),
  );
  expect(
    warning !== null &&
      where !== undefined &&
      Boolean(warning.compareDocumentPosition(where) & Node.DOCUMENT_POSITION_FOLLOWING),
  ).toBe(true);
});

it("says the newest backup is old, needing fixing, where the server says so (backupOld, D835 §3)", async () => {
  const old = {
    ...nothingNeeded,
    pages: {
      update: {
        itemCount: 1,
        items: [{ kind: "backupOld", isProblem: true, problemBeganAtMs: made.madeAtMs }],
      },
    },
  };
  const container = await mountBackups(answers([[200, listed]], old));
  await settleUntil(() => container.querySelector(".needs-fixing") !== null);
  expect(container.querySelector(".needs-fixing")?.textContent).toContain(
    "longer ago than the server expects",
  );
  expect(container.querySelector(".needs-fixing")?.textContent).toContain(
    "Activity says why a backup failed.",
  );
});

it("says the newest backup's time without a warning while it is not old", async () => {
  const container = await mountBackups(answers([[200, listed]]));
  expect(container.textContent).toContain("The newest backup was made ");
  expect(container.querySelector(".needs-fixing")).toBeNull();
});

it("has focus arrive on Back up now where the address names the Backups part, and nowhere else (K11)", async () => {
  const arriving = await mountBackups(answers([[200, listed]]), [], true);
  expect(buttonWithText(arriving, "Back up now")?.getAttribute(focusStartAttribute)).toBe(
    "arrival",
  );
  mounted?.unmount();
  const passing = await mountBackups(answers([[200, listed]]));
  expect(passing.querySelector(`[${focusStartAttribute}]`)).toBeNull();
});
