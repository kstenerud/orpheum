// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker as a real browser moves focus in it (file-picker.md §3.2, §3.3, §11): where focus
 * lands after each move, at a phone's width and a computer's; a double click opening one level; the
 * path field left by each button that acts at once; Back and Escape taking the unfinished path
 * before they close the picker; and a television's remote, on a 960×480 page.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { act, useSyncExternalStore, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { FilePicker, type FilePickerProps } from "./file-picker.tsx";
import type { PickerPlace } from "./file-picker-path.ts";
import type { PickerHost } from "./file-picker-state.ts";
import { commandEventName, startInput, type Input } from "./input-commands.ts";
import { createNavigation, type Navigation } from "./navigation.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { listing, machine } from "./test-file-picker.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { focusedName, isRingShown } from "./test-parts.ts";
import { fakePlace, testServices, type FakePlace } from "./test-services.tsx";
import { onTelevision } from "./test-television.ts";

let input: Input | undefined;
let mounted: Mounted | undefined;

/** The page's history the picker holds Back in, and its navigation. */
let history: { readonly place: FakePlace; readonly navigation: Navigation } | undefined;

/** Whether the page is asking about the place chosen: the picker's isBusy. */
let isBusyNow = false;

/** What re-reads isBusyNow, the picker drawn. */
const busyListeners = new Set<() => void>();

/** Sets whether the page is asking about the place chosen, as a test's step. */
function setBusy(isBusy: boolean): void {
  act(() => {
    isBusyNow = isBusy;
    for (const listener of busyListeners) {
      listener();
    }
  });
}

/** Has listener told each time setBusy sets the page's asking; returns its stop. */
function onBusyChanged(listener: () => void): () => void {
  busyListeners.add(listener);
  return () => {
    busyListeners.delete(listener);
  };
}

/**
 * Records each key, each command the input layer offers and each focus move from now, with its time
 * in ms, for a failing walk's message: flakes.md F34, an Up lost in Firefox under load. Returns the
 * lines so far, and its stop.
 */
function traceFocus(): { readonly lines: () => string; readonly stop: () => void } {
  const lines: string[] = [];
  const startMs = performance.now();
  const note = (what: string): void => {
    lines.push(`${(performance.now() - startMs).toFixed(0)} ms ${what}`);
  };
  const named = (target: EventTarget | null): string =>
    target instanceof Element ? (target.getAttribute("aria-label") ?? target.tagName) : "nothing";
  const onFocus = (event: FocusEvent): void => {
    note(`focus on ${named(event.target)}`);
  };
  const onKey = (event: KeyboardEvent): void => {
    note(`${event.type} ${event.key}${event.repeat ? " repeat" : ""} on ${named(event.target)}`);
  };
  const onCommand = (event: Event): void => {
    const { command, hold } = (event as CustomEvent<{ command: string; hold?: string }>).detail;
    note(`command ${command} ${hold ?? ""} at ${named(event.target)}`);
  };
  const listened = [
    ["focusin", onFocus],
    ["keydown", onKey],
    ["keyup", onKey],
    [commandEventName, onCommand],
  ] as const;
  for (const [type, listener] of listened) {
    document.addEventListener(type, listener as EventListener, true);
  }
  return {
    lines: () => lines.join("\n"),
    stop: () => {
      for (const [type, listener] of listened) {
        document.removeEventListener(type, listener as EventListener, true);
      }
    },
  };
}

const onUse = vi.fn<(place: PickerPlace) => void>();
const onClose = vi.fn<() => void>();
const onOpened = vi.fn<(place: PickerPlace) => void>();

/** nas: Films holding Older holding Deeper, Series, and Spare, empty, and Locked, refused. */
function nas(): PickerHost {
  return machine(
    "nas",
    {
      "/tank/media": listing({ folders: ["Films", "Locked", "Series", "Spare"] }),
      "/tank/media/Films": listing({ folders: ["Older"] }),
      "/tank/media/Films/Older": listing({ folders: ["Deeper"] }),
      "/tank/media/Films/Older/Deeper": listing(),
      "/tank/media/Series": listing({ folders: ["a"] }),
      "/tank/media/Spare": listing(),
      "/tank/media/Locked": listing({ state: "failed", failureKind: "notAllowed" }),
    },
    { userId: 1000 },
  );
}

