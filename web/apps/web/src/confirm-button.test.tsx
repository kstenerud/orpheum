// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { ConfirmDialog } from "./confirm-button.tsx";
import { dangerousActionAttribute } from "./focus-navigation.ts";
import { mount, type Mounted } from "./test-dom.tsx";

/*
 * The confirm is one component (the owner, 2026-12-24: "confirm destructive action. It has one
 * normal button that aborts the operation, and one red button that confirms the operation"; "Make
 * all destructive confirm dialogs the same component, and have a test for that"). This file holds
 * its shape; dangerous-actions.test.ts holds that no other part draws one.
 */

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The open confirm's foot buttons, as what each says, whether it is red and whether it is marked. */
function footOf(): { text: string; isRed: boolean; isMarkedDangerous: boolean }[] {
  const dialog = document.querySelector<HTMLElement>("dialog");
  expect(dialog?.getAttribute("role")).toBe("alertdialog");
  return [...(dialog?.querySelectorAll(".modal-dialog__foot button") ?? [])].map((button) => ({
    text: button.textContent,
    isRed: button.className.split(" ").includes("irreversible"),
    isMarkedDangerous: button.hasAttribute(dangerousActionAttribute),
  }));
}

/** Mounts a confirm with the words of a deletion, harmless or not, and an optional abort's words. */
async function mountConfirm(extra: { isHarmless?: boolean; cancelLabel?: string }): Promise<void> {
  mounted = await mount(
    <ConfirmDialog
      question="Delete the library?"
      consequence="Its films leave the app."
      confirmLabel="Delete it"
      {...extra}
      onConfirm={() => undefined}
      onClose={() => undefined}
    />,
  );
}

describe("a confirm has one plain button that aborts and one red button that confirms", () => {
  it("draws Cancel, plain and first, then its action, red and marked a dangerous action, and nothing else", async () => {
    await mountConfirm({});
    expect(footOf()).toEqual([
      { text: "Cancel", isRed: false, isMarkedDangerous: false },
      { text: "Delete it", isRed: true, isMarkedDangerous: true },
    ]);
  });

  it("keeps the same two buttons where the abort has its own words", async () => {
    await mountConfirm({ cancelLabel: "Keep watching" });
    expect(footOf()).toEqual([
      { text: "Keep watching", isRed: false, isMarkedDangerous: false },
      { text: "Delete it", isRed: true, isMarkedDangerous: true },
    ]);
  });

  it("draws a harmless action plain, still second and still marked, so focus starts on Cancel", async () => {
    await mountConfirm({ isHarmless: true });
    expect(footOf()).toEqual([
      { text: "Cancel", isRed: false, isMarkedDangerous: false },
      { text: "Delete it", isRed: false, isMarkedDangerous: true },
    ]);
  });
});
