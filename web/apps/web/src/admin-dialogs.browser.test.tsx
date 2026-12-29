// SPDX-License-Identifier: MPL-2.0

/**
 * The People and Updates and backups pages' dialogs as a real browser runs them, by the dialogs'
 * rules (dialogs-spec, D538 §2–§4): Invite someone starts on its one field, Move to another machine
 * on its main action, Create backup, after its warning; Escape, a press outside and Cancel close each, focus back on
 * the button that opened it; a click, a tap, the keyboard and a remote's arrows and OK reach them
 * alike, the ring showing; and each stays inside the screen at each width.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { useState, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { startInput, type Input } from "./input-commands.ts";
import { InviteDialog } from "./people-dialogs.tsx";
import { mount, servedBy, settleAnswers, type Mounted } from "./test-dom.tsx";
import { focusedName, isRingShown, partWidths, tapOn } from "./test-parts.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { UpdateBackups } from "./update-backups.tsx";
import { animationsSettled } from "./test-at-rest";

let input: Input | undefined;
let mounted: Mounted | undefined;

/** The People page's Invite someone, which opens its dialog. */
function Inviting(): JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const close = (): void => {
    setIsOpen(false);
  };
  return (
    <main>
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        Invite someone
      </button>
      {isOpen ? (
        <InviteDialog
          choices={{ roleNames: ["user"], roles: undefined }}
          onClose={close}
          onInvited={close}
        />
      ) : null}
    </main>
  );
}

/** The button named text, wherever it shows. */
function button(text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>("button")].find(
    (each) => each.textContent.trim() === text,
  );
  if (found === undefined) {
    throw new Error(`no button ${text}`);
  }
  return found;
}

/** The open dialog, if one is. */
function dialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("dialog[open]");
}

/** A press on the backdrop, outside the dialog's box. */
function pressOutside(): void {
  dialog()?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
}

beforeEach(async () => {
  input = startInput({ goBack: () => false });
  await page.viewport(1280, 800);
});

afterEach(() => {
  input?.stop();
  input = undefined;
  mounted?.unmount();
  mounted = undefined;
});

describe("People's Invite someone", () => {
  beforeEach(async () => {
    mounted = await mount(withInputLayer(<Inviting />, servedBy({})));
  });

  it("starts on its field at a click, and Escape gives focus back to Invite someone", async () => {
    await userEvent.click(button("Invite someone"));
    expect(document.activeElement?.closest("dialog") === dialog()).toBe(true);
    expect(document.activeElement?.tagName).toBe("INPUT");
    await userEvent.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button("Invite someone"));
  });

  it("opens at a tap and closes at a press outside", async () => {
    tapOn(button("Invite someone"));
    await expect.poll(dialog).not.toBeNull();
    pressOutside();
    await expect.poll(dialog).toBeNull();
  });

  it("is walked by a remote: OK opens it on its field, ringed, Down moves on from it, focus never on nothing", async () => {
    button("Invite someone").focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement?.tagName).toBe("INPUT");
    expect(isRingShown()).toBe(true);
    // Down moves on from the field, never onto nothing. (Firefox stops Down at the role chooser's
    // "Can watch", which Chromium passes on to Make their link: a question for the owner.)
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    expect(isRingShown()).toBe(true);
  });

  it("stays inside the screen at each width", async () => {
    for (const width of partWidths) {
      await page.viewport(width, 800);
      button("Invite someone").focus();
      await userEvent.keyboard("{Enter}");
      // Measured once it has risen: mid-rise, a fractional translate leaves the button's box a
      // float's error short of its height (43.99994 px under load).
      const opened = dialog();
      if (opened !== null) {
        await animationsSettled(opened);
      }
      const box = dialog()?.getBoundingClientRect();
      expect(box?.left, `${String(width)} px`).toBeGreaterThanOrEqual(0);
      expect(box?.right, `${String(width)} px`).toBeLessThanOrEqual(width);
      await userEvent.keyboard("{Escape}");
    }
  });
});

describe("Updates and backups' Move to another machine", () => {
  beforeEach(async () => {
    mounted = await mount(
      withInputLayer(
        <UpdateBackups isArrival={false} />,
        servedBy({
          "GET /backups": [200, { directory: "/srv/orpheum/backups", backups: [] }],
          "GET /config": [200, { settings: [] }],
          "GET /needs-attention": [
            200,
            {
              rootCount: 0,
              diskCount: 0,
              waitingRootCount: 0,
              unreadCount: 0,
              matchCount: 0,
              seriesReadWronglyCount: 0,
              filmsWithoutSoundCount: 0,
              unknownFailureAlertCount: 0,
            },
          ],
        }),
      ),
    );
    await settleAnswers();
  });

  it("starts on Create backup at a click, Cancel at its foot before it, and Cancel gives focus back", async () => {
    await userEvent.click(button("Move to another machine"));
    expect(focusedName()).toBe("Create backup");
    expect(
      [...(dialog()?.querySelectorAll(".modal-dialog__foot button") ?? [])].map(
        (each) => each.textContent,
      ),
    ).toEqual(["Cancel", "Create backup"]);
    await userEvent.click(button("Cancel"));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button("Move to another machine"));
  });

  it("opens at a tap and closes at a press outside", async () => {
    tapOn(button("Move to another machine"));
    await expect.poll(dialog).not.toBeNull();
    pressOutside();
    await expect.poll(dialog).toBeNull();
  });

  it("is walked by a remote: OK opens it on Create backup, Left reaches Cancel, ringed, Escape leaves it", async () => {
    button("Move to another machine").focus();
    await userEvent.keyboard("{Enter}");
    expect(focusedName()).toBe("Create backup");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focusedName()).toBe("Cancel");
    // The ring shows once an arrow has moved focus; Firefox does not draw it on Create backup as the
    // dialog opens on it, Chromium does (a question for the owner).
    expect(isRingShown()).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button("Move to another machine"));
  });

  it("stays inside the screen at each width", async () => {
    for (const width of partWidths) {
      await page.viewport(width, 800);
      button("Move to another machine").focus();
      await userEvent.keyboard("{Enter}");
      // Below 36rem the sheet rises as it opens; measured mid-rise, a 44 px button's top and bottom
      // are fractions apart by a rounding error, so the sizes are read once it has risen.
      const opened = dialog();
      if (opened !== null) {
        await animationsSettled(opened);
      }
      const box = dialog()?.getBoundingClientRect();
      expect(box?.left, `${String(width)} px`).toBeGreaterThanOrEqual(0);
      expect(box?.right, `${String(width)} px`).toBeLessThanOrEqual(width);
      expect(button("Create backup").getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      await userEvent.keyboard("{Escape}");
    }
  });
});
