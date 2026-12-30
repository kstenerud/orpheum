// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it, vi } from "vitest";

import { FilePicker, type FilePickerProps } from "./file-picker.tsx";
import type { PickerPlace } from "./file-picker-path.ts";
import type { PickerListing, PickerVolume } from "./file-picker-state.ts";
import { buttonNamed, click, enter, fire, keyEvent, mount, type Mounted } from "./test-dom.tsx";
import { listing, machine, pending } from "./test-file-picker.ts";

// file-picker.md §3: the dialog draws what its reducer and hooks say. These tests hold what it draws
// for each state of §3.4, D882's counts, the guard while the page asks, and the live region. Focus
// after each move, and the widths, are file-picker.browser.test.tsx's.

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
function requestorIn(mounted: Mounted): HTMLElement | null {
  return mounted.container.querySelector<HTMLElement>('dialog[role="alertdialog"]');
}

/** The rows' names, as a screen reader says them. */
function rowNames(dialog: HTMLElement): (string | null)[] {
  return [...dialog.querySelectorAll(".file-picker__row")].map((row) =>
    row.getAttribute("aria-label"),
  );
}

describe("the file picker's rows (file-picker.md §3.1)", () => {
  it("lists the machines, one not answering said so and not opened", async () => {
    const attic = machine("attic", {}, { isAnswering: false });
    const { mounted, dialog } = await picker({ hosts: [machine("nas", {}), attic] });
    expect(rowNames(dialog)).toEqual(["nas", "attic, Not answering"]);
    const closed = dialog.querySelector('[data-row-key="attic"]');
    expect(closed?.getAttribute("aria-disabled")).toBe("true");
    await click(closed);
    expect(rowNames(dialog)).toEqual(["nas", "attic, Not answering"]);
    mounted.unmount();
  });

  it("lists a folder's folders, and a control character in a name as its picture", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films", "odd\nname"] }) });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(rowNames(dialog)).toEqual(["Films", "odd␊name"]);
    expect(dialog.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media");
    mounted.unmount();
  });

  it("lists a folder's files after its folders where a folder is wanted, each pressing to nothing", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], files: ["b.nfo", "a.mkv"] }),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(rowNames(dialog)).toEqual(["Films", "a.mkv", "b.nfo"]);
    const file = dialog.querySelector('[data-row-key="a.mkv"]');
    expect(file?.getAttribute("aria-disabled")).toBe("true");
    await click(file);
    expect(file?.getAttribute("aria-pressed")).toBe("false");
    expect(buttonNamed(dialog, "Use /tank/media")).not.toBeNull();
    mounted.unmount();
  });

  it("says a folder whose files are only hidden until all are shown has none of the kind (D885 §4)", async () => {
    const nas = machine("nas", { "/tank/media": listing({ files: ["a.nfo"] }) });
    const { mounted, dialog } = await picker({
      hosts: [nas],
      startAt: media,
      wants: { isChoosable: () => true, isShownAtFirst: () => false },
    });
    expect(dialog.querySelector(".file-picker__shown .status-line__sentence")?.textContent).toBe(
      "No files of the kind wanted in this folder.",
    );
    expect(dialog.textContent).toContain("Show all");
    mounted.unmount();
  });

  it("opens one level for a double click, its second click ignored", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"] }),
      "/tank/media/Films": listing({ folders: ["Older"] }),
      "/tank/media/Films/Older": listing(),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const row = dialog.querySelector('[data-row-key="Films"]');
    await fire(row, new MouseEvent("click", { bubbles: true, detail: 1 }));
    await fire(
      dialog.querySelector('[data-row-key="Older"]'),
      new MouseEvent("click", { bubbles: true, detail: 2 }),
    );
    expect(dialog.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media/Films");
    mounted.unmount();
  });

  it("names the machine it is on only where there are two (ui.md rule 16)", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"] }) });
    const alone = await picker({ hosts: [nas], startAt: media });
    expect(alone.dialog.querySelector(".file-picker__on")).toBeNull();
    alone.mounted.unmount();
    const two = await picker({ hosts: [nas, machine("attic", {})], startAt: media });
    expect(two.dialog.querySelector(".file-picker__on")?.textContent).toBe("On nas");
    two.mounted.unmount();
  });
});

