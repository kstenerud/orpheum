// SPDX-License-Identifier: MPL-2.0

/**
 * A modal dialog as a real browser lays it out (vitest's browser mode): modal-dialog.css alone keeps
 * the page behind it still while it is open (the owner, 2026-10-21), and a remote's arrows stay in
 * it while it is.
 */

import "./tokens.css";
import "./base.css";

import { useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { dangerousMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { mount as mountTree, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

/** What this file's tests mounted, taken down after each that failed before its own unmount. */
const mounts: Mounted[] = [];

/**
 * Mounts tree as test-dom.tsx does, kept to be taken down after the test: a test that fails with its
 * dialog open would otherwise leave it in the page, and every later test that looks for no dialog
 * fails too.
 */
async function mount(tree: Parameters<typeof mountTree>[0]): Promise<Mounted> {
  const mounted = await mountTree(tree);
  mounts.push(mounted);
  return mounted;
}

afterEach(() => {
  for (const mounted of mounts.splice(0)) {
    if (mounted.container.isConnected) {
      mounted.unmount();
    }
  }
});

/** A page with a button beside a dialog of two choices, which a controller's Back closes. */
function PageWithADialog(): JSX.Element {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <main>
      <button type="button">behind</button>
      {isOpen ? (
        <ModalDialog
          label="Which"
          onClose={() => {
            setIsOpen(false);
          }}
        >
          <button type="button">first</button>
          <button type="button">second</button>
        </ModalDialog>
      ) : null}
    </main>
  );
}

describe("a modal dialog, laid out by a real browser", () => {
  it("keeps the page behind it from scrolling while it is open, and lets it scroll again once closed", async () => {
    const page = document.documentElement;
    const mounted = await mount(
      <>
        <div style={{ height: "5000px" }} />
        <ModalDialog label="What it is for" onClose={() => undefined}>
          <p>Short.</p>
        </ModalDialog>
      </>,
    );
    expect(getComputedStyle(page).overflow).toBe("hidden");
    expect(
      getComputedStyle(mounted.container.querySelector("dialog") ?? page).overscrollBehavior,
    ).toBe("contain");
    mounted.unmount();
    expect(getComputedStyle(page).overflow).not.toBe("hidden");
  });

  // The owner, 2026-10-30: "a single click outside of any modal view dismisses"; every one (D538 §3).
  it("closes on a press outside it", async () => {
    // A press on the backdrop reaches the dialog itself at a point outside its box: told, not moved
    // to by the pointer, which would stay hovering whatever the next file draws there.
    const pressOutside = (): void => {
      document
        .querySelector("dialog[open]")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
    };
    const closing = await mount(withInputLayer(<PageWithADialog />));
    await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(1);
    pressOutside();
    await expect.poll(() => document.querySelectorAll("dialog[open]").length).toBe(0);
    closing.unmount();
  });

  // D538 §2: no dialog has a cross; Escape, Back, a press outside and its own buttons close it.
  it("draws no cross of its own, only what it holds", async () => {
    await page.viewport(960, 600);
    const mounted = await mount(
      withInputLayer(
        <ModalDialog label="Which" onClose={() => undefined}>
          <p>{"A first line long enough to reach the dialog's far side, ".repeat(4)}</p>
        </ModalDialog>,
      ),
    );
    expect(mounted.container.querySelectorAll("dialog button")).toHaveLength(0);
    mounted.unmount();
  });

  it("keeps the arrows among its own controls, and closes on a remote's Back", async () => {
    const mounted = await mount(withInputLayer(<PageWithADialog />));
    const names = async (keys: string): Promise<string | null | undefined> => {
      await userEvent.keyboard(keys);
      return document.activeElement?.textContent;
    };
    expect(document.activeElement?.closest("dialog")).not.toBeNull();
    expect(await names("{ArrowDown}{ArrowDown}{ArrowDown}")).not.toBe("behind");
    expect(await names("{ArrowUp}{ArrowUp}{ArrowLeft}{ArrowRight}")).not.toBe("behind");
    expect(document.activeElement?.closest("dialog")).not.toBeNull();
    await userEvent.keyboard("{Backspace}");
    expect(mounted.container.querySelector("dialog")).toBeNull();
    mounted.unmount();
  });

  // The owner on a Fire TV, 2026-10-28: a chooser's button left off the screen as its list closed
  // was brought back to its middle, the page jumping under the remote.
  it("gives focus back to its opener without moving the page where the opener shows, and brings one off the screen in only as far as it must", async () => {
    await page.viewport(960, 480);
    function Opened(): JSX.Element {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <>
          <div style={{ height: "1500px" }} />
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
            }}
          >
            opener
          </button>
          <div style={{ height: "1500px" }} />
          {isOpen ? (
            <ModalDialog
              label="Which"
              onClose={() => {
                setIsOpen(false);
              }}
            >
              <button type="button">inside</button>
            </ModalDialog>
          ) : null}
        </>
      );
    }
    const mounted = await mount(withInputLayer(<Opened />));
    const opener = page.getByRole("button", { name: "opener" }).element();
    const openAndClose = async (): Promise<void> => {
      await userEvent.click(opener);
      await expect.poll(() => document.querySelector("dialog")).not.toBeNull();
      await userEvent.keyboard("{Escape}");
      await expect.poll(() => document.activeElement).toBe(opener);
    };
    window.scrollTo({ top: 1500 - 240 });
    const shown = window.scrollY;
    await openAndClose();
    expect(window.scrollY).toBe(shown);
    // Opened, then the page moved off it: it comes in at the screen's bottom edge, not its middle,
    // its focus ring's room above the edge as focus moved down to it has (the owner, 2026-11-18).
    await userEvent.click(opener);
    await expect.poll(() => document.querySelector("dialog")).not.toBeNull();
    window.scrollTo({ top: 0 });
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(opener);
    expect(opener.getBoundingClientRect().bottom).toBeGreaterThan(window.innerHeight - 16);
    expect(opener.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight - 8);
    mounted.unmount();
  });
});

