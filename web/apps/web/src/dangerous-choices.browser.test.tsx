// SPDX-License-Identifier: MPL-2.0

/**
 * The dialogs that ask before a dangerous action, in a real browser: their safe choice first in the
 * row and where focus arrives as they open (D421), decided by the mark on the dangerous one.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { useState, type JSX } from "react";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { ConfirmDialog } from "./confirm-button.tsx";
import { usePickerHosts } from "./file-picker-hosts.ts";
import type { PickerHost } from "./file-picker-state.ts";
import { beforeArrivalMark, dangerousMark, pageOwnArrivalIn } from "./focus-navigation.ts";
import { RepointDialog } from "./repoint-root.tsx";
import { ListedPageRow } from "./listed-page.tsx";
import { buttonWithText, mount, servedBy, type Answer } from "./test-dom.tsx";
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
  likeness: { knownCount: 0, matchCount: 0, missingNames: [], extraCount: 0, isComplete: true },
  refusals: [],
};

/** The node attic, holding /films, as the file picker's hosts (usePickerHosts). */
function AtticHosted(props: {
  readonly children: (hosts: readonly PickerHost[]) => JSX.Element;
}): JSX.Element {
  const [nodes] = useState(() => [
    {
      name: "attic",
      isConnected: true,
      rootPaths: ["/films"],
      roots: [{ path: "/films", isOpen: true, isSystem: false }],
    },
  ]);
  return props.children(usePickerHosts(nodes, { isListingFiles: false }));
}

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

/** The folders the picker lists on attic: /films holding the folder that moved and one beside it. */
function atticListing(query: URLSearchParams): Answer {
  const path = query.get("path") ?? "";
  return [200, { path, state: "readable", folders: path === "/films" ? ["new", "old"] : [] }];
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

  it("asks where a folder moved over the picker with Cancel before the move, and focused", async () => {
    const mounted = await mount(
      withServices(
        <AtticHosted>
          {(hosts) => (
            <RepointDialog
              from={{ nodeName: "attic", path: "/films/old" }}
              hosts={hosts}
              onRepoint={() => undefined}
              onClose={() => undefined}
            />
          )}
        </AtticHosted>,
        servedBy({
          "GET /nodes/attic/folders": atticListing,
          "GET /nodes/attic/folders/likeness": [200, cleanReport.likeness],
          "POST /repoints/preview": [200, cleanReport],
        }),
      ),
    );
    // The picker opens at once (file-picker.md §5): no question before the folder is chosen.
    await expect.poll(() => document.querySelector(".file-picker__use")).not.toBeNull();
    expect(choicesShown()).not.toContain("Use the new place");
    // Use at the folder that moved closes with nothing asked (D887 §5): go to the one beside it.
    const up = document.querySelector('.file-picker__up [role="button"]');
    if (!(up instanceof HTMLElement)) {
      throw new Error("no way up");
    }
    await userEvent.click(up);
    await expect.poll(() => document.querySelector('[data-row-key="new"]')).not.toBeNull();
    const sibling = document.querySelector('[data-row-key="new"]');
    if (!(sibling instanceof HTMLElement)) {
      throw new Error("no folder new");
    }
    await userEvent.click(sibling);
    await expect.poll(() => document.querySelector('[data-row-key="new"]')).toBeNull();
    const use = document.querySelector(".file-picker__use");
    if (!(use instanceof HTMLElement)) {
      throw new Error("no Use");
    }
    await userEvent.click(use);
    // The dry run refusing nothing, the one question stacks over the picker (D822 §6, D885 §1): its
    // abort, then its action.
    await expect
      .poll(() => document.querySelector('dialog[open][role="alertdialog"]'))
      .not.toBeNull();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(2);
    const asked = [...document.querySelectorAll('dialog[open][role="alertdialog"] button')]
      .filter((button) => button.closest("[data-dialog-close]") === null)
      .map((button) => button.textContent);
    expect(asked).toEqual(["Cancel", "Use the new place"]);
    await expect.poll(() => document.activeElement?.textContent).toBe("Cancel");
    await aFrame();
    expect(document.activeElement?.textContent).toBe("Cancel");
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