describe("what a folder leaves out (D882)", () => {
  it("counts its links and its unreadable names, never its hidden entries", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({
        folders: ["Films"],
        hiddenCount: 7,
        linkCount: 2,
        unreadableNameCount: 1,
      }),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const leftOut = dialog.querySelector(".file-picker__left-out")?.textContent ?? "";
    expect(leftOut).toContain("2 linked folders aren't shown.");
    expect(leftOut).toContain("1 name here can't be read, so it isn't shown.");
    expect(dialog.textContent).not.toContain("7");
    expect(dialog.textContent).not.toMatch(/hidden/iu);
    mounted.unmount();
  });

  it("says nothing of a folder whose only left-out entries are hidden", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"], hiddenCount: 3 }) });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(dialog.querySelector(".file-picker__left-out")).toBeNull();
    mounted.unmount();
  });

  it("opens a typed path through a hidden folder like any other, with no note", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], hiddenCount: 1 }),
      "/tank/media/.cache": listing({ folders: ["Inner"] }),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const path = dialog.querySelector(".file-picker__path");
    await enter(path, "/tank/media/.cache");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    expect(rowNames(dialog)).toEqual(["Inner"]);
    expect(requestorIn(mounted)).toBeNull();
    mounted.unmount();
  });
});

describe("a folder's states (file-picker.md §3.4)", () => {
  it("says it is reading the folder while asked", async () => {
    const nas = machine("nas", { "/tank/media": pending });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(dialog.querySelector(".file-picker__shown")?.textContent).toContain(
      "Reading the folder",
    );
    mounted.unmount();
  });

  it("says an empty folder is empty, of this folder and muted, and no more where the node tells of no volume (D884 §6, D887 §1)", async () => {
    const nas = machine("nas", { "/tank/media": listing() });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const shown = dialog.querySelector(".file-picker__shown");
    expect(shown?.textContent).toBe("This folder is empty.");
    expect(shown?.classList.contains("file-picker__shown--muted")).toBe(true);
    expect(shown?.querySelector(".status-line__detail")).toBeNull();
    mounted.unmount();
  });

  it("says what kind of nothing a folder shows where it leaves something out, hidden ones too (D885 §4)", async () => {
    const cases: readonly (readonly [Partial<PickerListing>, string])[] = [
      [{ unlistedFileCount: 2, filesAskedFor: "videos" }, "No video files in this folder."],
      [{ unlistedFileCount: 2, filesAskedFor: "none" }, "No folders in this folder."],
      [
        { unlistedFileCount: 2, filesAskedFor: "some" },
        "No files of the kind wanted in this folder.",
      ],
      [{ linkCount: 1 }, "Nothing to show in /tank/media."],
      [{ hiddenCount: 3, filesAskedFor: "videos" }, "No video files in this folder."],
      [{ hiddenCount: 3, linkCount: 1, filesAskedFor: "none" }, "No folders in this folder."],
    ];
    for (const [given, words] of cases) {
      const nas = machine("nas", { "/tank/media": listing(given) });
      const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
      expect(dialog.querySelector(".file-picker__shown .status-line__sentence")?.textContent).toBe(
        words,
      );
      mounted.unmount();
    }
  });

  it("tells what the node knows of a volume at a folder that shows nothing (D884 §6)", async () => {
    const cases: readonly (readonly [PickerVolume, string])[] = [
      [{ isMountPoint: false }, "No volume is mounted here."],
      [{ isMountPoint: true, fileSystem: "ext4" }, "A volume is mounted here (ext4)."],
      [
        { isMountPoint: false, unmountedSource: "/dev/sdb1", unmountedFileSystem: "ext4" },
        "The mount table names /dev/sdb1 (ext4) for this folder, but it isn't mounted.",
      ],
    ];
    for (const [volume, words] of cases) {
      const nas = machine("nas", { "/tank/media": listing({ hiddenCount: 1, volume }) });
      const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
      expect(dialog.querySelector(".file-picker__shown .status-line__detail")?.textContent).toBe(
        words,
      );
      mounted.unmount();
    }
  });

  // The owner, 2026-12-29: "If a container host mount is empty, thats usually cause for concern
  // because it likely points to a misconfiguration" (D884 §6).
  it("warns of a mounted volume with nothing in it, not calling it empty (D884 §6)", async () => {
    const volume = { isMountPoint: true, fileSystem: "ext4" };
    const nas = machine("nas", { "/tank/media": listing({ volume }) });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const shown = dialog.querySelector(".file-picker__shown");
    expect(shown?.querySelector(".status-line--problem .warning-icon")).not.toBeNull();
    expect(shown?.querySelector(".status-line--problem")?.textContent).toBe(
      "Nothing is in this mounted volume (ext4). Check that the volume is mounted where the server runs.",
    );
    expect(shown?.querySelector(".status-line--empty")).toBeNull();
    mounted.unmount();
  });

  it("names an unmounted volume over a folder's rows, and no volume at an ordinary folder (D884 §6)", async () => {
    const unmounted = { isMountPoint: false, unmountedSource: "/dev/sdb1" };
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], volume: unmounted }),
      "/tank/media/Films": listing({ folders: ["Older"], volume: { isMountPoint: true } }),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(dialog.querySelector(".file-picker__left-out")?.textContent).toBe(
      "The mount table names /dev/sdb1 for this folder, but it isn't mounted.",
    );
    await enter(dialog.querySelector(".file-picker__path"), "/tank/media/Films");
    await fire(
      dialog.querySelector(".file-picker__path"),
      keyEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(rowNames(dialog)).toEqual(["Older"]);
    expect(dialog.textContent).not.toMatch(/volume|mount/iu);
    mounted.unmount();
  });

  it("names the user who can't read a folder, and tries again", async () => {
    const list = vi.fn(() =>
      Promise.resolve(listing({ state: "failed", failureKind: "notAllowed" })),
    );
    const nas = machine("nas", {}, { userId: 1000, list });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(dialog.querySelector(".file-picker__shown")?.textContent).toContain(
      "It runs as user 1000 on nas",
    );
    await click(buttonNamed(dialog, "Try again"));
    expect(list).toHaveBeenCalledTimes(2);
    mounted.unmount();
  });

  it("says a machine that stopped answering opens by itself when it answers", async () => {
    const nas = machine("nas", { "/tank/media": listing({ state: "notAnswering" }) });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const shown = dialog.querySelector(".file-picker__shown")?.textContent ?? "";
    expect(shown).toContain("nas isn't answering.");
    expect(shown).toContain("This opens by itself when it answers again.");
    mounted.unmount();
  });

  it("says no machine is connected where there is none", async () => {
    const { mounted, dialog } = await picker({ hosts: [] });
    expect(dialog.textContent).toContain("No media machine is connected.");
    expect(dialog.querySelector(".file-picker__use")).toHaveProperty("disabled", true);
    mounted.unmount();
  });
});