/** A page whose button opens a dialog of one choice, as a page's dialogs are opened. */
function PageWithAnOpener(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <main>
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        opener
      </button>
      {isOpen ? (
        <ModalDialog
          label="Which"
          onClose={() => {
            setIsOpen(false);
          }}
        >
          <button type="button">inside</button>
        </ModalDialog>
      ) : null}
    </main>
  );
}

// R5 of ui-audit-2026-11-04.md: a dialog closed any way gives focus back to the button that opened it.
describe("a modal dialog closed", () => {
  it("gives focus back to its opener, closed by Back, by Escape and by a press outside", async () => {
    await page.viewport(960, 480);
    const mounted = await mount(withInputLayer(<PageWithAnOpener />));
    const opener = page.getByRole("button", { name: "opener" }).element();
    const opened = async (): Promise<void> => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
      // Opened by click(), not by Enter: the browser's own Enter click is not what this test is of,
      // and Firefox now and then never dispatches it (idiosyncrasies.md, "Firefox now and then
      // drops the click of an Enter on a button").
      if (opener instanceof HTMLElement) {
        opener.click();
      }
      await expect.poll(() => document.activeElement?.closest("dialog[open]")).not.toBeNull();
    };
    const closed = async (): Promise<void> => {
      await expect.poll(() => document.querySelector("dialog")).toBeNull();
      expect(document.activeElement).toBe(opener);
    };
    await opened();
    await userEvent.keyboard("{Backspace}");
    await closed();
    await opened();
    await userEvent.keyboard("{Escape}");
    await closed();
    await opened();
    document
      .querySelector("dialog[open]")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
    await closed();
    mounted.unmount();
  });

  // The Cast and Watch Together dialogs, taller than the window, stopped Tab on their body: a box
  // that scrolls is a Tab stop of its own in Chromium and Firefox (idiosyncrasies.md).
  // A Fire TV's 960 × 480, 2026-12-20: Down from the invite's name went to the foot's Done, its
  // Cancel scrolled out under the foot.
  it("takes Down to a control of its body scrolled out of sight before its foot's Done", async () => {
    const mounted = await mount(
      withInputLayer(
        <ModalDialog
          label="Long"
          onClose={() => undefined}
          footer={<button type="button">Done</button>}
        >
          <button type="button">first</button>
          <div style={{ height: "1000px" }} />
          <button type="button">last</button>
        </ModalDialog>,
      ),
    );
    const { innerWidth, innerHeight } = window;
    await page.viewport(960, 480);
    try {
      const first = [...document.querySelectorAll<HTMLElement>("dialog[open] button")].find(
        (button) => button.textContent === "first",
      );
      first?.focus();
      await userEvent.keyboard("{ArrowDown}");
      expect(document.activeElement?.textContent).toBe("last");
    } finally {
      await page.viewport(innerWidth, innerHeight);
      mounted.unmount();
    }
  });

  it("stops Tab only on its controls, never on its own body, however long it is", async () => {
    const mounted = await mount(
      withInputLayer(
        <ModalDialog label="Long" onClose={() => undefined}>
          <button type="button">first</button>
          <div style={{ height: "3000px" }} />
          <button type="button">last</button>
        </ModalDialog>,
      ),
    );
    const dialog = document.querySelector("dialog[open]");
    expect(dialog?.scrollHeight).toBeGreaterThan(dialog?.clientHeight ?? 0);
    const stops: string[] = [];
    for (let press = 0; press < 4; press += 1) {
      await userEvent.keyboard("{Tab}");
      const at = document.activeElement;
      stops.push(at === null ? "none" : at.tagName.toLowerCase() + ":" + at.textContent);
    }
    expect(stops.filter((stop) => stop.startsWith("dialog"))).toEqual([]);
    mounted.unmount();
  });
});

