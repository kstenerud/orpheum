// SPDX-License-Identifier: MPL-2.0

/**
 * The dialogs that ask before a dangerous action, in a real browser: their safe choice first in the
 * row and where focus arrives as they open (D421), decided by the mark on the dangerous one.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { JSX } from "react";
import { describe, expect, it } from "vitest";

import { ConfirmDialog } from "./confirm-button.tsx";
import { beforeArrivalMark, dangerousMark, pageOwnArrivalIn } from "./focus-navigation.ts";
import { RepointDialog } from "./repoint-root.tsx";
import { ListedPageRow } from "./listed-page.tsx";
import { buttonWithText, click, mount, servedBy, settleAnswers } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** A dry run of a repoint that would move two files and refuses nothing. */
const cleanReport = {
  livePlaceCount: 2,
  removedPlaceCount: 0,
  examples: [],
  roots: [],
  libraries: [],
  isCrossNode: false,
  targetState: "readable",
  targetFolders: [],
  conflictCount: 0,
  conflictExamples: [],
  lookAlikeCount: 0,
  refusals: [],
};

/** The choices of the open dialog's row, by what they say, its Close apart. */
function choicesShown(): (string | null)[] {
  return [...document.querySelectorAll("dialog[open] button")]
    .filter((button) => button.closest("[data-dialog-close]") === null)
    .map((button) => button.textContent);
}

/** Waits a frame, past the dialog's first look for its arrival. */
async function aFrame(): Promise<void> {
  // eslint-disable-next-line no-restricted-syntax -- proves focus is still there a frame later
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

describe("a dialog asking before a dangerous action (D421)", () => {
  it("asks with Cancel first and focused, its action marked, no arrival written by hand (D538 §4)", async () => {
    const mounted = await mount(
      withServices(
        <ConfirmDialog
          question="Retire this folder?"
          consequence="It is never scanned again."
          confirmLabel="Retire the folder"
          onConfirm={() => undefined}
          onClose={() => undefined}
        />,
      ),
    );
    expect(choicesShown()).toEqual(["Cancel", "Retire the folder"]);
    await expect.poll(() => document.activeElement?.textContent).toBe("Cancel");
    await aFrame();
    expect(document.activeElement?.textContent).toBe("Cancel");
    expect(document.querySelector("dialog [data-focus-start]")).toBeNull();
    mounted.unmount();
  });

  it("asks where a folder moved with Keep it where it is before the move, and focused", async () => {
    const mounted = await mount(
      withServices(
        <RepointDialog
          from={{ nodeName: "devnas", path: "/media/films" }}
          hosts={[]}
          places={[{ nodeName: "attic", path: "/films" }]}
          onRepoint={() => undefined}
          onClose={() => undefined}
        />,
        servedBy({ "POST /repoints/preview": [[200, cleanReport]] }),
      ),
    );
    await expect.poll(() => document.activeElement?.textContent).toBe("Keep it where it is");
    await aFrame();
    expect(document.activeElement?.textContent).toBe("Keep it where it is");
    expect(choicesShown()).not.toContain("Use the new place");
    await click(buttonWithText(document.body, "Check what moves"));
    await settleAnswers();
    // The dry run refusing nothing, the dialog is the confirm (D822 §6): its abort, then its action.
    expect(document.querySelector("dialog[open]")?.getAttribute("role")).toBe("alertdialog");
    expect(choicesShown()).toEqual(["Keep it where it is", "Use the new place"]);
    await expect.poll(() => document.activeElement?.textContent).toBe("Keep it where it is");
    mounted.unmount();
  });
});

describe("a page that marks no arrival (D733)", () => {
  /** Where focus would arrive in the page drawn alone, by what the control says. */
  async function arrivalOf(page: JSX.Element): Promise<string | null | undefined> {
    const mounted = await mount(page);
    const main = mounted.container.querySelector("main");
    const arrival = main === null ? undefined : pageOwnArrivalIn(main)?.textContent;
    mounted.unmount();
    return arrival;
  }

  const wayUp = (
    <nav {...beforeArrivalMark}>
      <a href="/up">Up</a>
    </nav>
  );
  const erase = (
    <button type="button" {...dangerousMark}>
      Erase
    </button>
  );

  it("takes focus past a dangerous action and past the way up, on its first control after them", async () => {
    const page = (
      <main>
        {wayUp}
        {erase}
        <button type="button">Rename</button>
      </main>
    );
    expect(await arrivalOf(page)).toBe("Rename");
  });

  it("takes focus on the way up before a dangerous action, and on the action where it has nothing else", async () => {
    const underTheWayUp = (
      <main>
        {wayUp}
        {erase}
      </main>
    );
    expect(await arrivalOf(underTheWayUp)).toBe("Up");
    expect(await arrivalOf(<main>{erase}</main>)).toBe("Erase");
  });

  it("marks a list's Sign out row a dangerous action, so focus arrives on what stands with it (D838 K70)", async () => {
    const page = withServices(
      <main>
        <ul>
          <ListedPageRow name="Sign out" does={{ onChoose: () => undefined, isDangerous: true }} />
          <ListedPageRow name="About" does={{ onChoose: () => undefined }} />
        </ul>
      </main>,
    );
    expect(await arrivalOf(page)).toContain("About");
    const mounted = await mount(page);

    const signOut = buttonWithText(mounted.container, "Sign out");
    expect(signOut?.closest("[data-dangerous-action]")).toBe(signOut);
    mounted.unmount();
  });
});