describe("a typed path's requestor (file-picker.md §3.3, D883)", () => {
  it("offers the folder spelled alike where the name typed isn't there", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"] }),
      "/tank/media/Films": listing({ folders: ["Older"] }),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const path = dialog.querySelector(".file-picker__path");
    await enter(path, "/tank/media/films");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    const requestor = requestorIn(mounted);
    expect(requestor?.querySelector("h2")?.textContent).toBe("films isn't in /tank/media.");
    expect(requestor?.getAttribute("aria-label")).toBe("films isn't in /tank/media.");
    await click(requestor === null ? null : buttonNamed(requestor, "Open Films"));
    expect(rowNames(dialog)).toEqual(["Older"]);
    expect(requestorIn(mounted)).toBeNull();
    mounted.unmount();
  });

  it("names the machines there for a machine that isn't, each a way on beside OK", async () => {
    const hosts = [machine("nas", {}), machine("nas2", {})];
    const { mounted, dialog } = await picker({ hosts });
    const path = dialog.querySelector(".file-picker__path");
    await enter(path, "attic:/films");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    const requestor = requestorIn(mounted);
    expect(requestor?.textContent).toContain("There's no machine named attic here.");
    const foot = requestor?.querySelector<HTMLElement>(".modal-dialog__foot") ?? null;
    const names = [...(foot?.querySelectorAll("button") ?? [])].map((each) => each.textContent);
    expect(names).toEqual(["nas", "nas2", "OK"]);
    mounted.unmount();
  });

  it("goes by OK, and by Escape, the last valid path put back in the path field", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"] }) });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    const path = dialog.querySelector(".file-picker__path");
    await enter(path, "/tank/media/nowhere");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    const requestor = requestorIn(mounted);
    expect(requestor?.textContent).toContain("nowhere isn't in /tank/media.");
    const ok = requestor?.querySelector(".file-picker__ok") ?? null;
    expect(ok?.getAttribute("data-focus-start")).toBe("arrival");
    await click(ok);
    expect(requestorIn(mounted)).toBeNull();
    expect(path).toHaveProperty("value", "/tank/media");
    expect(rowNames(dialog)).toEqual(["Films"]);
    await enter(path, "/elsewhere");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    const again = requestorIn(mounted);
    expect(again).not.toBeNull();
    await fire(again, new Event("cancel", { cancelable: true }));
    expect(requestorIn(mounted)).toBeNull();
    expect(path).toHaveProperty("value", "/tank/media");
    mounted.unmount();
  });
});