/** A dialog of the choices named, those in dangerous marked as dangerous actions. */
function DialogOf(props: {
  readonly choices: readonly string[];
  readonly dangerous?: readonly string[];
  readonly onPress?: (choice: string) => void;
}): JSX.Element {
  return (
    <ModalDialog label="Which" onClose={() => undefined}>
      <p>What happens next.</p>
      {props.choices.map((choice) => (
        <button
          key={choice}
          type="button"
          {...(props.dangerous?.includes(choice) === true ? dangerousMark : {})}
          onClick={() => {
            props.onPress?.(choice);
          }}
        >
          {choice}
        </button>
      ))}
    </ModalDialog>
  );
}

// D421 (the owner, 2026-11-04): "If the only options available in a dialog are all dangerous, don't
// auto-select any of them. The user must move onto one of them. Otherwise the first item and default
// selected item is the safe one."
describe("where a dialog's focus arrives as it opens (D421)", () => {
  it("arrives on its first choice not marked a dangerous action", async () => {
    const mounted = await mount(
      withInputLayer(<DialogOf choices={["Erase", "Keep it", "Other"]} dangerous={["Erase"]} />),
    );
    await expect.poll(() => document.activeElement?.textContent).toBe("Keep it");
    // eslint-disable-next-line no-restricted-syntax -- proves focus is still there a frame later
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement?.textContent).toBe("Keep it");
    mounted.unmount();
  });

  it("arrives on no choice where every one is dangerous, nor on its Close, until the person moves onto one", async () => {
    const pressed: string[] = [];
    const mounted = await mount(
      withInputLayer(
        <DialogOf
          choices={["Erase", "Wipe"]}
          dangerous={["Erase", "Wipe"]}
          onPress={(choice) => pressed.push(choice)}
        />,
      ),
    );
    const dialog = document.querySelector("dialog[open]");
    await expect.poll(() => document.activeElement).toBe(dialog);
    // eslint-disable-next-line no-restricted-syntax -- proves focus is still there a frame later
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(dialog);
    await userEvent.keyboard("{Enter}");
    expect(pressed).toEqual([]);
    await userEvent.keyboard("{ArrowDown}");
    expect(["Erase", "Wipe"]).toContain(document.activeElement?.textContent);
    mounted.unmount();
  });

  it("arrives on its first choice where none is marked, as before, and on itself where it offers nothing", async () => {
    const marked = await mount(withInputLayer(<DialogOf choices={["One", "Two"]} />));
    await expect.poll(() => document.activeElement?.textContent).toBe("One");
    marked.unmount();
    const bare = await mount(withInputLayer(<DialogOf choices={[]} />));
    const dialog = document.querySelector("dialog[open]");
    await expect.poll(() => document.activeElement).toBe(dialog);
    // eslint-disable-next-line no-restricted-syntax -- proves focus is still there a frame later
    await new Promise((resolve) => requestAnimationFrame(resolve));
    bare.unmount();
  });
});

// plans/toolkit.md: a dialog takes no class from where it is drawn; its looks are named options, so
// the owner reviews the dialogs together.
describe("a modal dialog's looks, named options rather than a class", () => {
  it("is wider when wide, and its top edge the warning yellow when so marked", async () => {
    const plain = await mount(
      withInputLayer(
        <ModalDialog label="Plain" onClose={() => undefined}>
          <p>words</p>
        </ModalDialog>,
      ),
    );
    const plainBox = document.querySelector("dialog[open]");
    const plainWidth = plainBox?.getBoundingClientRect().width ?? 0;
    const plainEdge = plainBox === null ? "" : getComputedStyle(plainBox).borderTopColor;
    plain.unmount();
    const wide = await mount(
      withInputLayer(
        <ModalDialog label="Wide" isWide mark="warning" onClose={() => undefined}>
          <p>words</p>
        </ModalDialog>,
      ),
    );
    const wideBox = document.querySelector("dialog[open]");
    expect(wideBox?.getBoundingClientRect().width ?? 0).toBeGreaterThan(plainWidth);
    expect(wideBox === null ? "" : getComputedStyle(wideBox).borderTopColor).not.toBe(plainEdge);
    wide.unmount();
  });
});
