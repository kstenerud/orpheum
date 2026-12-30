// SPDX-License-Identifier: MPL-2.0

/**
 * The one confirm (ui.md rule 8, D538 §4) as a real browser draws it: ConfirmButton opens it, focus
 * on Cancel with its ring showing for a keyboard and a remote; Cancel, a press outside, Escape and the
 * remote's Back send nothing and give focus back to the button; only the action acts; and one opened
 * from a dialog stacks over that dialog, darkening it with the page (D885 §1). By a mouse, a finger, a
 * keyboard and a remote, at a phone's, a laptop's and a television's width.
 */

import "./i18n.ts";
import "./tokens.css";
import "./base.css";

import { act, useEffect, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { ConfirmButton, ConfirmDialog } from "./confirm-button.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { mount as mountTree, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

const mounts: Mounted[] = [];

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

/** A phone's, a laptop's and a television's width. */
const widths = [360, 1280, 1920] as const;

/** The ways a person presses. */
const ways = ["mouse", "touch", "keyboard", "remote"] as const;
type Way = (typeof ways)[number];

/** Whether focus shows its ring on element, as a keyboard or a remote put it there. */
function ringShows(element: Element | null): boolean {
  if (!(element instanceof HTMLElement) || !element.matches(":focus-visible")) {
    return false;
  }
  const style = getComputedStyle(element);
  return style.outlineStyle !== "none" || style.boxShadow !== "none";
}

/** Whether focus is on a control, never on nothing: not the page, nor a body without a stop. */
function isFocusOnSomething(): boolean {
  const at = document.activeElement;
  return at !== null && at !== document.body && at !== document.documentElement;
}

/** The dialogs a person sees: open, and not hidden. */
function seenDialogs(): (string | null)[] {
  return [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")]
    .filter((dialog) => dialog.checkVisibility({ visibilityProperty: true }))
    .map((dialog) => dialog.ariaLabel);
}

/** The button whose words are text, wherever it is drawn. */
function buttonSaying(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>("button")].filter(
    (button) => button.textContent === text && button.checkVisibility({ visibilityProperty: true }),
  );
  const last = found.at(-1);
  if (last === undefined) {
    throw new Error(`no button says ${text}`);
  }
  return last;
}

/** Presses button as the way named does. */
async function press(button: HTMLElement, way: Way): Promise<void> {
  if (way === "mouse") {
    await userEvent.click(button);
    return;
  }
  if (way === "touch") {
    // A tap focuses the button it lands on, then clicks it.
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    button.focus();
    button.click();
    return;
  }
  if (document.activeElement !== button) {
    button.focus();
  }
  // Firefox now and then drops the click of an Enter on a button (idiosyncrasies.md): the click
  // itself, after a key, as the browser's own would be.
  await userEvent.keyboard("{Shift}");
  button.click();
}

/** A page with one confirm before what cannot be undone, counting what it confirmed. */
function PageWithConfirm(props: { readonly onConfirm: () => void }): JSX.Element {
  return (
    <main>
      <ConfirmButton
        label="Delete the role"
        question="Delete this role?"
        consequence="Whoever holds it loses what it let them do."
        confirmLabel="Delete it"
        onConfirm={props.onConfirm}
      />
    </main>
  );
}

/** A page whose dialog holds a confirm, to see the confirm take the dialog's place. */
function DialogWithConfirm(props: { readonly onConfirm: () => void }): JSX.Element {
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
          label="A role"
          heading="A role"
          onClose={() => {
            setIsOpen(false);
          }}
        >
          <ConfirmButton
            label="Delete the role"
            question="Delete this role?"
            consequence="Whoever holds it loses what it let them do."
            confirmLabel="Delete it"
            onConfirm={props.onConfirm}
          />
        </ModalDialog>
      ) : null}
    </main>
  );
}

/**
 * Moves focus to the button saying text by the way named: Tab and Shift+Tab for a keyboard, the
 * arrows for a remote, its foot a row, or on a phone's sheet a column. Focus is never on nothing on
 * the way, and its ring shows where it lands.
 */