const media = { hostName: "nas", path: "/tank/media" };

/** The picker and the page's isBusy, which setBusy sets. */
function Picker(props: Omit<FilePickerProps, "isBusy">): JSX.Element {
  const isBusy = useSyncExternalStore(onBusyChanged, () => isBusyNow);
  return <FilePicker {...props} isBusy={isBusy} />;
}

/** The picker, open where given, over a page whose history it holds Back in. */
async function openPicker(given: Partial<FilePickerProps> = {}): Promise<void> {
  const place = fakePlace("/browse?library=1");
  const navigation = createNavigation(place, false);
  navigation.go({ screen: "about" });
  history = { place, navigation };
  mounted = await mount(
    withInputLayer(
      <Picker
        label="Add a folder"
        hosts={[nas()]}
        startAt={media}
        wants="folder"
        onUse={onUse}
        onClose={onClose}
        onOpened={onOpened}
        {...given}
      />,
      { ...testServices("token"), navigation },
    ),
  );
}

/** The rows' names, as a screen reader says them. */
function rowNames(): (string | null)[] {
  return [...document.querySelectorAll(".file-picker__row")].map((row) =>
    row.getAttribute("aria-label"),
  );
}

/** A part of the picker by its class, or a failure where it is not drawn. */
function part(className: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`dialog[open] .${className}`);
  if (found === null) {
    throw new Error(`no ${className}`);
  }
  return found;
}

/** The row named name. */
function row(name: string): HTMLElement {
  return part(`file-picker__row[data-row-key="${name}"]`);
}

/** The path field, with focus, its text replaced by text, typed. */
async function typePath(text: string): Promise<void> {
  const path = part("file-picker__path");
  await userEvent.click(path);
  await userEvent.clear(path);
  await userEvent.type(path, text);
}

/** The requestor over the picker, where one is open. */
function requestor(): Element | null {
  return document.querySelector('dialog[open][role="alertdialog"]');
}

/** The places opened, by path. */
function openedPaths(): string[] {
  return onOpened.mock.calls.map(([place]) => place.path);
}

/** Whether the picker is open. */
function isOpen(): boolean {
  return document.querySelector("dialog[open] .file-picker") !== null;
}

/**
 * A remote's Back, offered at what has focus as the input layer offers it: in the path field, a key
 * would be typed there.
 */
async function remoteBack(): Promise<void> {
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new CustomEvent(commandEventName, {
        detail: { command: "back", source: "key" },
        bubbles: true,
        cancelable: true,
      }),
    );
    await Promise.resolve();
  });
}

/** The browser's own Back: a step back in the page's history. */
async function historyBack(): Promise<void> {
  await act(async () => {
    history?.place.history.back();
    await Promise.resolve();
  });
}

beforeEach(() => {
  input = startInput({ goBack: () => false });
  onUse.mockClear();
  onClose.mockClear();
  onOpened.mockClear();
});

afterEach(() => {
  input?.stop();
  input = undefined;
  mounted?.unmount();
  mounted = undefined;
  history = undefined;
  isBusyNow = false;
});

