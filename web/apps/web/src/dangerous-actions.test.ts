// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

/** Every source file of the app, as text, tests left out, by its path. */
// Untyped at the call: vitest keeps no cached transform of a file holding "import.meta.glob(", whose
// matches change as files come and go (2026-10-26; glob-cache.test.ts).
const sources: Record<string, string> = import.meta.glob(
  ["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

/**
 * Every dangerous action of the web client (ui.md rule 8, the owner, 2026-11-22: "All dangerous
 * actions bring up a confirmation dialog, and the confirmation defaults to not doing it"): what
 * deletes, removes, revokes, ends, discards, resets, signs out, stops a running job, or otherwise
 * cannot be undone or loses someone's work, by the file that draws it and its confirm's action. Each
 * acts only from the confirm (confirm-button.tsx), whose focus starts on Cancel; confirmed-actions
 * .test.tsx and the parts' own tests press them. A new confirm joins this list, so the audit stays
 * whole.
 */
const dangerousActions: readonly (readonly [file: string, confirmKey: string])[] = [
  ["./app-shell.tsx", "nav.signOut"],
  // A cast's end, a guest's by link and the receiver's (D822). A person's is a question of Local
  // devices', its words data (local-devices-words.ts), drawn through the confirm's ConfirmDialog
  // (local-device-details.tsx, D875 §5).
  ["./cast-dialog.tsx", "cast.stop"],
  ["./cast-end-button.tsx", "cast.endConfirm"],
  ["./change-confirm.tsx", "libraries.changeConfirm"],
  ["./client-failed.tsx", "nav.signOut"],
  ["./invitations-section.tsx", "people.withdrawConfirm"],
  ["./jobs.tsx", "jobs.cancelConfirm"],
  ["./library-manage.tsx", "libraries.deleteConfirm"],
  ["./library-manage.tsx", "libraries.diskGoneConfirm"],
  ["./library-manage.tsx", "libraries.retireRootConfirm"],
  ["./loader-at-loader-origin.tsx", "loader.households.forgetConfirm"],
  ["./navigation-television.tsx", "nav.leave"],
  ["./network.tsx", "system.network.awayOffConfirm"],
  ["./node-unconfined.tsx", "system.unconfined.allowConfirm"],
  ["./now-playing-close.tsx", "cast.stop"],
  ["./now-playing-close.tsx", "nowPlaying.stopConfirm"],
  ["./own-relay.tsx", "system.ownRelay.unpairConfirm"],
  ["./repoint-root.tsx", "libraries.repointConfirm"],
  // A report sent to the project cannot be taken back (D920).
  ["./report-send.tsx", "reportSend.confirm"],
  ["./rescan-action.tsx", "libraries.rescanConfirm"],
  ["./restore-question.tsx", "restore.restore"],
  ["./roles-section.tsx", "roles.deleteConfirm"],
  ["./server-settings.tsx", "settings.useDefault"],
  ["./settings-advanced.tsx", "settings.wallConfirm"],
  ["./settings-keys.tsx", "settings.removeConfirm"],
  ["./settings-unread.tsx", "settings.unread.confirm"],
  ["./stop-casting-here.tsx", "cast.stopHere"],
  ["./system-discovery.tsx", "system.discovery.leaveConfirm"],
  ["./system-network.tsx", "system.network.restartConfirm"],
  ["./system-problem-reports.tsx", "system.problemReports.deleteConfirm"],
  ["./system-rekey.tsx", "system.discovery.rekey.confirm"],
  ["./system-problem-reports.tsx", "system.problemReports.soundOffset.applyConfirm"],
  ["./library-root-states.tsx", "libraries.waitingRemoveConfirm"],
  ["./filing-report.tsx", "filingReport.deleteConfirm"],
  ["./system.tsx", "system.retireNodeConfirm"],
  ["./title.tsx", "title.retireFileConfirm"],
  ["./together-host-elsewhere.tsx", "watchTogether.hostHere"],
  ["./together-join.tsx", "together.leaveAndJoin"],
  ["./together-people.tsx", "watchTogether.ejectConfirm"],
  ["./together-people.tsx", "watchTogether.withdrawConfirm"],
  ["./together-seat.tsx", "nav.signOut"],
  ["./together-seat.tsx", "together.moveHere"],
  ["./trakt-card.tsx", "trakt.unlink"],
  ["./user.tsx", "people.newLinkConfirm"],
  ["./user.tsx", "person.cancelResetLinkConfirm"],
  ["./user.tsx", "person.newResetLinkConfirm"],
  ["./user.tsx", "person.removeConfirm"],
  ["./user.tsx", "person.renewResetLinkConfirm"],
  ["./user.tsx", "person.revokeOwnLinkConfirm"],
  ["./watch-together.tsx", "watchTogether.endConfirm"],
  ["./watched-mark.tsx", "watched.unwatchLinkedConfirm"],
  ["./your-devices.tsx", "devices.removeConfirm"],
  ["./your-devices.tsx", "devices.signOutElsewhereConfirm"],
];

/** The gallery's confirms, which only show the part. */
const galleryFiles = new Set(["./ui-gallery.tsx", "./ui-gallery-overlays.tsx"]);

/** A dangerous action's mark (focus-navigation.ts's dangerousMark, an ActionPill's isDangerous). */
const dangerousMarkIn = /\b(dangerousMark|isDangerous)\b/;

/** A source's code without its comments, so a rule is read from what runs alone. */
function codeOf(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/[^\n]*/gm, "$1");
}

/** Two confirms in order: by file, then by their action's words. */
function byFileThenLabel(
  [file, label]: readonly [string, string],
  [otherFile, otherLabel]: readonly [string, string],
): number {
  const byFile = file.localeCompare(otherFile);
  return byFile === 0 ? label.localeCompare(otherLabel) : byFile;
}

/** Each confirm the sources hold, as [file, its action's words' key]. */
function confirmsInSources(): (readonly [string, string])[] {
  const found: (readonly [string, string])[] = [];
  for (const [file, text] of Object.entries(sources)) {
    if (galleryFiles.has(file)) {
      continue;
    }
    for (const match of text.matchAll(/confirmLabel=\{t\("([^"]+)"/g)) {
      found.push([file, match[1] ?? ""]);
    }
  }
  return found.sort(byFileThenLabel);
}

describe("every dangerous action asks first, in the one confirm (ui.md rule 8, D538 §4)", () => {
  it("draws each dangerous action listed, and no other, through the confirm", () => {
    expect(confirmsInSources()).toEqual([...dangerousActions].sort(byFileThenLabel));
  });

  it("draws the irreversible red only in the confirm, so a red action is always one that asks", () => {
    const red = Object.entries(sources)
      .filter(([, text]) => /"irreversible(-outline|-words)?"/.test(text))
      .map(([file]) => file);
    expect(red).toEqual(["./confirm-button.tsx"]);
  });

  // The owner, 2026-12-24: "Make all destructive confirm dialogs the same component, and have a test
  // for that." A confirm made by hand is caught by what it must reach for: the Dialog's confirm, or
  // a dangerous action's mark in a dialog.
  it("asks with the Dialog's confirm only in the confirm", () => {
    const asking = Object.entries(sources)
      .filter(([file]) => file !== "./modal-dialog.tsx")
      .filter(([, text]) => /\bisConfirm\b/.test(codeOf(text)))
      .map(([file]) => file);
    expect(asking).toEqual(["./confirm-button.tsx"]);
  });

  it("marks a dangerous action in a dialog only in the confirm", () => {
    const marking = Object.entries(sources)
      .filter(([file]) => !galleryFiles.has(file))
      .filter(([, text]) => /<ModalDialog\b/.test(text) && dangerousMarkIn.test(codeOf(text)))
      .map(([file]) => file);
    expect(marking).toEqual(["./confirm-button.tsx"]);
  });

  it("draws an alert dialog outside the confirm only as a notice, with no dangerous action", () => {
    const alerts = Object.entries(sources).filter(([, text]) =>
      codeOf(text).includes('role="alertdialog"'),
    );
    expect(alerts.length).toBeGreaterThan(0);
    expect(
      alerts.filter(([, text]) => dangerousMarkIn.test(codeOf(text))).map(([file]) => file),
    ).toEqual([]);
  });

  it("names Cancel as a confirm's safe choice, no Keep it left", () => {
    const confirm = sources["./confirm-button.tsx"] ?? "";
    expect(confirm).toContain('t("dialog.cancel")');
    expect(confirm).toContain("isConfirm");
    expect(Object.values(sources).some((text) => text.includes("common.keepIt"))).toBe(false);
  });
});