async function moveTo(text: string, way: "keyboard" | "remote"): Promise<void> {
  // Cancel comes first: a keyboard goes back to it, as a Tab past a modal dialog's last control
  // leaves the page for the browser's own controls.
  const keys =
    way === "keyboard"
      ? [text === "Cancel" ? "{Shift>}{Tab}{/Shift}" : "{Tab}"]
      : ["{ArrowRight}", "{ArrowDown}", "{ArrowLeft}", "{ArrowUp}"];
  for (const key of keys) {
    if (document.activeElement?.textContent === text) {
      break;
    }
    await userEvent.keyboard(key);
    expect(isFocusOnSomething()).toBe(true);
  }
  expect(document.activeElement?.textContent).toBe(text);
  expect(ringShows(document.activeElement)).toBe(true);
}

/** Backs out of the open confirm as the way named does: a press outside, a tap of Cancel, Escape, Back. */
async function backOut(way: Way): Promise<void> {
  if (way === "mouse") {
    document
      .querySelector('dialog[role="alertdialog"]')
      ?.dispatchEvent(
        new PointerEvent("click", { bubbles: true, clientX: 2, clientY: 2, pointerType: "mouse" }),
      );
  } else if (way === "touch") {
    await press(buttonSaying("Cancel"), "touch");
  } else if (way === "keyboard") {
    await userEvent.keyboard("{Escape}");
  } else {
    await userEvent.keyboard("{Backspace}");
  }
}

describe("the confirm, by every way of pressing, at each width", () => {
  for (const width of widths) {
    for (const way of ways) {
      it(`starts on Cancel, backs out sending nothing, and acts only from its action, by ${way} at ${String(width)}px`, async () => {
        await page.viewport(width, 720);
        let confirmed = 0;
        await mount(
          withInputLayer(
            <PageWithConfirm
              onConfirm={() => {
                confirmed += 1;
              }}
            />,
          ),
        );
        const opener = buttonSaying("Delete the role");
        await press(opener, way);
        await expect.poll(seenDialogs).toEqual(["Delete this role?"]);
        expect(confirmed).toBe(0);
        await expect.poll(() => document.activeElement?.textContent).toBe("Cancel");
        if (way === "keyboard" || way === "remote") {
          // The ring shows on each of its two choices, and Cancel is reached again.
          await moveTo("Delete it", way);
          await moveTo("Cancel", way);
        }
        // A press too many, Enter on Cancel, keeps things as they are.
        await backOut(way);
        await expect.poll(seenDialogs).toEqual([]);
        expect(confirmed).toBe(0);
        await expect.poll(() => document.activeElement).toBe(opener);
        await press(opener, way);
        await expect.poll(() => document.activeElement?.textContent).toBe("Cancel");
        if (way === "keyboard" || way === "remote") {
          await moveTo("Delete it", way);
        }
        await press(buttonSaying("Delete it"), way);
        await expect.poll(() => confirmed).toBe(1);
        await expect.poll(seenDialogs).toEqual([]);
        expect(isFocusOnSomething()).toBe(true);
      });
    }
  }
});