describe.each([360, 1280])("the file picker at %i px", (width) => {
  beforeEach(async () => {
    await page.viewport(width, 800);
  });

  it("starts on the first row, never the path field, and Enter opens a folder, focus on its first", async () => {
    const trace = traceFocus();
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    // A keyboard's walk, its ring shown: Firefox shows a script's focus as a key's only where the
    // focus it leaves was shown (idiosyncrasies.md), and the picker's opening was a script's.
    await userEvent.keyboard("{ArrowDown}{ArrowUp}");
    trace.stop();
    expect(focusedName(), trace.lines()).toBe("Films");
    await userEvent.keyboard("{Enter}");
    await expect.poll(rowNames).toEqual(["Older"]);
    await expect.poll(focusedName).toBe("Older");
    expect(isRingShown()).toBe(true);
  });

  it("goes up by Left then Enter, focus on the folder it came out of", async () => {
    await openPicker({ startAt: { hostName: "nas", path: "/tank/media/Series" } });
    await expect.poll(focusedName).toBe("a");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focusedName()).toBe("Up one folder");
    await userEvent.keyboard("{Enter}");
    await expect.poll(rowNames).toEqual(["Films", "Locked", "Series", "Spare"]);
    await expect.poll(focusedName).toBe("Series");
    expect(isRingShown()).toBe(true);
  });

  it("leaves the list by Right to the main button and by Up from the first row to the path field", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(part("file-picker__use"));
    row("Locked").focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(focusedName()).toBe("Films");
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(part("file-picker__path"));
  });

  it("goes to the path field, its text chosen, by / and by Ctrl+L", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.keyboard("/");
    const path = part("file-picker__path") as HTMLInputElement;
    expect(document.activeElement).toBe(path);
    expect([path.selectionStart, path.selectionEnd]).toEqual([0, path.value.length]);
    row("Films").focus();
    await userEvent.keyboard("{Control>}l{/Control}");
    expect(document.activeElement).toBe(path);
    expect(path.value).toBe("/tank/media");
  });

  it("puts focus on ‹ in an empty folder, on OK in a refused one's requestor, and on Cancel with no machine", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.click(row("Spare"));
    await expect.poll(focusedName).toBe("Up one folder");
    await userEvent.keyboard("{Enter}");
    await expect.poll(focusedName).toBe("Spare");
    await userEvent.click(row("Locked"));
    await expect.poll(focusedName).toBe("OK");
    expect(requestor()?.textContent).toContain("Orpheum can't read /tank/media/Locked.");
    mounted?.unmount();
    await openPicker({ hosts: [], startAt: undefined });
    await expect.poll(focusedName).toBe("Cancel");
  });

  it("gives focus back to the main button once the page's asking ends", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.click(part("file-picker__use"));
    expect(onUse).toHaveBeenCalledWith(media);
    setBusy(true);
    setBusy(false);
    await expect.poll(() => document.activeElement).toBe(part("file-picker__use"));
  });

  it("opens one level for a double click", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.dblClick(row("Films"));
    await expect.poll(rowNames).toEqual(["Older"]);
    expect(openedPaths()).not.toContain("/tank/media/Films/Older");
  });
});

describe("the file picker's layout (D883)", () => {
  it("draws Use next to the path field and Cancel to its right at 1000 px, the list the picker's width", async () => {
    await page.viewport(1000, 800);
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    const path = part("file-picker__path").getBoundingClientRect();
    const cancel = part("file-picker__cancel").getBoundingClientRect();
    const use = part("file-picker__use");
    const useBox = use.getBoundingClientRect();
    for (const box of [cancel, useBox]) {
      expect(box.top).toBeLessThan(path.bottom);
      expect(box.bottom).toBeGreaterThan(path.top);
    }
    expect(useBox.left).toBeGreaterThanOrEqual(path.right);
    expect(cancel.left).toBeGreaterThanOrEqual(useBox.right);
    expect(use.innerText.trim()).toBe("Use");
    const picker = part("file-picker").getBoundingClientRect();
    const list = part("file-picker__list").getBoundingClientRect();
    expect(list.width).toBeGreaterThanOrEqual(picker.width * 0.9);
  });

  it("draws the buttons under the list at 390 px, the main one at the bottom reading Use this path", async () => {
    await page.viewport(390, 800);
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    const list = part("file-picker__list").getBoundingClientRect();
    const use = part("file-picker__use");
    const cancel = part("file-picker__cancel").getBoundingClientRect();
    for (const box of [cancel, use.getBoundingClientRect()]) {
      expect(box.top).toBeGreaterThanOrEqual(list.bottom);
    }
    expect(use.getBoundingClientRect().top).toBeGreaterThanOrEqual(cancel.bottom);
    expect(use.innerText.trim()).toBe("Use this path");
  });

  it("says a typed path that misses in a requestor, focus on OK, and OK gives focus back to the path field", async () => {
    await page.viewport(1000, 800);
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Nowhere");
    await userEvent.keyboard("{Enter}");
    await expect.poll(requestor).not.toBeNull();
    await expect.poll(focusedName).toBe("OK");
    await userEvent.keyboard("{Enter}");
    await expect.poll(requestor).toBeNull();
    await expect.poll(() => document.activeElement).toBe(part("file-picker__path"));
    expect(part("file-picker__path")).toHaveProperty("value", "/tank/media");
  });
});

