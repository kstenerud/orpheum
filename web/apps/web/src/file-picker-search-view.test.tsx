// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it, vi } from "vitest";

import { FilePicker, type FilePickerProps } from "./file-picker.tsx";
import type { PickerPlace } from "./file-picker-path.ts";
import type { FoundFolders, PickerHost } from "./file-picker-state.ts";
import { buttonNamed, click, enter, mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { listing, machine, pending } from "./test-file-picker.ts";

// file-picker.md §6: the search the magnifier opens, as the picker draws it. The matching itself is
// file-picker-search.test.ts's.

const media = { hostName: "nas", path: "/tank/media" };

/** The picker, open where given, with its callbacks spied on. */
async function picker(given: Partial<FilePickerProps> & Pick<FilePickerProps, "hosts">): Promise<{
  readonly mounted: Mounted;
  readonly dialog: HTMLElement;
  readonly onUse: ReturnType<typeof vi.fn<(place: PickerPlace) => void>>;
  readonly onClose: ReturnType<typeof vi.fn<() => void>>;
}> {
  const onUse = vi.fn<(place: PickerPlace) => void>();
  const onClose = vi.fn<() => void>();
  const mounted = await mount(
    <FilePicker label="Add a folder" wants="folder" onUse={onUse} onClose={onClose} {...given} />,
  );
  const dialog = mounted.container.querySelector("dialog");
  if (dialog === null) {
    throw new Error("no dialog");
  }
  return { mounted, dialog, onUse, onClose };
}

/** The requestor over the picker, where a typed path answered with a note (D883). */

/** The rows' names, as a screen reader says them. */
function rowNames(dialog: HTMLElement): (string | null)[] {
  return [...dialog.querySelectorAll(".file-picker__row")].map((row) =>
    row.getAttribute("aria-label"),
  );
}

describe("the search (file-picker.md §6)", () => {
  /** A machine whose folders are walked in the pages given: an error fails it, pending never ends it. */
  function searched(
    pages: readonly (FoundFolders | Error | typeof pending)[],
    name = "nas",
  ): PickerHost {
    return machine(
      name,
      {
        "/tank/media": listing({ folders: ["Films", "Metropolis"] }),
        "/tank/media/Metropolis": listing({ folders: ["Extras"] }),
      },
      {
        async *folders(signal) {
          for (const page of pages) {
            if (page === pending) {
              await new Promise((resolve) => {
                signal.addEventListener("abort", resolve);
              });
              return;
            }
            await Promise.resolve();
            if (page instanceof Error) {
              throw page;
            }
            yield page;
          }
        },
      },
    );
  }

  const walked: FoundFolders = {
    paths: [
      "/tank/media",
      "/tank/media/Films",
      "/tank/media/Films/Arkon",
      "/tank/media/Metropolis",
    ],
    unreadCount: 0,
    isDone: true,
  };

  /** The picker with search turned on and text typed in its field. */
  async function searching(
    hosts: readonly PickerHost[],
    text: string,
  ): Promise<{ readonly mounted: Mounted; readonly dialog: HTMLElement }> {
    const { mounted, dialog } = await picker({ hosts, startAt: media });
    await click(buttonNamed(dialog, "Search folders"));
    await enter(dialog.querySelector(".file-picker__search"), text);
    return { mounted, dialog };
  }

  /** The words in the list's place and below it. */
  function saidIn(dialog: HTMLElement): string[] {
    return [...dialog.querySelectorAll(".file-picker__shown, .file-picker__left-out p")]
      .map((each) => each.textContent)
      .filter((text) => text !== "");
  }

  it("puts its text in the path field's place and its results in the list's, the magnifier taking them away again", async () => {
    const { mounted, dialog } = await searching([searched([walked])], "arkon");
    expect(dialog.querySelector(".file-picker__path:not(.file-picker__search)")).toBeNull();
    await settleUntil(() => rowNames(dialog).length > 0);
    expect(rowNames(dialog)).toEqual(["/tank/media/Films/Arkon"]);
    expect(buttonNamed(dialog, "Search folders")?.getAttribute("aria-pressed")).toBe("true");
    await settleUntil(
      () => dialog.querySelector("output.file-picker__told")?.textContent === "1 folder found",
    );
    await click(buttonNamed(dialog, "Search folders"));
    expect(dialog.querySelector(".file-picker__search")).toBeNull();
    expect(dialog.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media");
    expect(rowNames(dialog)).toEqual(["Films", "Metropolis"]);
    mounted.unmount();
  });

  it("opens a result's folder when pressed and ends the search, holding its text for the next", async () => {
    const { mounted, dialog } = await searching([searched([walked])], "metropolis");
    await settleUntil(() => rowNames(dialog).length > 0);
    await click(dialog.querySelector('[data-row-key="nas:/tank/media/Metropolis"]'));
    expect(dialog.querySelector(".file-picker__search")).toBeNull();
    expect(dialog.querySelector(".file-picker__path")).toHaveProperty(
      "value",
      "/tank/media/Metropolis",
    );
    expect(rowNames(dialog)).toEqual(["Extras"]);
    await click(buttonNamed(dialog, "Search folders"));
    expect(dialog.querySelector(".file-picker__search")).toHaveProperty("value", "metropolis");
    mounted.unmount();
  });

  it("says it is still looking, with how many folders so far", async () => {
    const many = Array.from({ length: 1840 }, (_, index) => `/tank/media/f${String(index)}`);
    const { mounted, dialog } = await searching(
      [searched([{ paths: many, unreadCount: 0, isDone: false }, pending])],
      "zz",
    );
    await settleUntil(() => saidIn(dialog).length > 0);
    expect(saidIn(dialog)).toEqual(["Still looking. 1,840 folders so far."]);
    mounted.unmount();
  });

  it("says no folder ends that way once every walk has ended, and nothing for one letter", async () => {
    const { mounted, dialog } = await searching([searched([walked])], "zz");
    await settleUntil(() => saidIn(dialog).length > 0);
    expect(saidIn(dialog)).toEqual(["No folder ends that way."]);
    await enter(dialog.querySelector(".file-picker__search"), "a");
    expect(rowNames(dialog)).toEqual([]);
    expect(saidIn(dialog)).toEqual(["Type two letters or more."]);
    mounted.unmount();
  });

  it("says apart the folders it couldn't search, each machine not answering, and a walk cut short", async () => {
    const big = Array.from({ length: 60_000 }, (_, index) => `/tank/media/f${String(index)}`);
    const nas = searched([
      { ...walked, unreadCount: 3, isDone: false },
      { paths: ["/tank/media/Series"], unreadCount: 0, isDone: true },
    ]);
    const loft = searched([new Error("not answering")], "loft");
    const attic = searched(
      [
        { paths: big, unreadCount: 0, isDone: false },
        { paths: big, unreadCount: 0, isDone: false },
      ],
      "attic",
    );
    const { mounted, dialog } = await searching([nas, loft, attic], "arkon");
    await settleUntil(() => saidIn(dialog).length >= 3);
    expect(saidIn(dialog)).toEqual([
      "3 folders couldn't be searched.",
      "loft isn't answering, so it wasn't searched.",
      "Only the first 100,000 folders were looked at.",
    ]);
    mounted.unmount();
  });
});
