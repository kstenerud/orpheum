// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { attentionLine } from "./attention-lines.ts";
import type { AttentionItem } from "./attention-pages.ts";
import { i18n } from "./i18n.ts";

const gib = 2 ** 30;

/** A machine's disk too full to prepare videos, as its last status said it (D543). */
function diskFull(prepared?: NonNullable<AttentionItem["prepared"]>): AttentionItem {
  const item: AttentionItem = {
    kind: "diskFull",
    isProblem: true,
    problemBeganAtMs: 5000,
    nodeName: "attic",
  };
  return prepared === undefined ? item : { ...item, prepared };
}

describe("the router forwarding the internet to the home port (D593 §5)", () => {
  it("says no device counts as at home, and leads to Network", () => {
    const t = i18n.t.bind(i18n);
    const line = attentionLine(t, { kind: "homePortExposed", isProblem: true }, "en");
    expect(line?.text).toBe(
      "Your router forwards the internet to this server's home port, so no device counts as at home.",
    );
    expect(line?.to.screen).toBe("network");
  });
});

describe("an outside tool's requests for scans (D619 §6)", () => {
  it("names the tool's address, over its limit or naming folders in no library, on Libraries", () => {
    const t = i18n.t.bind(i18n);
    const limited = attentionLine(
      t,
      { kind: "scansLimited", isProblem: true, name: "192.0.2.7", problemBeganAtMs: 5000 },
      "en",
    );
    expect(limited?.text).toMatch(
      /^A program at 192\.0\.2\.7 asked for more scans than the server takes/u,
    );
    expect(limited?.to.screen).toBe("libraries");
    const unmatched = attentionLine(
      t,
      { kind: "scansUnmatched", isProblem: true, name: "192.0.2.7" },
      "en",
    );
    expect(unmatched?.text).toBe(
      "A program at 192.0.2.7 asked to scan folders that are in no library, 3 times in a row. " +
        "Check that it names the folders as the server's machine sees them.",
    );
    expect(unmatched?.to.screen).toBe("libraries");
  });
});

describe("a doctor's check that warns or fails (K15, D831 §5)", () => {
  it("says the check and what to do, never its detail, and leads to the check on System", () => {
    const t = i18n.t.bind(i18n);
    const finding = {
      check: "Disk space on node attic",
      verdict: "warn",
      sentence: "A disk on node attic is nearly full.",
      detail: "/srv/media/films is 97% full",
      action: "free some space on the disk",
    } as const;
    const line = attentionLine(t, { kind: "finding", isProblem: true, finding }, "en");
    expect(line?.text).toBe("Disk space on node attic: free some space on the disk");
    expect(line?.text).not.toContain("/srv");
    expect(line?.to).toEqual({ screen: "system", check: "disk-space-on-node-attic" });
    const unsaid = {
      check: finding.check,
      verdict: finding.verdict,
      sentence: finding.sentence,
      detail: finding.detail,
    };
    const bare = attentionLine(t, { kind: "finding", isProblem: true, finding: unsaid }, "en");
    expect(bare?.text).toBe("Disk space on node attic");
  });
});

describe("a backup old or its copy failed (D835 §3, K11, K15)", () => {
  it("says since when the newest backup was made, or that the copy failed without why, at Updates and backups' Backups part", () => {
    const t = i18n.t.bind(i18n);
    const old = attentionLine(
      t,
      { kind: "backupOld", isProblem: true, problemBeganAtMs: 1_790_000_000_000 },
      "en",
    );
    expect(old?.text).toMatch(/^The newest backup was made .+\. Backups may have stopped\.$/u);
    expect(old?.to).toEqual({ screen: "update", part: "backups" });
    const failed = attentionLine(t, { kind: "backupCopyFailed", isProblem: true }, "en");
    expect(failed?.text).toBe(
      "The last backup's copy could not be written to the backups folder. The backup itself was made.",
    );
    expect(failed?.to).toEqual({ screen: "update", part: "backups" });
  });
});

describe("Trakt down for the whole server", () => {
  it("says Trakt refuses this server's app once, on Settings", () => {
    const t = i18n.t.bind(i18n);
    const line = attentionLine(
      t,
      { kind: "traktAppRefused", isProblem: true, problemBeganAtMs: 5000 },
      "en",
    );
    expect(line?.text).toContain("Trakt refuses this server's app");
    expect(line?.text).toContain("until an update of Orpheum carries a new one");
    expect(line?.to.screen).toBe("settings");
  });

  it("says how far this server's clock is off Trakt's, in minutes, on Settings (D622, D836)", () => {
    const t = i18n.t.bind(i18n);
    const line = attentionLine(t, { kind: "traktClockApart", isProblem: true, count: 600 }, "en");
    expect(line?.text).toBe(
      "This server's clock is about 10 minutes off Trakt's. A play sent to Trakt late carries this server's time, so set its clock right.",
    );
    expect(line?.to.screen).toBe("settings");
  });

  it("says since when Trakt has not answered, on Settings", () => {
    const t = i18n.t.bind(i18n);
    const line = attentionLine(
      t,
      { kind: "traktNotAnswering", isProblem: true, problemBeganAtMs: 5000 },
      "en",
    );
    expect(line?.text).toMatch(
      /^Trakt has not answered since .+\. What people finish watching is sent/u,
    );
    expect(line?.to.screen).toBe("settings");
  });
});

describe("a machine's disk too full to prepare videos (D543)", () => {
  it("says the free space against the floor it keeps, or how full against its limit, on System", () => {
    const t = i18n.t.bind(i18n);
    const below = attentionLine(
      t,
      diskFull({
        usedBytes: gib,
        budgetBytes: 200 * gib,
        diskUsedPercent: 90,
        diskUsedLimitPercent: 95,
        diskAvailableBytes: 2 * gib,
        diskMinFreeBytes: 5 * gib,
      }),
      "en",
    );
    expect(below?.text).toBe(
      "attic's disk is too full to prepare videos: it has 2 GiB free and keeps at least 5 GiB free.",
    );
    expect(below?.to.screen).toBe("system");
    const past = attentionLine(
      t,
      diskFull({
        usedBytes: gib,
        budgetBytes: 200 * gib,
        diskUsedPercent: 97,
        diskUsedLimitPercent: 95,
        diskAvailableBytes: 50 * gib,
        diskMinFreeBytes: 5 * gib,
      }),
      "en",
    );
    expect(past?.text).toBe(
      "attic's disk is too full to prepare videos: it is 97% full, its limit 95%.",
    );
    expect(attentionLine(t, diskFull(), "en")?.text).toBe(
      "attic's disk is too full to prepare videos: it has not said how full it is.",
    );
  });
});