describe("the main button and the guard (file-picker.md §3.1)", () => {
  it("uses the open folder, its name the words it shows: Use, or on a phone Use this path", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"] }) });
    const { mounted, dialog, onUse } = await picker({ hosts: [nas], startAt: media });
    const use = dialog.querySelector(".file-picker__use");
    expect(use?.getAttribute("aria-label")).toBeNull();
    expect(use?.querySelector(".file-picker__use-wide")?.textContent).toBe("Use");
    expect(use?.querySelector(".file-picker__use-narrow")?.textContent).toBe("Use this path");
    await click(use);
    expect(onUse).toHaveBeenCalledWith(media);
    mounted.unmount();
  });

  it("draws Use disabled where there is no place to use: at the machines", async () => {
    const hosts = [machine("nas", {}), machine("nas2", {})];
    const { mounted, dialog, onUse } = await picker({ hosts });
    const use = dialog.querySelector(".file-picker__use");
    expect(use).toHaveProperty("disabled", true);
    await click(use);
    expect(onUse).not.toHaveBeenCalled();
    mounted.unmount();
  });

  // The owner, 2026-12-29: "the path box can only ever hold a valid path or be blank (in which case
  // "Use" is disabled)" (D883 §3).
  it("draws Use disabled while the path field is emptied by hand, and enabled again once it holds a path", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"] }) });
    const { mounted, dialog, onUse } = await picker({ hosts: [nas], startAt: media });
    const use = dialog.querySelector(".file-picker__use");
    const path = dialog.querySelector(".file-picker__path");
    expect(use).toHaveProperty("disabled", false);
    await enter(path, "");
    expect(use).toHaveProperty("disabled", true);
    await click(use);
    expect(onUse).not.toHaveBeenCalled();
    await enter(path, "/tank/media");
    expect(use).toHaveProperty("disabled", false);
    mounted.unmount();
  });

  it("writes the marked file's path in the path field, where a file is wanted", async () => {
    const nas = machine("nas", { "/tank/media": listing({ files: ["a.mkv"] }) });
    const { mounted, dialog, onUse } = await picker({
      hosts: [nas],
      startAt: media,
      wants: { isChoosable: () => true, isShownAtFirst: () => true },
    });
    const path = dialog.querySelector(".file-picker__path");
    expect(path).toHaveProperty("value", "/tank/media");
    await click(dialog.querySelector('[data-row-key="a.mkv"]'));
    expect(path).toHaveProperty("value", "/tank/media/a.mkv");
    await click(dialog.querySelector(".file-picker__use"));
    expect(onUse).toHaveBeenCalledWith({ hostName: "nas", path: "/tank/media/a.mkv" });
    mounted.unmount();
  });

  it("closes by Cancel and by Escape", async () => {
    const { mounted, dialog, onClose } = await picker({ hosts: [machine("nas", {})] });
    await click(buttonNamed(dialog, "Cancel"));
    await fire(dialog, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
    mounted.unmount();
  });

  it("closes by nothing while the page asks", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"] }) });
    const { mounted, dialog, onClose, onUse } = await picker({
      hosts: [nas],
      startAt: media,
      isBusy: true,
    });
    await click(buttonNamed(dialog, "Cancel"));
    await fire(dialog, new Event("cancel", { cancelable: true }));
    await click(dialog.querySelector(".file-picker__use"));
    expect(onClose).not.toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
    expect(
      dialog.querySelector('.file-picker__up [role="button"]')?.getAttribute("aria-disabled"),
    ).toBe("true");
    mounted.unmount();
  });
});