/** The dialogs darkening what is under them: one, the top one, so a covered one is no darker. */
function darkeningDialogs(): (string | null)[] {
  return [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")]
    .filter(
      (dialog) => getComputedStyle(dialog, "::backdrop").backgroundColor !== "rgba(0, 0, 0, 0)",
    )
    .map((dialog) => dialog.ariaLabel);
}

describe("a confirm opened from a dialog stacks over it (D885 §1)", () => {
  for (const way of ways) {
    it(`shows the confirm over the dialog, darkening it, and leaves the dialog on Cancel, its focus on the button, by ${way}`, async () => {
      await page.viewport(1280, 720);
      let confirmed = 0;
      await mount(
        withInputLayer(
          <DialogWithConfirm
            onConfirm={() => {
              confirmed += 1;
            }}
          />,
        ),
      );
      await press(buttonSaying("opener"), way);
      await expect.poll(seenDialogs).toEqual(["A role"]);
      const remove = buttonSaying("Delete the role");
      await press(remove, way);
      await expect.poll(seenDialogs).toEqual(["A role", "Delete this role?"]);
      expect(darkeningDialogs()).toEqual(["Delete this role?"]);
      await expect.poll(() => document.activeElement?.textContent).toBe("Cancel");
      await press(buttonSaying("Cancel"), way);
      await expect.poll(seenDialogs).toEqual(["A role"]);
      expect(darkeningDialogs()).toEqual(["A role"]);
      await expect.poll(() => document.activeElement).toBe(remove);
      expect(confirmed).toBe(0);
    });
  }
});

/** What the page tells the confirm's action back: whether it went through. */
interface Answer {
  current: ((isRight: boolean) => void) | undefined;
}

/**
 * A confirm that holds a field and stays open until its action answers (a restore's, file-picker.md
 * §9.1): the action sends once, the page says when it has answered, and then closes it or keeps it
 * open with what went wrong said.
 */
function AnsweringConfirm(props: {
  readonly onConfirm: () => void;
  readonly answerRef: Answer;
}): JSX.Element {
  const [isOpen, setIsOpen] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const { answerRef } = props;
  useEffect(() => {
    answerRef.current = (isRight) => {
      setIsBusy(false);
      if (isRight) {
        setIsOpen(false);
      }
    };
  }, [answerRef]);
  return isOpen ? (
    <ConfirmDialog
      question="Restore this backup?"
      consequence="What is here now is replaced."
      confirmLabel="Restore"
      isBusy={isBusy}
      hasFields
      isWide
      isDescribedByConsequence
      lines={[{ text: "Made by this server", isLoud: false }]}
      onConfirm={() => {
        setIsBusy(true);
        props.onConfirm();
      }}
      onClose={() => {
        setIsOpen(false);
      }}
    >
      <label>
        Your own password <input type="password" />
      </label>
    </ConfirmDialog>
  ) : (
    <p>closed</p>
  );
}

/** The typed password in the open confirm. */
function typedPassword(): string | undefined {
  return document.querySelector<HTMLInputElement>('input[type="password"]')?.value;
}

describe("a confirm's named options: busy until answered, holding fields, wide, told by its consequence", () => {
  it("starts on Cancel though it holds a field, and a screen reader is told its consequence alone", async () => {
    await page.viewport(1280, 720);
    await mount(
      withInputLayer(
        <AnsweringConfirm onConfirm={() => undefined} answerRef={{ current: undefined }} />,
      ),
    );
    await expect.poll(seenDialogs).toEqual(["Restore this backup?"]);
    await expect.poll(() => document.activeElement?.textContent).toBe("Cancel");
    const dialog = document.querySelector<HTMLElement>('dialog[role="alertdialog"]');
    const describedBy = dialog?.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(describedBy)?.textContent).toBe("What is here now is replaced.");
  });

  it("is a wide dialog's width, not a confirm's 24rem", async () => {
    await page.viewport(1280, 720);
    await mount(
      withInputLayer(
        <AnsweringConfirm onConfirm={() => undefined} answerRef={{ current: undefined }} />,
      ),
    );
    await expect.poll(seenDialogs).toEqual(["Restore this backup?"]);
    const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const dialog = document.querySelector('dialog[role="alertdialog"]');
    expect(dialog?.getBoundingClientRect().width ?? 0).toBeGreaterThan(30 * rootSize);
  });

  it("stays open and busy as its action is pressed, a press outside, Escape and Cancel doing nothing, until the action answers", async () => {
    await page.viewport(1280, 720);
    let confirmed = 0;
    const answer: Answer = { current: undefined };
    await mount(
      withInputLayer(
        <AnsweringConfirm
          onConfirm={() => {
            confirmed += 1;
          }}
          answerRef={answer}
        />,
      ),
    );
    await expect.poll(seenDialogs).toEqual(["Restore this backup?"]);
    document.querySelector<HTMLInputElement>('input[type="password"]')?.focus();
    await userEvent.keyboard("typed");
    await press(buttonSaying("Restore"), "mouse");
    expect(confirmed).toBe(1);
    await expect.poll(() => buttonSaying("Restore").getAttribute("aria-busy")).toBe("true");
    await press(buttonSaying("Restore"), "mouse");
    await backOut("mouse");
    await userEvent.keyboard("{Escape}");
    // Cancel is aria-disabled, which a pointer's click refuses to press: pressed as a script would.
    buttonSaying("Cancel").click();
    expect(confirmed).toBe(1);
    expect(seenDialogs()).toEqual(["Restore this backup?"]);
    expect(typedPassword()).toBe("typed");
    // Answered wrong: it stays open, what was typed kept, no longer busy.
    act(() => {
      answer.current?.(false);
    });
    await expect.poll(() => buttonSaying("Restore").getAttribute("aria-busy")).toBeNull();
    expect(seenDialogs()).toEqual(["Restore this backup?"]);
    expect(typedPassword()).toBe("typed");
    // Answered right: the page closes it.
    await press(buttonSaying("Restore"), "mouse");
    expect(confirmed).toBe(2);
    act(() => {
      answer.current?.(true);
    });
    await expect.poll(seenDialogs).toEqual([]);
  });
});