describe("a typed path Use or Tab opens (D884)", () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  it("goes for Use on a refused place to the deepest folder it can read, OK closing the requestor alone", async () => {
    await openPicker({ startAt: { hostName: "nas", path: "/tank/media/Films" } });
    await expect.poll(focusedName).toBe("Older");
    await typePath("/tank/media/Locked/inner");
    await userEvent.click(part("file-picker__use"));
    await expect.poll(focusedName).toBe("OK");
    expect(requestor()?.textContent).toContain("Orpheum can't read /tank/media/Locked.");
    await userEvent.keyboard("{Enter}");
    await expect.poll(requestor).toBeNull();
    expect(isOpen()).toBe(true);
    expect(onUse).not.toHaveBeenCalled();
    expect(part("file-picker__path")).toHaveProperty("value", "/tank/media");
    expect(rowNames()).toEqual(["Films", "Locked", "Series", "Spare"]);
    await expect.poll(() => document.activeElement).toBe(part("file-picker__path"));
  });

  it("uses a typed folder by Use once it opens", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Series");
    await userEvent.click(part("file-picker__use"));
    await expect
      .poll(() => onUse.mock.calls)
      .toEqual([[{ hostName: "nas", path: "/tank/media/Series" }]]);
  });

  it("opens a typed path where Tab leaves the path field, focus on its first row", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Series");
    await userEvent.keyboard("{Tab}");
    await expect.poll(rowNames).toEqual(["a"]);
    await expect.poll(focusedName).toBe("a");
    expect(onUse).not.toHaveBeenCalled();
  });
});