describe("every path the picker can't use, told in the requestor (D884)", () => {
  it("tells the page's refusal in the requestor, OK closing it alone, the picker open where it was", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films"] }) });
    const refusal = "That folder is already in a library.";
    const { mounted, dialog, onClose } = await picker({ hosts: [nas], startAt: media, refusal });
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
    const requestor = requestorIn(mounted);
    expect(requestor?.querySelector("h2")?.textContent).toBe(refusal);
    await click(requestor?.querySelector(".file-picker__ok") ?? null);
    expect(requestorIn(mounted)).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media");
    expect(rowNames(dialog)).toEqual(["Films"]);
    mounted.unmount();
  });

  it("goes for Use on a refused typed folder to the deepest it can read, OK closing the requestor alone", async () => {
    const nas = machine(
      "nas",
      {
        "/tank/media": listing({ folders: ["Films"] }),
        "/tank/media/Films": listing({ folders: ["Older", "Newer"] }),
        "/tank/media/Films/Older": listing({ state: "failed", failureKind: "notAllowed" }),
      },
      { userId: 1000 },
    );
    const { mounted, dialog, onUse, onClose } = await picker({ hosts: [nas], startAt: media });
    const path = dialog.querySelector(".file-picker__path");
    await enter(path, "/tank/media/Films/Older");
    await click(dialog.querySelector(".file-picker__use"));
    const requestor = requestorIn(mounted);
    expect(requestor?.querySelector("h2")?.textContent).toContain(
      "Orpheum can't read /tank/media/Films/Older. It runs as user 1000 on nas",
    );
    await click(requestor?.querySelector(".file-picker__ok") ?? null);
    expect(requestorIn(mounted)).toBeNull();
    expect(dialog.isConnected).toBe(true);
    expect(onUse).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(path).toHaveProperty("value", "/tank/media/Films");
    expect(rowNames(dialog)).toEqual(["Newer", "Older"]);
    mounted.unmount();
  });

  it("opens a typed folder for Use and uses it once it reads (D884 §4)", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"] }),
      "/tank/media/Films": listing({ folders: ["Older"] }),
    });
    const { mounted, dialog, onUse } = await picker({ hosts: [nas], startAt: media });
    await enter(dialog.querySelector(".file-picker__path"), "/tank/media/Films");
    await click(dialog.querySelector(".file-picker__use"));
    expect(onUse).toHaveBeenCalledTimes(1);
    expect(onUse).toHaveBeenCalledWith({ hostName: "nas", path: "/tank/media/Films" });
    mounted.unmount();
  });

  it("opens a typed path where Tab leaves the path field, as Enter does (D884 §4)", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"] }),
      "/tank/media/Films": listing({ folders: ["Older"] }),
    });
    const { mounted, dialog, onUse } = await picker({ hosts: [nas], startAt: media });
    const path = dialog.querySelector(".file-picker__path");
    await enter(path, "/tank/media/Films");
    await fire(path, keyEvent("keydown", { key: "Tab", bubbles: true }));
    const use = dialog.querySelector(".file-picker__use");
    await fire(path, new FocusEvent("focusout", { bubbles: true, relatedTarget: use }));
    expect(rowNames(dialog)).toEqual(["Older"]);
    expect(onUse).not.toHaveBeenCalled();
    mounted.unmount();
  });

  it("tells a typed file where a folder is wanted, the picker open at its folder", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], files: ["a.mkv"] }),
    });
    const { mounted, dialog, onUse } = await picker({ hosts: [nas], startAt: media });
    await enter(dialog.querySelector(".file-picker__path"), "/tank/media/a.mkv");
    await click(dialog.querySelector(".file-picker__use"));
    expect(requestorIn(mounted)?.querySelector("h2")?.textContent).toBe(
      "a.mkv is a file, not a folder.",
    );
    expect(onUse).not.toHaveBeenCalled();
    mounted.unmount();
  });
});