describe("what a folder shows nothing of, and what the node may not use (D884 §5–§6)", () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  it("says an empty folder inside the list's box, not as a row nor in the list", async () => {
    await openPicker({ startAt: { hostName: "nas", path: "/tank/media/Spare" } });
    await expect.poll(() => part("file-picker__shown").textContent).toBe("This folder is empty.");
    const note = part("file-picker__shown").querySelector(".status-line");
    expect(note?.closest(".file-picker__row")).toBeNull();
    expect(note?.closest(".file-picker__list")).toBeNull();
    expect(rowNames()).toEqual([]);
    const box = note?.getBoundingClientRect();
    const body = part("file-picker__body").getBoundingClientRect();
    expect(box?.width).toBeGreaterThan(0);
    expect(box?.top).toBeGreaterThanOrEqual(body.top);
    expect(box?.bottom).toBeLessThanOrEqual(body.bottom + 1);
  });

  it("draws an empty mounted volume's warning in the warning yellow, an empty folder's note not", async () => {
    const host = machine("nas", {
      "/tank/media": listing({ volume: { isMountPoint: true, fileSystem: "ext4" } }),
      "/tank/media/Spare": listing(),
    });
    await openPicker({ hosts: [host] });
    const words = (): HTMLElement => part("status-line__words");
    await expect.poll(() => words().textContent).toContain("Nothing is in this mounted volume");
    const warning = getComputedStyle(words()).color;
    expect(warning).toBe("rgb(255, 204, 0)");
    await typePath("/tank/media/Spare");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => part("file-picker__shown").textContent).toBe("This folder is empty.");
    expect(getComputedStyle(part("status-line__sentence")).color).not.toBe(warning);
  });

  it("draws a folder lacking the kind wanted, and an empty one, smaller than a note of nothing shown, in a yellow softer than the warning (D886, D887 §1)", async () => {
    const host = machine("nas", {
      "/tank/media": listing({ unlistedFileCount: 2, filesAskedFor: "videos" }),
      "/tank/media/Spare": listing(),
      "/tank/media/Links": listing({ linkCount: 1 }),
    });
    await openPicker({ hosts: [host] });
    const sentence = (): HTMLElement => part("status-line__sentence");
    const look = (): readonly [number, string] => {
      const style = getComputedStyle(sentence());
      return [parseFloat(style.fontSize), style.color];
    };
    await expect.poll(() => sentence().textContent).toBe("No video files in this folder.");
    const [lackingSize, lackingColor] = look();
    await typePath("/tank/media/Spare");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => sentence().textContent).toBe("This folder is empty.");
    const empty = look();
    await typePath("/tank/media/Links");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => sentence().textContent).toBe("Nothing to show in /tank/media/Links.");
    const [plainSize, plainColor] = look();
    expect(lackingSize).toBeLessThan(plainSize);
    const [red, green, blue] = (lackingColor.match(/[\d.]+/gu) ?? []).map(Number);
    expect(lackingColor).not.toBe("rgb(255, 204, 0)");
    expect(red).toBeGreaterThan(blue ?? 255);
    expect(green).toBeGreaterThan(blue ?? 255);
    expect(lackingColor).not.toBe(plainColor);
    expect(empty).toEqual([lackingSize, lackingColor]);
  });

  it("draws a folder the node may not use as any folder, and pressing it tells why over the picker, darkening it (D885 §1, §3)", async () => {
    const host = machine("nas", {
      "/tank/media": listing({ folders: ["Films", "Locked"], notAllowedFolders: ["Locked"] }),
    });
    await openPicker({ hosts: [host] });
    await expect.poll(focusedName).toBe("Films");
    expect(getComputedStyle(row("Locked")).color).toBe(getComputedStyle(row("Films")).color);
    await userEvent.click(row("Locked"));
    await expect
      .poll(() => requestor()?.textContent)
      .toContain("Orpheum can't read /tank/media/Locked.");
    const picker = document.querySelector("dialog[open] .file-picker")?.closest("dialog");
    expect(picker).not.toBeNull();
    expect(getComputedStyle(picker as Element).visibility).toBe("visible");
    expect(part("file-picker__path")).toHaveProperty("value", "/tank/media");
  });
});

describe("the path field left by a press (file-picker.md §3.3)", () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  it("draws Cancel and the main button wide enough to read, inside the picker", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    const picker = part("file-picker").getBoundingClientRect();
    for (const button of [part("file-picker__cancel"), part("file-picker__use")]) {
      const box = button.getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(96);
      expect(box.height).toBeLessThanOrEqual(64);
      expect(box.right).toBeLessThanOrEqual(picker.right + 1);
      expect(box.bottom).toBeLessThanOrEqual(picker.bottom + 1);
    }
  });

  it("draws a file that cannot be chosen in a subdued colour, a folder in the text's", async () => {
    const host = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], files: ["a.mkv"] }),
    });
    await openPicker({ hosts: [host] });
    await expect.poll(focusedName).toBe("Films");
    const folder = getComputedStyle(row("Films")).color;
    const file = getComputedStyle(row("a.mkv")).color;
    expect(file).not.toBe(folder);
  });

  it("closes by Cancel, opening nothing typed", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Series");
    await userEvent.click(part("file-picker__cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openedPaths()).not.toContain("/tank/media/Series");
  });

  it("goes up by ‹, opening nothing typed", async () => {
    await openPicker({ startAt: { hostName: "nas", path: "/tank/media/Films" } });
    await expect.poll(focusedName).toBe("Older");
    await typePath("/tank/media/Films/Older");
    await userEvent.click(part("file-picker__up [role='button']"));
    await expect.poll(rowNames).toEqual(["Films", "Locked", "Series", "Spare"]);
    expect(openedPaths()).not.toContain("/tank/media/Films/Older");
    expect(part("file-picker__path")).toHaveProperty("value", "/tank/media");
  });

  it("opens the row pressed, not what is typed", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Series");
    await userEvent.click(row("Films"));
    await expect.poll(rowNames).toEqual(["Older"]);
    expect(openedPaths()).not.toContain("/tank/media/Series");
  });

  it("opens the suggestion pressed", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Fi");
    await expect
      .poll(() => document.querySelector(".file-picker__suggestions button")?.textContent)
      .toBe("Films");
    await userEvent.click(part("file-picker__suggestions button"));
    await expect.poll(rowNames).toEqual(["Older"]);
  });

  it("opens what is typed when the field is left by a press on nothing that acts", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Series");
    await userEvent.click(part("modal-dialog__head h2"));
    await expect.poll(rowNames).toEqual(["a"]);
  });
});