describe("what the node's user may not use (D884 §5)", () => {
  it("draws a folder the node may not use as any folder, and tells why when it is pressed, staying put (D885 §3)", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films", "Older"], notAllowedFolders: ["Films"] }),
      "/tank/media/Films": listing(),
    });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(rowNames(dialog)).toEqual(["Films", "Older"]);
    const films = dialog.querySelector('[data-row-key="Films"]');
    expect(films?.getAttribute("aria-disabled")).toBeNull();
    await click(films);
    expect(requestorIn(mounted)?.querySelector("h2")?.textContent).toContain(
      "Orpheum can't read /tank/media/Films",
    );
    expect(dialog.querySelector(".file-picker__path")).toHaveProperty("value", "/tank/media");
    mounted.unmount();
  });

  it("tells a typed folder its parent names not allowed when it is opened or used, staying put (D885 §3)", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], notAllowedFolders: ["Films"] }),
      "/tank/media/Films": listing(),
    });
    const opened = await picker({ hosts: [nas], startAt: media });
    const path = opened.dialog.querySelector(".file-picker__path");
    await enter(path, "/tank/media/Films");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    expect(requestorIn(opened.mounted)?.querySelector("h2")?.textContent).toContain(
      "Orpheum can't read /tank/media/Films",
    );
    expect(opened.dialog.querySelector('[data-row-key="Films"]')).not.toBeNull();
    opened.mounted.unmount();
    const { mounted, dialog, onUse } = await picker({ hosts: [nas], startAt: media });
    await enter(dialog.querySelector(".file-picker__path"), "/tank/media/Films");
    await click(dialog.querySelector(".file-picker__use"));
    expect(requestorIn(mounted)?.querySelector("h2")?.textContent).toContain(
      "Orpheum can't read /tank/media/Films",
    );
    expect(onUse).not.toHaveBeenCalled();
    mounted.unmount();
  });

  it("draws a file the node may not read inert where a file is wanted, and tells a typed Use of it", async () => {
    const nas = machine("nas", {
      "/tank/media": listing({ files: ["a.mkv", "b.mkv"], notAllowedFiles: ["a.mkv"] }),
    });
    const { mounted, dialog, onUse } = await picker({
      hosts: [nas],
      startAt: media,
      wants: { isChoosable: () => true, isShownAtFirst: () => true },
    });
    expect(rowNames(dialog)).toEqual(["a.mkv, Orpheum can't read it", "b.mkv"]);
    const path = dialog.querySelector(".file-picker__path");
    await click(dialog.querySelector('[data-row-key="a.mkv"]'));
    expect(path).toHaveProperty("value", "/tank/media");
    await enter(path, "/tank/media/a.mkv");
    await click(dialog.querySelector(".file-picker__use"));
    expect(requestorIn(mounted)?.querySelector("h2")?.textContent).toContain(
      "Orpheum can't read /tank/media/a.mkv",
    );
    expect(onUse).not.toHaveBeenCalled();
    mounted.unmount();
  });
});

describe("the live region (file-picker.md §3.2)", () => {
  it("says the folder opened and how many folders it holds", async () => {
    const nas = machine("nas", { "/tank/media": listing({ folders: ["Films", "Series"] }) });
    const { mounted, dialog } = await picker({ hosts: [nas], startAt: media });
    expect(dialog.querySelector("output.file-picker__told")?.textContent).toBe(
      "/tank/media, 2 folders",
    );
    mounted.unmount();
  });
});