describe("Back and Escape in the file picker (file-picker.md §3.2)", () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  it.each([
    [
      "Escape",
      async () => {
        await userEvent.keyboard("{Escape}");
      },
    ],
    ["a remote's Back", remoteBack],
  ])("by %s, first puts the unfinished path away, then closes", async (_, back) => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Ser");
    await back();
    expect(onClose).not.toHaveBeenCalled();
    expect(isOpen()).toBe(true);
    await expect.poll(() => part("file-picker__path")).toHaveProperty("value", "/tank/media");
    expect(openedPaths()).not.toContain("/tank/media/Ser");
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("by the browser's own Back, first puts the unfinished path away, then closes, the page staying", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await typePath("/tank/media/Ser");
    await historyBack();
    expect(onClose).not.toHaveBeenCalled();
    await expect.poll(() => part("file-picker__path")).toHaveProperty("value", "/tank/media");
    await historyBack();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(history?.navigation.route()).toEqual({ screen: "about" });
  });

  it("closes at once where nothing is typed, and by nothing while the page asks", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.click(part("file-picker__use"));
    setBusy(true);
    await userEvent.keyboard("{Escape}");
    await historyBack();
    expect(onClose).not.toHaveBeenCalled();
    setBusy(false);
    await expect.poll(() => document.activeElement).toBe(part("file-picker__use"));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("the file picker on a television's 960×480 page", () => {
  onTelevision({ vi, beforeEach, afterEach });
  beforeEach(async () => {
    await page.viewport(960, 480);
  });

  /** A picker for a video file, its folder holding one. */
  async function openForAFile(): Promise<void> {
    const host = machine("nas", {
      "/tank/media": listing({ folders: ["Films"], files: ["a.mkv"] }),
    });
    await openPicker({
      hosts: [host],
      wants: { isChoosable: () => true, isShownAtFirst: () => true },
    });
  }

  it("is whole on the screen, and Right from a row reaches the main button", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    const box = part("file-picker").getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(480);
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(part("file-picker__use"));
    expect(isRingShown()).toBe(true);
  });

  it("marks a file by OK and goes on to the main button", async () => {
    await openForAFile();
    await expect.poll(focusedName).toBe("Films");
    await userEvent.keyboard("{ArrowDown}");
    expect(focusedName()).toBe("a.mkv");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.activeElement).toBe(part("file-picker__use"));
    expect(part("file-picker__path")).toHaveProperty("value", "/tank/media/a.mkv");
  });

  it("closes by the remote's Back", async () => {
    await openPicker();
    await expect.poll(focusedName).toBe("Films");
    await remoteBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/** nas, its folders found by search in one page. */
function searchable(): PickerHost {
  return {
    ...nas(),
    async *folders() {
      await Promise.resolve();
      yield {
        paths: ["/tank/media/Films", "/tank/media/Films/Older", "/tank/media/Series"],
        unreadCount: 0,
        isDone: true,
      };
    },
  };
}

/** The magnifier beside the path. */
function magnifier(): HTMLElement {
  return part('file-picker__search-toggle [role="button"]');
}

/** The search field. */
function searchField(): HTMLElement {
  return part("file-picker__search");
}

/** The selected part of the field with focus. */
function selectedText(): string {
  const field = document.activeElement;
  return field instanceof HTMLInputElement
    ? field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0)
    : "";
}

describe("search in the file picker (file-picker.md §2, §6)", () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
    await openPicker({ hosts: [searchable()] });
    await expect.poll(focusedName).toBe("Films");
  });

  it("goes by Enter to the first result without opening it, which opens when pressed and ends the search", async () => {
    await userEvent.click(magnifier());
    await expect.poll(() => document.activeElement).toBe(searchField());
    await userEvent.type(searchField(), "older");
    await expect.poll(rowNames).toEqual(["/tank/media/Films/Older"]);
    await userEvent.keyboard("{Enter}");
    await expect.poll(focusedName).toBe("/tank/media/Films/Older");
    expect(openedPaths()).not.toContain("/tank/media/Films/Older");
    await userEvent.keyboard("{Enter}");
    await expect.poll(rowNames).toEqual(["Deeper"]);
    expect(openedPaths()).toContain("/tank/media/Films/Older");
    expect(document.querySelector(".file-picker__search")).toBeNull();
  });

  it("stays in its text, selected, where Enter finds nothing; and holds it, selected, when turned on again", async () => {
    await userEvent.click(magnifier());
    await userEvent.type(searchField(), "nowhere");
    await userEvent.keyboard("{Enter}");
    await expect.poll(selectedText).toBe("nowhere");
    expect(document.activeElement).toBe(searchField());
    await userEvent.click(magnifier());
    expect(document.querySelector(".file-picker__search")).toBeNull();
    await userEvent.click(magnifier());
    await expect.poll(selectedText).toBe("nowhere");
  });

  it.each([
    [
      "Escape",
      async () => {
        await userEvent.keyboard("{Escape}");
      },
    ],
    ["a remote's Back", remoteBack],
    ["the browser's own Back", historyBack],
  ])("by %s, first ends the search, the path and the list back, then closes", async (_, back) => {
    await userEvent.click(magnifier());
    await userEvent.type(searchField(), "older");
    await back();
    expect(onClose).not.toHaveBeenCalled();
    await expect.poll(() => document.querySelector(".file-picker__search")).toBeNull();
    expect(part("file-picker__path")).toHaveProperty("value", "/tank/media");
    expect(rowNames()).toEqual(["Films", "Locked", "Series", "Spare"]);
    await expect.poll(() => document.activeElement).toBe(magnifier());
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("search on a television (file-picker.md §6)", () => {
  onTelevision({ vi, beforeEach, afterEach });
  beforeEach(async () => {
    await page.viewport(960, 480);
    await openPicker({ hosts: [searchable()] });
    await expect.poll(focusedName).toBe("Films");
  });

  it("reaches the magnifier by Up then Right", async () => {
    await userEvent.keyboard("{ArrowUp}");
    await expect.poll(() => document.activeElement).toBe(part("file-picker__path"));
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(magnifier());
  });

  it("matches nothing while the keyboard is up, and at Done goes to the first result", async () => {
    await userEvent.click(magnifier());
    await userEvent.type(searchField(), "older");
    expect(rowNames()).toEqual([]);
    await userEvent.keyboard("{Enter}");
    await expect.poll(focusedName).toBe("/tank/media/Films/Older");
  });

  it("matches what is typed when the field is left with no Done, as Back closing the keyboard leaves it", async () => {
    await userEvent.click(magnifier());
    await userEvent.type(searchField(), "series");
    expect(rowNames()).toEqual([]);
    await userEvent.tab();
    await expect.poll(rowNames).toEqual(["/tank/media/Series"]);
  });
});