describe("the page's evidence on the folder open (file-picker.md §3.1, §5)", () => {
  type EvidenceOfProperty = NonNullable<FilePickerProps["evidenceOf"]>;
  const films = { hostName: "nas", path: "/tank/media/Films" };
  const nas = (): ReturnType<typeof machine> =>
    machine("nas", {
      "/tank/media": listing({ folders: ["Films", "Series"] }),
      "/tank/media/Films": listing({ folders: ["a"] }),
    });
  const theUseButtonIn = (dialog: HTMLElement): HTMLButtonElement | null =>
    dialog.querySelector<HTMLButtonElement>(".file-picker__use");
  const evidenceIn = (dialog: HTMLElement): string | null | undefined =>
    dialog.querySelector(".file-picker__evidence")?.textContent;
  const noteWords = "The parent folder has 2 of the 3 things that were in Films.";

  it("asks a moment after the folder opens, the main button coral only once it is good", async () => {
    const evidenceOf = vi.fn<EvidenceOfProperty>((place) =>
      Promise.resolve(
        place.path === films.path
          ? { confidence: "good" as const, words: "This looks like films." }
          : {
              confidence: "doubtful" as const,
              words: "Probably not this one.",
              notes: [noteWords],
            },
      ),
    );
    const { mounted, dialog } = await picker({ hosts: [nas()], startAt: media, evidenceOf });
    expect(evidenceIn(dialog)).toBe("Checking this folder…");
    expect(theUseButtonIn(dialog)?.classList.contains("main")).toBe(false);
    expect(evidenceOf).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(evidenceIn(dialog)).toBe(`Probably not this one.${noteWords}`);
    });
    // A note is a line beside an information icon, with nothing to press (D887 §3, §4).
    const note = dialog.querySelector(".file-picker__evidence .file-picker__note");
    expect(note?.textContent).toBe(noteWords);
    expect(note?.querySelector("svg")).not.toBeNull();
    expect(dialog.querySelector(".file-picker__evidence button")).toBeNull();
    expect(evidenceOf).toHaveBeenCalledTimes(1);
    expect(evidenceOf.mock.calls[0]?.[0]).toEqual(media);
    expect(theUseButtonIn(dialog)?.classList.contains("main")).toBe(false);
    expect(theUseButtonIn(dialog)?.disabled).toBe(false);
    await vi.waitFor(() => {
      expect(dialog.querySelector("output.file-picker__told")?.textContent).toBe(
        `Probably not this one. ${noteWords}`,
      );
    });
    await click(dialog.querySelector('[data-row-key="Films"]'));
    await vi.waitFor(() => {
      expect(evidenceIn(dialog)).toBe("This looks like films.");
    });
    expect(evidenceOf.mock.calls[1]?.[0]).toEqual(films);
    expect(theUseButtonIn(dialog)?.classList.contains("main")).toBe(true);
    mounted.unmount();
  });

  it("keeps Use, plain and working, where the page's note says the folder would be refused (D890 §4)", async () => {
    const evidenceOf = vi.fn<EvidenceOfProperty>(() =>
      Promise.resolve({ confidence: "doubtful" as const, words: "", notes: ["It's here again."] }),
    );
    const { mounted, dialog } = await picker({ hosts: [nas()], startAt: media, evidenceOf });
    await vi.waitFor(() => {
      expect(evidenceIn(dialog)).toBe("It's here again.");
    });
    expect(theUseButtonIn(dialog)?.disabled).toBe(false);
    expect(theUseButtonIn(dialog)?.classList.contains("main")).toBe(false);
    expect(dialog.textContent).not.toContain("Can't be used");
    expect(dialog.classList.contains("modal-dialog--panel")).toBe(true);
    mounted.unmount();
  });

  it("ends the ask of a folder left, and asks nothing where the page gives no evidence", async () => {
    const signals: AbortSignal[] = [];
    const evidenceOf = vi.fn<EvidenceOfProperty>((place, signal) => {
      signals.push(signal);
      return place.path === films.path
        ? new Promise(() => undefined)
        : Promise.resolve({
            confidence: "unsure" as const,
            words: "This looks like part of films.",
          });
    });
    const { mounted, dialog } = await picker({ hosts: [nas()], startAt: media, evidenceOf });
    await vi.waitFor(() => {
      expect(evidenceIn(dialog)).toContain("This looks like part of films.");
    });
    expect(theUseButtonIn(dialog)?.classList.contains("main")).toBe(false);
    await click(dialog.querySelector('[data-row-key="Films"]'));
    await vi.waitFor(() => {
      expect(signals).toHaveLength(2);
    });
    expect(signals[0]?.aborted).toBe(true);
    mounted.unmount();
    expect(signals[1]?.aborted).toBe(true);
    const plain = await picker({ hosts: [nas()], startAt: media });
    expect(plain.dialog.querySelector(".file-picker__evidence")).toBeNull();
    expect(theUseButtonIn(plain.dialog)?.classList.contains("main")).toBe(true);
    expect(plain.dialog.classList.contains("modal-dialog--panel")).toBe(false);
    plain.mounted.unmount();
  });
});
